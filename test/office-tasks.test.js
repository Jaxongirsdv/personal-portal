// Задача — главное: поручение команды принадлежит задаче офиса, а прежние поручения
// становятся задачами — ни одно не теряется. Данные здесь тестовые, во временной папке.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planAdoption, taskFromBrief, titleFromBrief, titleFromProject } from '../server/assignments.js';

const tmp = mkdtempSync(join(tmpdir(), 'office-tasks-test-'));
test.after(() => rmSync(tmp, { recursive: true, force: true }));

const project = (id, fields) => ({ id, task: 'Сравнить три CRM для малого бизнеса. Посчитать стоимость.', createdAt: Date.parse('2026-12-05T10:00:00Z'), status: 'done', messages: [], result: null, ...fields });

test('название задачи: заголовок итога директора, иначе первая фраза поручения', () => {
  assert.equal(titleFromProject(project('a', { result: 'Вступление\n# **CRM** для малого бизнеса\n\nТекст' })), 'CRM для малого бизнеса');
  assert.equal(titleFromProject(project('b', { result: 'Без заголовка' })), 'Сравнить три CRM для малого бизнеса.');
  assert.equal(titleFromBrief('\n\n  Короткая строка без точки  \nВторая строка'), 'Короткая строка без точки');
  const long = titleFromBrief('слово '.repeat(60));
  assert.ok(long.length <= 120 && long.endsWith('…') && !long.includes('сло…'), long);
  assert.equal(titleFromBrief(''), 'Поручение команды');
  assert.equal(titleFromBrief('Переведи письмо поставщику, сохрани тон: «Добрый день!\nМы получили…»'), 'Переведи письмо поставщику, сохрани тон',
    'цитата, оборванная концом строки, в название не идёт');
  assert.equal(titleFromBrief('Проект «Рядом»: план на месяц'), 'Проект «Рядом»: план на месяц', 'закрытая цитата остаётся');
  assert.deepEqual(taskFromBrief('Переведи письмо.\nТекст письма'), {
    title: 'Переведи письмо.', status: 'В работе', question: 'Переведи письмо.\nТекст письма',
  });
});

test('прежние поручения: одна задача на текст, упавшее и его повтор — вместе', () => {
  const failed = project('20260102100000-fail', { status: 'error', task: 'Повторённое поручение', createdAt: 1000 });
  const retried = project('20260102120000-redo', {
    task: 'Повторённое поручение', createdAt: 2000, result: '# Итог повтора',
    messages: [{ startedAt: 2100, endedAt: Date.parse('2026-01-02T13:00:00Z') }],
  });
  const lonely = project('20260103100000-solo', { status: 'error', task: 'Упало и не повторялось' });
  const linked = project('20261206090000-link', { taskId: 'office-old' });
  const plan = planAdoption([retried, lonely, failed, linked]);

  assert.equal(plan.length, 2, 'поручение с задачей не трогаем');
  const [both, single] = plan;
  assert.deepEqual(both.projects.map((p) => p.id), [failed.id, retried.id]);
  assert.equal(both.task.id, `office-${failed.id}`, 'номер — по первому поручению, повторный запуск найдёт ту же задачу');
  assert.equal(both.task.title, 'Итог повтора');
  assert.equal(both.task.status, 'Готово');
  assert.equal(both.task.question, 'Повторённое поручение');
  assert.equal(both.task.updated_at, '2026-01-02T13:00:00.000Z');
  assert.equal(single.task.status, 'Открыта', 'работа не сделана — задача открыта');
});

// ── Настоящий сервер на тестовых данных ──────────────────────

const content = join(tmp, 'content');
const data = join(tmp, 'data');
const office = join(tmp, 'office');
mkdirSync(content, { recursive: true });
mkdirSync(office, { recursive: true });
writeFileSync(join(content, 'projects.json'), JSON.stringify([{ id: 'alpha', title: 'Альфа', area: 'Работа', summary: '', status: '', url: '', library: [] }]));
writeFileSync(join(content, 'catalog.json'), JSON.stringify([{ id: 'alpha' }]));
const OLD = [
  project('20260101100000-robo', { result: '# Отчёт о роботе\n\nТекст', task: 'Разработать робота' }),
  project('20260102100000-fail', { status: 'error', task: 'Сравнить CRM', createdAt: Date.parse('2026-01-02T10:00:00Z') }),
  project('20260102120000-redo', { result: '# CRM: итог', task: 'Сравнить CRM', createdAt: Date.parse('2026-01-02T12:00:00Z') }),
];
for (const p of OLD) writeFileSync(join(office, `${p.id}.json`), JSON.stringify(p, null, 2));

