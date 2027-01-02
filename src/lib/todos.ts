import { MongoClient, ObjectId } from 'mongodb';
import pg from 'pg';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type Schedule = { scheduledDate: string | null; scheduledTime: string | null };
export type Todo = { id: string; title: string; completed: boolean; createdAt: string; notes: string;
  urgent: boolean; someday: boolean; snoozeCount: number } & Schedule;
type NewTodo = Pick<Todo, 'title'> & Partial<Schedule & Pick<Todo, 'urgent' | 'someday'>>;
type TodoChanges = Partial<Pick<Todo, 'title' | 'completed' | 'notes' | 'urgent' | 'someday' | 'snoozeCount'> & Schedule>;
interface Store {
  list(): Promise<Todo[]>;
  create(todo: NewTodo): Promise<Todo>;
  update(id: string, changes: TodoChanges): Promise<Todo | null>;
  remove(id: string): Promise<boolean>;
}

const provider = (process.env.DB_PROVIDER ?? 'file').toLowerCase();
let storePromise: Promise<Store> | undefined;

async function makeStore(): Promise<Store> {
  if (provider === 'file' || provider === 'json') {
    const folder = path.resolve(process.env.TODO_DATA_DIR ?? path.join(process.cwd(), '.data'));
    const filename = path.join(folder, 'todos.json');
    await mkdir(folder, { recursive: true });
    const read = async (): Promise<Todo[]> => {
      try {
        return (JSON.parse(await readFile(filename, 'utf8')) as Partial<Todo>[]).map((todo) => ({
          ...todo, notes: todo.notes ?? '', scheduledDate: todo.scheduledDate ?? null, scheduledTime: todo.scheduledTime ?? null,
          urgent: todo.urgent ?? false, someday: todo.someday ?? false, snoozeCount: todo.snoozeCount ?? 0,
        } as Todo));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
    };
    const save = async (todos: Todo[]) => writeFile(filename, JSON.stringify(todos, null, 2), 'utf8');
    return {
      async list() { return (await read()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
      async create(todo) {
        const item: Todo = {
          id: crypto.randomUUID(), title: todo.title, completed: false, createdAt: new Date().toISOString(),
          notes: '', scheduledDate: todo.scheduledDate ?? null, scheduledTime: todo.scheduledTime ?? null,
          urgent: todo.urgent ?? false, someday: todo.someday ?? false, snoozeCount: 0,
        };
        const todos = await read(); todos.unshift(item); await save(todos); return item;
      },
      async update(id, changes) {
        const todos = await read(); const index = todos.findIndex((todo) => todo.id === id);
        if (index < 0) return null;
        todos[index] = { ...todos[index], ...changes }; await save(todos); return todos[index];
      },
      async remove(id) {
        const todos = await read(); const next = todos.filter((todo) => todo.id !== id);
        if (next.length === todos.length) return false;
        await save(next); return true;
      },
    };
  }
  if (provider === 'postgres' || provider === 'postgresql') {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required when DB_PROVIDER=postgres');
    const isServerless = process.env.VERCEL === '1';
    const pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: isServerless ? 1 : 5,
      ...(isServerless ? { ssl: { rejectUnauthorized: false } } : {}),
    });
    await pool.query(`CREATE TABLE IF NOT EXISTS todos (
      id text PRIMARY KEY, title text NOT NULL, completed boolean NOT NULL DEFAULT false,
      notes text NOT NULL DEFAULT '', scheduled_date date, scheduled_time time,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await pool.query("ALTER TABLE todos ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT ''");
    await pool.query('ALTER TABLE todos ADD COLUMN IF NOT EXISTS scheduled_date date, ADD COLUMN IF NOT EXISTS scheduled_time time');
    await pool.query('ALTER TABLE todos ADD COLUMN IF NOT EXISTS urgent boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS someday boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS snooze_count integer NOT NULL DEFAULT 0');
    const fields = 'id,title,completed,notes,created_at,urgent,someday,snooze_count,scheduled_date::text AS scheduled_date,left(scheduled_time::text,5) AS scheduled_time';
    const fromRow = (r: Record<string, any>): Todo => ({
      id: r.id, title: r.title, completed: r.completed, notes: r.notes ?? '',
      createdAt: new Date(r.created_at).toISOString(), scheduledDate: r.scheduled_date ?? null, scheduledTime: r.scheduled_time ?? null,
      urgent: r.urgent ?? false, someday: r.someday ?? false, snoozeCount: r.snooze_count ?? 0,
    });
    return {
      async list() {
        const { rows } = await pool.query('SELECT ' + fields + ' FROM todos ORDER BY created_at DESC');
        return rows.map(fromRow);
      },
      async create(todo) {
        const { rows } = await pool.query(
          'INSERT INTO todos(id,title,scheduled_date,scheduled_time,urgent,someday) VALUES($1,$2,$3::date,$4::time,$5,$6) RETURNING ' + fields,
          [crypto.randomUUID(), todo.title, todo.scheduledDate ?? null, todo.scheduledTime ?? null, todo.urgent ?? false, todo.someday ?? false],
        );
        return fromRow(rows[0]);
      },
      async update(id, changes) {
        const values: unknown[] = [id]; const sets: string[] = [];
        const set = (column: string, value: unknown, cast = '') => {
          values.push(value); sets.push(column + '=$' + values.length + cast);
        };
        if (changes.title !== undefined) set('title', changes.title);
        if (changes.completed !== undefined) set('completed', changes.completed);
        if (changes.notes !== undefined) set('notes', changes.notes);
        if (changes.urgent !== undefined) set('urgent', changes.urgent);
        if (changes.someday !== undefined) set('someday', changes.someday);
        if (changes.snoozeCount !== undefined) set('snooze_count', changes.snoozeCount);
        if (changes.scheduledDate !== undefined) set('scheduled_date', changes.scheduledDate, '::date');
        if (changes.scheduledTime !== undefined) set('scheduled_time', changes.scheduledTime, '::time');
        if (!sets.length) return null;
        const { rows } = await pool.query('UPDATE todos SET ' + sets.join(', ') + ' WHERE id=$1 RETURNING ' + fields, values);
        return rows[0] ? fromRow(rows[0]) : null;
      },
      async remove(id) {
        const result = await pool.query('DELETE FROM todos WHERE id=$1', [id]);
        return (result.rowCount ?? 0) > 0;
      },
    };
  }
  if (provider !== 'mongodb' && provider !== 'mongo') throw new Error('DB_PROVIDER must be file, mongodb, or postgres');
  const client = new MongoClient(process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017');
  await client.connect();
  type Document = { title: string; completed: boolean; createdAt: Date; notes?: string; scheduledDate?: string | null; scheduledTime?: string | null; urgent?: boolean; someday?: boolean; snoozeCount?: number };
  const collection = client.db(process.env.MONGODB_DATABASE ?? 'astro_todos').collection<Document>('todos');
  const fromDocument = (r: Document & { _id: ObjectId }): Todo => ({
    id: r._id.toString(), title: r.title, completed: r.completed, createdAt: r.createdAt.toISOString(),
    notes: r.notes ?? '', scheduledDate: r.scheduledDate ?? null, scheduledTime: r.scheduledTime ?? null,
    urgent: r.urgent ?? false, someday: r.someday ?? false, snoozeCount: r.snoozeCount ?? 0,
  });
  return {
    async list() { return (await collection.find().sort({ createdAt: -1 }).toArray()).map(fromDocument); },
    async create(todo) {
      const doc = { title: todo.title, completed: false, notes: '', createdAt: new Date(), scheduledDate: todo.scheduledDate ?? null, scheduledTime: todo.scheduledTime ?? null,
        urgent: todo.urgent ?? false, someday: todo.someday ?? false, snoozeCount: 0 };
      const result = await collection.insertOne(doc);
      return fromDocument({ ...doc, _id: result.insertedId });
    },
    async update(id, changes) {
      if (!ObjectId.isValid(id)) return null;
      const doc = await collection.findOneAndUpdate({ _id: new ObjectId(id) }, { $set: changes }, { returnDocument: 'after' });
      return doc ? fromDocument(doc) : null;
    },
    async remove(id) {
      if (!ObjectId.isValid(id)) return false;
      return (await collection.deleteOne({ _id: new ObjectId(id) })).deletedCount > 0;
    },
  };
}

async function store() { storePromise ??= makeStore(); return storePromise; }
export async function listTodos() { return (await store()).list(); }
export async function createTodo(title: string, options: Partial<Schedule & Pick<Todo, 'urgent' | 'someday'>> = {}) {
  return (await store()).create({ title, ...options });
}
export async function updateTodo(id: string, changes: TodoChanges) {
  const db = await store();
  const current = (await db.list()).find((item) => item.id === id);
  if (!current) return null;
  const next = { ...changes };
  const someday = next.someday ?? (next.scheduledDate ? false : current.someday);
  const urgent = next.urgent ?? current.urgent;
  const completed = next.completed ?? current.completed;
  if (someday) {
    next.someday = true;
    next.scheduledDate = null;
    next.scheduledTime = null;
  } else if (next.scheduledDate) next.someday = false;
  if (someday || urgent || completed) next.snoozeCount = 0;
  else if (next.scheduledDate !== undefined) {
    const oldSlot = current.scheduledDate ? current.scheduledDate + 'T' + (current.scheduledTime ?? '00:00') : null;
    const newSlot = next.scheduledDate ? next.scheduledDate + 'T' + (next.scheduledTime ?? '00:00') : null;
    if (oldSlot && newSlot && newSlot > oldSlot) next.snoozeCount = current.snoozeCount + 1;
    else if (!newSlot || (oldSlot && newSlot < oldSlot)) next.snoozeCount = 0;
  }
  return db.update(id, next);
}
export async function deleteTodo(id: string) { return (await store()).remove(id); }
