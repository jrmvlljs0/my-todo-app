import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('consecutive schedule pushes, urgency and Someday persist in the file store', async () => {
  const originalDirectory = process.cwd();
  const directory = await mkdtemp(path.join(os.tmpdir(), 'daylight-test-'));
  try {
    process.chdir(directory);
    process.env.DB_PROVIDER = 'file';
    const { createTodo, updateTodo, listTodos } = await import('../src/lib/todos.ts');
    let todo = await createTodo('Prepare report', { scheduledDate: '2027-01-01', scheduledTime: '09:00' });
    assert.equal(todo.snoozeCount, 0);
    for (let day = 2; day <= 6; day++) {
      todo = await updateTodo(todo.id, { scheduledDate: '2027-01-0' + day, scheduledTime: '09:00' });
    }
    assert.equal(todo.snoozeCount, 5);
    assert.equal((await listTodos())[0].snoozeCount, 5);
    todo = await updateTodo(todo.id, { scheduledDate: '2027-01-06', scheduledTime: '10:00' });
    assert.equal(todo.snoozeCount, 6);
    todo = await updateTodo(todo.id, { scheduledDate: '2027-01-04', scheduledTime: null });
    assert.equal(todo.snoozeCount, 0);
    todo = await updateTodo(todo.id, { urgent: true });
    todo = await updateTodo(todo.id, { scheduledDate: '2027-01-05', scheduledTime: null });
    assert.equal(todo.snoozeCount, 0);
    todo = await updateTodo(todo.id, { urgent: false, someday: true });
    assert.equal(todo.someday, true);
    assert.equal(todo.scheduledDate, null);
    assert.equal(todo.snoozeCount, 0);
    todo = await updateTodo(todo.id, { scheduledDate: '2027-01-10', scheduledTime: null });
    assert.equal(todo.someday, false);
    assert.equal(todo.snoozeCount, 0);
  } finally {
    process.chdir(originalDirectory);
    await rm(directory, { recursive: true, force: true });
  }
});