async function withServer(check) {
  const PORT = 3370 + Math.floor(Math.random() * 9);
  const server = spawn(process.execPath, ['server.js'], {
    cwd: join(dirname(fileURLToPath(import.meta.url)), '..', 'server'),
    env: { ...process.env, AI_OFFICE_MOCK: '1', AI_OFFICE_PROJECTS: office, CENTER_DIR: content, CENTER_DATA: data, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  try {
    await new Promise((ok, fail) => {
      server.stdout.on('data', (d) => { log += d; if (String(d).includes('AI Office')) ok(); });
      server.on('exit', (code) => fail(new Error(`сервер завершился с кодом ${code}`)));
    });
    const base = `http://127.0.0.1:${PORT}`;
    const get = async (path) => (await fetch(base + path)).json();
    const start = (fields) => fetch(`${base}/api/projects`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'Переведи письмо партнёру.', mode: 'quick', ...fields }),
    });
    await check({ get, start, log });
  } finally {
    // Сервер мог уже упасть (например, порт занят): тогда ждать его выхода нечего
    if (server.exitCode === null && server.signalCode === null) {
      const exited = new Promise((ok) => server.once('exit', ok));
      server.kill();
      await exited;
    }
  }
}

const backups = () => (existsSync(join(data, 'backups')) ? readdirSync(join(data, 'backups')) : []);

test('прежние поручения стали выполненными задачами — с копией и без потерь', async () => {
  await withServer(async ({ get, log }) => {
    const tasks = await get('/api/center/tasks');
    const robot = tasks.find((t) => t.id === 'office-20260101100000-robo');
    const crm = tasks.find((t) => t.id === 'office-20260102100000-fail');
    assert.equal(tasks.length, 2, 'упавшее поручение и его повтор — одна задача');
    assert.deepEqual([robot.title, robot.status], ['Отчёт о роботе', 'Готово']);
    assert.deepEqual([crm.title, crm.status, crm.question], ['CRM: итог', 'Готово', 'Сравнить CRM']);

    const runs = await get('/api/projects');
    assert.deepEqual(runs.map((r) => r.taskId).sort(), [crm.id, crm.id, robot.id].sort(), 'каждое поручение знает свою задачу');
    const saved = JSON.parse(readFileSync(join(office, '20260101100000-robo.json'), 'utf8'));
    assert.equal(saved.result, OLD[0].result, 'отчёт остаётся в поручении');

    const copies = backups();
    const copy = copies.find((name) => name.startsWith('before-office-tasks-'));
    assert.ok(copy, 'копия до переноса поручений');
    assert.ok(existsSync(join(data, 'backups', copy, 'center.sqlite3')), 'копия базы задач до переноса');
    const before = JSON.parse(readFileSync(join(data, 'backups', copy, 'projects', '20260101100000-robo.json'), 'utf8'));
    assert.equal(before.taskId, undefined, 'копия поручения — как было до переноса');
    assert.match(log, /новых задач 2/);

    // Отчёты готовых поручений — итоги в карточках задач, тоже с копией базы до записи
    assert.deepEqual(robot.results.map((r) => [r.tool, r.title, r.next]), [['team', 'Отчёт о роботе', null]]);
    assert.deepEqual(crm.results.map((r) => [r.id, r.title]), [['20260102120000-redo', 'CRM: итог']], 'упавшее поручение итога не даёт');
    assert.equal(copies.length, 2);
    assert.ok(copies.some((name) => name.startsWith('before-team-results-')), 'копия до записи итогов');
  });
  // Второй запуск: переносить нечего — ни новых задач, ни новых копий
  await withServer(async ({ get }) => {
    assert.equal((await get('/api/center/tasks')).length, 2);
    assert.equal(backups().length, 2);
  });
});

test('поручение из карточки помнит задачу, без карточки — становится новой задачей', async () => {
  await withServer(async ({ get, start }) => {
    const fromCard = await start({ taskId: 'office-20260101100000-robo' });
    assert.equal(fromCard.status, 200);
    assert.equal((await fromCard.json()).taskId, 'office-20260101100000-robo');

    const unknown = await start({ taskId: 'no-such-task' });
    assert.equal(unknown.status, 400);
    assert.match((await unknown.json()).error, /Задача не найдена/);
    assert.equal((await start({ taskId: { id: 'x' } })).status, 400);

    const before = await get('/api/center/tasks');
    const loose = await (await start({})).json();
    const after = await get('/api/center/tasks');
    const created = after.find((t) => t.id === loose.taskId);
    assert.equal(after.length, before.length + 1);
    assert.deepEqual([created.title, created.status, created.question], ['Переведи письмо партнёру.', 'В работе', 'Переведи письмо партнёру.']);
    const listed = (await get('/api/projects')).find((r) => r.id === loose.id);
    assert.equal(listed.taskId, created.id);
  });
});
