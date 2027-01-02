import type { APIRoute } from 'astro';
import { createTodo, deleteTodo, listTodos, updateTodo, type Schedule } from '../../lib/todos';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json' },
});
class BadRequest extends Error {}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try { body = await request.json(); } catch { throw new BadRequest('Invalid JSON body.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequest('Expected an object.');
  return body as Record<string, unknown>;
}

function scheduleFrom(body: Record<string, unknown>): Schedule | undefined {
  if (body.scheduledDate === undefined && body.scheduledTime === undefined) return undefined;
  const date = body.scheduledDate;
  const time = body.scheduledTime;
  if (date === null || date === '' || date === undefined) {
    if (time !== null && time !== '' && time !== undefined) throw new BadRequest('Choose a date before setting a time.');
    return { scheduledDate: null, scheduledTime: null };
  }
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequest('Invalid schedule date.');
  const parsed = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new BadRequest('Invalid schedule date.');
  if (time !== null && time !== undefined && time !== '' && (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    throw new BadRequest('Invalid schedule time.');
  }
  return { scheduledDate: date, scheduledTime: typeof time === 'string' && time ? time : null };
}

function failure(error: unknown) {
  if (error instanceof BadRequest) return json({ error: error.message }, 400);
  console.error('Todo API error', error);
  return json({ error: 'Could not access tasks. Please try again.' }, 500);
}

export const GET: APIRoute = async () => {
  try { return json(await listTodos()); } catch (error) { return failure(error); }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await readBody(request);
    if (body.action === 'breakdown') {
      if (typeof body.id !== 'string' || !Array.isArray(body.titles) || body.titles.length < 2 || body.titles.length > 10 ||
        body.titles.some((title) => typeof title !== 'string' || !title.trim() || title.trim().length > 200)) {
        throw new BadRequest('Provide between 2 and 10 task titles, each up to 200 characters.');
      }
      const parent = (await listTodos()).find((todo) => todo.id === body.id);
      if (!parent) return json({ error: 'Todo not found.' }, 404);
      const children = [];
      for (const title of body.titles as string[]) {
        children.push(await createTodo(title.trim(), {
          scheduledDate: parent.scheduledDate, scheduledTime: parent.scheduledTime, urgent: parent.urgent,
        }));
      }
      await updateTodo(parent.id, { completed: true });
      return json({ children }, 201);
    }
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 200) throw new BadRequest('Title must be between 1 and 200 characters.');
    for (const key of ['urgent', 'someday']) {
      if (body[key] !== undefined && typeof body[key] !== 'boolean') throw new BadRequest('Invalid task flag.');
    }
    const schedule = scheduleFrom(body);
    if (body.someday && schedule?.scheduledDate) throw new BadRequest('Someday tasks cannot have a schedule.');
    return json(await createTodo(title, { ...schedule, urgent: body.urgent === true, someday: body.someday === true }), 201);
  } catch (error) { return failure(error); }
};

export const PATCH: APIRoute = async ({ request }) => {
  try {
    const body = await readBody(request);
    if (typeof body.id !== 'string') throw new BadRequest('Todo id is required.');
    const changes: { title?: string; completed?: boolean; notes?: string; urgent?: boolean; someday?: boolean } & Partial<Schedule> = {};
    for (const key of ['urgent', 'someday'] as const) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== 'boolean') throw new BadRequest('Invalid task flag.');
        changes[key] = body[key];
      }
    }
    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200) throw new BadRequest('Invalid title.');
      changes.title = body.title.trim();
    }
    if (body.completed !== undefined) {
      if (typeof body.completed !== 'boolean') throw new BadRequest('Invalid completed value.');
      changes.completed = body.completed;
    }
    if (body.notes !== undefined) {
      if (typeof body.notes !== 'string' || body.notes.length > 10000) throw new BadRequest('Notes must be 10,000 characters or fewer.');
      changes.notes = body.notes;
    }
    Object.assign(changes, scheduleFrom(body));
    const todo = await updateTodo(body.id, changes);
    return todo ? json(todo) : json({ error: 'Todo not found.' }, 404);
  } catch (error) { return failure(error); }
};

export const DELETE: APIRoute = async ({ request }) => {
  try {
    const id = new URL(request.url).searchParams.get('id');
    if (!id) throw new BadRequest('Todo id is required.');
    return await deleteTodo(id) ? new Response(null, { status: 204 }) : json({ error: 'Todo not found.' }, 404);
  } catch (error) { return failure(error); }
};
