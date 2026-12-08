// Адрес /api/ask на настоящем сервере, запущенном в тестовом режиме: Claude не вызывается.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'server');
const PORT = 3390 + Math.floor(Math.random() * 9);
const BASE = `http://127.0.0.1:${PORT}`;
const projects = mkdtempSync(join(tmpdir(), 'ai-office-test-'));

const server = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  // Без содержимого центра: задачи офиса здесь не нужны, а настоящие данные тест не трогает
  env: { ...process.env, AI_OFFICE_MOCK: '1', AI_OFFICE_PROJECTS: projects, PORT: String(PORT),
    CENTER_DIR: join(projects, 'no-center'), CENTER_DATA: join(projects, 'no-center-data') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('AI Office') && resolve());
  server.on('exit', (code) => reject(new Error(`сервер завершился с кодом ${code}`)));
});
test.after(() => {
  server.kill();
  rmSync(projects, { recursive: true, force: true });
});

const SCHEMA = {
  reply: { type: 'string' },
  correction: { type: 'object', properties: { original: { type: 'string' }, fixed: { type: 'string' } } },
};
const ask = (body, headers = {}) => fetch(`${BASE}/api/ask`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('портал получает ответ нужной формы', async () => {
  const r = await ask({ system: 'Ты собеседник', prompt: 'Hello!', schema: SCHEMA, required: ['reply', 'correction'] });
  assert.equal(r.status, 200);
  const { answer } = await r.json();
  assert.equal(answer.reply, 'Тест: reply');
  assert.deepEqual(answer.correction, { original: 'Тест: original', fixed: 'Тест: fixed' });
});

test('запрос не по форме отклоняется до модели', async () => {
  const r = await ask({ system: 'x', prompt: 'y', schema: SCHEMA, required: ['нет'] });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /required/);
  assert.equal((await ask('не json')).status, 400);
});

test('слишком большой запрос не принимается', async () => {
  const r = await ask({ system: 'x', prompt: 'я'.repeat(200_000), schema: SCHEMA, required: [] });
  assert.equal(r.status, 413);
});

test('чужой сайт в браузере не может спросить модель через офис', async () => {
  const r = await ask({ system: 'x', prompt: 'y', schema: SCHEMA, required: [] }, { Origin: 'https://evil.example' });
  assert.equal(r.status, 403);
});

test('ответ только на POST', async () => {
  const r = await fetch(`${BASE}/api/ask`);
  assert.equal(r.status, 404);
});

const start = (fields) => fetch(`${BASE}/api/projects`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ task: 'Составь план занятий английским', mode: 'quick', ...fields }),
}).then((r) => r.json());

test('сводка прогресса английского сохраняется с проектом — только текст и не больше предела', async () => {
  assert.equal((await start({ english: '  - Уровень: A1  ' })).english, '- Уровень: A1');
  assert.equal((await start({})).english, undefined, 'без галочки сводки нет');
  assert.equal((await start({ english: { level: 'A1' } })).english, undefined, 'не текст — не сводка');
  assert.equal((await start({ english: 'я'.repeat(7000) })).english.length, 6000);
});
