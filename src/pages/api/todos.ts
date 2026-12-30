import type { APIRoute } from 'astro';
import { createTodo, deleteTodo, listTodos, updateTodo } from '../../lib/todos';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const failure = (error: unknown) => json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);

export const GET: APIRoute = async () => { try { return json(await listTodos()); } catch (error) { return failure(error); } };
export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json(); const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 200) return json({ error: 'Title must be between 1 and 200 characters.' }, 400);
    return json(await createTodo(title), 201);
  } catch (error) { return failure(error); }
};
export const PATCH: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    if (typeof body.id !== 'string') return json({ error: 'Todo id is required.' }, 400);
    const changes: { title?: string; completed?: boolean; notes?: string } = {};
    if (body.title !== undefined) { if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200) return json({ error: 'Invalid title.' }, 400); changes.title = body.title.trim(); }
    if (body.completed !== undefined) { if (typeof body.completed !== 'boolean') return json({ error: 'Invalid completed value.' }, 400); changes.completed = body.completed; }
    if (body.notes !== undefined) { if (typeof body.notes !== 'string' || body.notes.length > 10000) return json({ error: 'Notes must be 10,000 characters or fewer.' }, 400); changes.notes = body.notes; }
    const todo = await updateTodo(body.id, changes); return todo ? json(todo) : json({ error: 'Todo not found.' }, 404);
  } catch (error) { return failure(error); }
};
export const DELETE: APIRoute = async ({ request }) => {
  try { const id = new URL(request.url).searchParams.get('id'); if (!id) return json({ error: 'Todo id is required.' }, 400); return await deleteTodo(id) ? new Response(null, { status: 204 }) : json({ error: 'Todo not found.' }, 404); }
  catch (error) { return failure(error); }
};
