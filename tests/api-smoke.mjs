import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const directory = await mkdtemp(path.join(os.tmpdir(), 'daylight-api-'));
const socket = createServer();
await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const server = spawn(process.execPath, ['node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1', '--port', String(port)], {
  env: { ...process.env, DB_PROVIDER: 'file', TODO_DATA_DIR: directory }, stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
server.stdout.on('data', (chunk) => { output += chunk; });
server.stderr.on('data', (chunk) => { output += chunk; });
const base = 'http://127.0.0.1:' + port;
async function api(method, body) {
  const response = await fetch(base + '/api/todos', {
    method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  assert.ok(response.ok, 'API returned ' + response.status + ': ' + await response.clone().text());
  return response.json();
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) throw new Error('Astro exited early: ' + output);
    try { const response = await fetch(base, { signal: AbortSignal.timeout(1500) }); if (response.ok) { ready = true; break; } } catch {}
    await delay(250);
  }
  assert.ok(ready, 'Astro did not start: ' + output);
  let task = await api('POST', { title: 'Smoke test', scheduledDate: '2027-01-01' });
  for (let day = 2; day <= 6; day++) {
    task = await api('PATCH', { id: task.id, scheduledDate: '2027-01-0' + day, scheduledTime: null });
  }
  assert.equal(task.snoozeCount, 5);
  task = await api('PATCH', { id: task.id, someday: true });
  assert.equal(task.someday, true);
  assert.equal(task.scheduledDate, null);
  assert.equal(task.snoozeCount, 0);
  const result = await api('POST', { action: 'breakdown', id: task.id, titles: ['First step', 'Second step'] });
  assert.equal(result.children.length, 2);
  const all = await api('GET');
  assert.equal(all.find((item) => item.id === task.id).completed, true);
  console.log('API smoke test passed');
} finally {
  server.kill();
  await new Promise((resolve) => { if (server.exitCode !== null) resolve(); else server.once('exit', resolve); });
  await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
