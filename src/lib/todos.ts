import { MongoClient, ObjectId } from 'mongodb';
import pg from 'pg';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type Todo = { id: string; title: string; completed: boolean; createdAt: string; notes: string };
type NewTodo = Pick<Todo, 'title'>;
type TodoChanges = Partial<Pick<Todo, 'title' | 'completed' | 'notes'>>;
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
    const folder = path.resolve(process.cwd(), '.data');
    const filename = path.join(folder, 'todos.json');
    await mkdir(folder, { recursive: true });
    const read = async (): Promise<Todo[]> => {
      try { return (JSON.parse(await readFile(filename, 'utf8')) as Partial<Todo>[]).map((todo) => ({ ...todo, notes: todo.notes ?? '' } as Todo)); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
    };
    const save = async (todos: Todo[]) => writeFile(filename, JSON.stringify(todos, null, 2), 'utf8');
    return {
      async list() { return (await read()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
      async create(todo) {
        const item: Todo = { id: crypto.randomUUID(), title: todo.title, completed: false, createdAt: new Date().toISOString(), notes: '' };
        const todos = await read(); todos.unshift(item); await save(todos); return item;
      },
      async update(id, changes) {
        const todos = await read(); const index = todos.findIndex((todo) => todo.id === id);
        if (index < 0) return null;
        todos[index] = { ...todos[index], ...changes }; await save(todos); return todos[index];
      },
      async remove(id) { const todos = await read(); const next = todos.filter((todo) => todo.id !== id); if (next.length === todos.length) return false; await save(next); return true; },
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
      id text PRIMARY KEY, title text NOT NULL, completed boolean NOT NULL DEFAULT false, notes text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await pool.query("ALTER TABLE todos ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT ''");
    return {
      async list() {
        const { rows } = await pool.query('SELECT id, title, completed, notes, created_at FROM todos ORDER BY created_at DESC');
        return rows.map((r) => ({ id: r.id, title: r.title, completed: r.completed, notes: r.notes ?? '', createdAt: new Date(r.created_at).toISOString() }));
      },
      async create(todo) {
        const id = crypto.randomUUID();
        const { rows } = await pool.query("INSERT INTO todos(id,title,notes) VALUES($1,$2,'') RETURNING id,title,completed,notes,created_at", [id, todo.title]);
        const r = rows[0]; return { id: r.id, title: r.title, completed: r.completed, notes: r.notes ?? '', createdAt: new Date(r.created_at).toISOString() };
      },
      async update(id, changes) {
        const values: unknown[] = [id]; const sets: string[] = [];
        if (changes.title !== undefined) { values.push(changes.title); sets.push(`title=$${values.length}`); }
        if (changes.completed !== undefined) { values.push(changes.completed); sets.push(`completed=$${values.length}`); }
        if (changes.notes !== undefined) { values.push(changes.notes); sets.push(`notes=$${values.length}`); }
        if (!sets.length) return null;
        const { rows } = await pool.query(`UPDATE todos SET ${sets.join(', ')} WHERE id=$1 RETURNING id,title,completed,notes,created_at`, values);
        const r = rows[0]; return r ? { id: r.id, title: r.title, completed: r.completed, notes: r.notes ?? '', createdAt: new Date(r.created_at).toISOString() } : null;
      },
      async remove(id) { const result = await pool.query('DELETE FROM todos WHERE id=$1', [id]); return (result.rowCount ?? 0) > 0; },
    };
  }
  if (provider !== 'mongodb' && provider !== 'mongo') throw new Error('DB_PROVIDER must be file, mongodb, or postgres');
  const client = new MongoClient(process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017');
  await client.connect();
  const collection = client.db(process.env.MONGODB_DATABASE ?? 'astro_todos').collection<{ title: string; completed: boolean; createdAt: Date; notes?: string }>('todos');
  return {
    async list() { return (await collection.find().sort({ createdAt: -1 }).toArray()).map((r) => ({ id: r._id.toString(), title: r.title, completed: r.completed, notes: r.notes ?? '', createdAt: r.createdAt.toISOString() })); },
    async create(todo) { const doc = { ...todo, completed: false, notes: '', createdAt: new Date() }; const result = await collection.insertOne(doc); return { id: result.insertedId.toString(), ...doc, createdAt: doc.createdAt.toISOString() }; },
    async update(id, changes) {
      if (!ObjectId.isValid(id)) return null;
      const doc = await collection.findOneAndUpdate({ _id: new ObjectId(id) }, { $set: changes }, { returnDocument: 'after' });
      return doc ? { id: doc._id.toString(), title: doc.title, completed: doc.completed, notes: doc.notes ?? '', createdAt: doc.createdAt.toISOString() } : null;
    },
    async remove(id) { if (!ObjectId.isValid(id)) return false; return (await collection.deleteOne({ _id: new ObjectId(id) })).deletedCount > 0; },
  };
}

async function store() { storePromise ??= makeStore(); return storePromise; }
export async function listTodos() { return (await store()).list(); }
export async function createTodo(title: string) { return (await store()).create({ title }); }
export async function updateTodo(id: string, changes: TodoChanges) { return (await store()).update(id, changes); }
export async function deleteTodo(id: string) { return (await store()).remove(id); }
