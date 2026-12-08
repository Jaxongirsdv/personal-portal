// Итог в карточку: отчёт и файлы команды становятся результатом задачи, директор предлагает
// следующий шаг, а в «Следующий шаг» карточки он попадает только после подтверждения.
// Содержимое центра и поручения здесь тестовые, во временной папке; Claude не вызывается.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CenterStore } from '../server/center/store.js';
import { TEAM_LIMITS, briefOf, nextStepOf, sourcesOf, teamResult } from '../server/results.js';

const tmp = mkdtempSync(join(tmpdir(), 'team-results-test-'));
const cleanups = [];
test.after(() => {
  for (const close of cleanups) close();
  rmSync(tmp, { recursive: true, force: true });
});

const REPORT = [
  '# План запуска линии',
  '',
  '- Запуск возможен через **две недели**.',
  '- Бюджет укладывается в лимит.',
  '',
  '## Решения',
  'Подробности в [расчёте](https://a.example/calc), см. также https://b.example/norms, и снова https://a.example/calc.',
  '',
  '## Следующий шаг',
  '- **Согласовать** бюджет с отделом закупок до 15 декабря.',
  '',
  '## Источники',
  '- https://c.example/source',
].join('\n');

test('следующий шаг берётся из раздела «Следующий шаг» итога', () => {
  assert.equal(nextStepOf(REPORT), 'Согласовать бюджет с отделом закупок до 15 декабря.');
  assert.equal(nextStepOf('## ➡️ Следующий шаг:\nПозвонить поставщику.'), 'Позвонить поставщику.');
  assert.equal(nextStepOf('# Итог\n\n### следующий шаг\n1. Проверить цифры.\n## Другое'), 'Проверить цифры.');
  assert.equal(nextStepOf('## Следующий шаг\nПервый.\n## Ещё\n## Следующий шаг\nПоследний.'), 'Последний.', 'берётся последний раздел');
  assert.equal(nextStepOf('## Следующие шаги\n- раз\n- два'), '', 'список шагов — не один шаг');
  assert.equal(nextStepOf('Ответ без разделов.'), '');
  assert.equal(nextStepOf(null), '');
  const long = nextStepOf(`## Следующий шаг\n${'а'.repeat(2000)}`);
  assert.equal(long.length, TEAM_LIMITS.next);
  assert.ok(long.endsWith('…'));
});

test('короткий итог: заголовок, резюме до первого раздела и число источников', () => {
  assert.equal(briefOf(REPORT), '- Запуск возможен через **две недели**.\n- Бюджет укладывается в лимит.');
  assert.equal(sourcesOf(REPORT), 3, 'одна и та же ссылка считается один раз, и точка в конце не мешает');
  // Быстрый режим: заголовка и резюме нет — в карточку идёт начало ответа
  assert.equal(briefOf('Короткий ответ клиенту.\n\n## Следующий шаг\nОтправить письмо.'), 'Короткий ответ клиенту.');
  assert.equal(briefOf('# Только заголовок\n## Раздел\nТекст раздела.'), 'Текст раздела.');
  assert.equal(briefOf('# CRM: итог'), 'CRM: итог', 'отчёт из одного заголовка — без решёток');
  assert.equal(briefOf(''), '');
  assert.ok(briefOf(`# Т\n\n${'б'.repeat(5000)}`).length <= TEAM_LIMITS.brief);
});

test('запись итога: файлы команды без приложенных материалов, предложенный шаг', () => {
  const entry = teamResult(
    { id: '20261208100000-abcd', task: 'Подготовить план', mode: 'standard', result: REPORT, materials: [{ title: 'Альфа' }] },
    [{ name: 'materials/01-alpha.md' }, { name: 'budget.csv' }, { name: 'calc.py' }],
  );
  assert.equal(entry.id, '20261208100000-abcd');
  assert.equal(entry.tool, 'team');
  assert.equal(entry.title, 'План запуска линии');
  assert.deepEqual(entry.files, ['budget.csv', 'calc.py']);
  assert.deepEqual(entry.materials, ['Альфа']);
  assert.equal(entry.sources, 3);
  assert.deepEqual(entry.next, { text: 'Согласовать бюджет с отделом закупок до 15 декабря.', state: 'proposed' });
  // Без заголовка — название поручения, без раздела — без шага
  const quick = teamResult({ id: 'q1', task: 'Перевести письмо', mode: 'quick', result: 'Dear team, …' });
  assert.equal(quick.title, 'Перевести письмо');
  assert.equal(quick.next, null);
  // Название — как у задачи: без разметки и без цитаты, оборванной концом строки
  assert.equal(teamResult({ id: 'q2', task: 'Переведи письмо поставщику, сохрани тон: «Добрый день!\nМы получили…»', result: 'Dear …' }).title,
    'Переведи письмо поставщику, сохрани тон');
  assert.equal(teamResult({ id: 'q3', task: 'Поручение', result: '# **CRM** для малого бизнеса\n\nТекст' }).title, 'CRM для малого бизнеса');
});

test('итог в карточке: один раз, шаг принимается или отклоняется, копия его сохраняет', () => {
  const store = new CenterStore(':memory:');
  cleanups.push(() => store.close());
  const task = store.save({ title: 'Задача', next_step: 'Старый шаг' });
  const entry = teamResult({ id: 'p1', task: 'Поручение', mode: 'standard', result: REPORT }, [{ name: 'budget.csv' }]);

  const recorded = store.recordTeam(task.id, entry);
  assert.equal(recorded.next.state, 'proposed');
  assert.ok(recorded.at);
  assert.equal(store.recordTeam(task.id, entry), null, 'повторная запись ничего не меняет');
  assert.equal(store.find(task.id).results.length, 1);
  assert.equal(store.find(task.id).updated_at, task.updated_at, 'дата карточки не меняется: открытая карточка сохранится');
  assert.throws(() => store.recordResult(task.id, entry), /результат инструмента/, 'итог команды пишет только сервер');

  const accepted = store.decideNext(task.id, 'p1', true);
  assert.equal(accepted.next_step, 'Согласовать бюджет с отделом закупок до 15 декабря.');
  const team = accepted.results.find((r) => r.id === 'p1');
  assert.equal(team.next.state, 'accepted');
  assert.equal(team.next.replaced, 'Старый шаг', 'прежний шаг не теряется');
  assert.ok(team.next.decidedAt);
  assert.notEqual(accepted.updated_at, task.updated_at);
  assert.throws(() => store.decideNext(task.id, 'p1', false), /уже принято/);

  store.recordTeam(task.id, { ...entry, id: 'p2', project: 'p2' });
  const dismissed = store.decideNext(task.id, 'p2', false);
  assert.equal(dismissed.next_step, accepted.next_step, 'отказ не трогает «Следующий шаг»');
  assert.equal(dismissed.results.find((r) => r.id === 'p2').next.state, 'dismissed');
  store.recordTeam(task.id, { ...entry, id: 'p3', project: 'p3', next: null });
  assert.throws(() => store.decideNext(task.id, 'p3', true), /нет предложенного шага/);
  assert.throws(() => store.decideNext(task.id, 'nope', true), /нет предложенного шага/);
  assert.throws(() => store.decideNext(task.id, 'p2', 'да'), /принять ли/);
  assert.throws(() => store.recordTeam(task.id, { ...entry, id: 'p4', project: 'p4', text: '' }), /итог команды/);

  // Резервная копия центра переносит итоги и решения по шагам
  const copy = JSON.parse(JSON.stringify(store.backup()));
  const fresh = new CenterStore(':memory:');
  cleanups.push(() => fresh.close());
  assert.equal(fresh.restore(copy, []).added, 1);
  assert.deepEqual(fresh.find(task.id).results.map((r) => [r.id, r.next?.state ?? null]), [['p1', 'accepted'], ['p2', 'dismissed'], ['p3', null]]);
  assert.equal(fresh.find(task.id).results[0].next.replaced, 'Старый шаг');
  const broken = JSON.parse(JSON.stringify(copy));
  broken.tasks[0].results[0].next.state = 'может быть';
  assert.throws(() => new CenterStore(':memory:').restore(broken, []), /следующий шаг/);
});

// ── Настоящий сервер на тестовых данных ──────────────────────

const content = join(tmp, 'content');
const data = join(tmp, 'data');
const office = join(tmp, 'office');
mkdirSync(content, { recursive: true });
mkdirSync(office, { recursive: true });
writeFileSync(join(content, 'projects.json'), JSON.stringify([{ id: 'alpha', title: 'Альфа', area: 'Работа', summary: '', status: '', url: '', library: [] }]));
writeFileSync(join(content, 'catalog.json'), JSON.stringify([{ id: 'alpha' }]));

async function withServer(check) {
  const PORT = 3360 + Math.floor(Math.random() * 9);
  const server = spawn(process.execPath, ['server.js'], {
    cwd: join(dirname(fileURLToPath(import.meta.url)), '..', 'server'),
    env: { ...process.env, AI_OFFICE_MOCK: '1', AI_OFFICE_PROJECTS: office, CENTER_DIR: content, CENTER_DATA: data, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((ok, fail) => {
      server.stdout.on('data', (d) => { if (String(d).includes('AI Office')) ok(); });
      server.on('exit', (code) => fail(new Error(`сервер завершился с кодом ${code}`)));
    });
    const base = `http://127.0.0.1:${PORT}`;
    const call = async (path, method = 'GET', body) => {
      const res = await fetch(base + path, body === undefined ? { method } : {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: res.status, body: await res.json() };
    };
    await check(call);
  } finally {
    // Сервер мог уже упасть (например, порт занят): тогда ждать его выхода нечего
    if (server.exitCode === null && server.signalCode === null) {
      const exited = new Promise((ok) => server.once('exit', ok));
      server.kill();
      await exited;
    }
  }
}

const backups = () => {
  try { return readdirSync(join(data, 'backups')).filter((d) => d.startsWith('before-team-results-')); } catch { return []; }
};

test('готовое поручение кладёт итог в карточку, шаг записывается после подтверждения', async () => {
  // Прежнее готовое поручение: его итог попадает в карточку при запуске, без предложенного шага
  mkdirSync(data, { recursive: true });
  const db = new CenterStore(join(data, 'center.sqlite3'));
  const earlier = db.save({ title: 'Прежняя задача' });
  db.close();
  const OLD = '20261201090000-old1';
  const finishedAt = Date.parse('2026-12-01T10:00:00Z');
  writeFileSync(join(office, `${OLD}.json`), JSON.stringify({
    id: OLD, task: 'Прежнее поручение', mode: 'standard', taskId: earlier.id, status: 'done', createdAt: finishedAt - 3600000,
    messages: [{ startedAt: finishedAt - 600000, endedAt: finishedAt }], result: '# Прежний итог\n\n- Вывод прежней работы.\n\n## Следующий шаг\nЭтот шаг не предлагается.\n',
  }));

  await withServer(async (call) => {
    const tasks = async () => (await call('/api/center/tasks')).body;
    const old = (await tasks()).find((t) => t.id === earlier.id);
    assert.equal(old.results.length, 1);
    assert.deepEqual([old.results[0].id, old.results[0].title, old.results[0].next], [OLD, 'Прежний итог', null]);
    assert.match(old.results[0].at, /^2026-12-01T10:00:00/, 'дата итога — когда команда закончила, а не сегодняшняя');
    assert.equal(backups().length, 1, 'перед записью сделана копия базы задач');

    const created = await call('/api/center/tasks', 'POST', { title: 'Новая задача', project_id: 'alpha' });
    const taskId = created.body.id;
    const run = await call('/api/projects', 'POST', { task: 'Подготовь короткий план.', mode: 'quick', taskId });
    assert.equal(run.status, 200);
    let project;
    for (let i = 0; i < 100; i++) {
      project = (await call(`/api/projects/${run.body.id}`)).body;
      if (project.status !== 'running') break;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    assert.equal(project.status, 'done', project.error);
    assert.match(project.result, /## Следующий шаг\nТест: согласовать итог с руководителем до пятницы\./);

    const fresh = (await tasks()).find((t) => t.id === taskId);
    const team = fresh.results.find((r) => r.id === run.body.id);
    assert.equal(team.tool, 'team');
    assert.deepEqual(team.next, { text: 'Тест: согласовать итог с руководителем до пятницы.', state: 'proposed' });
    assert.equal(fresh.next_step, '', 'без подтверждения «Следующий шаг» не меняется');

    const accepted = await call(`/api/center/tasks/${taskId}/next-step`, 'POST', { result: run.body.id, accept: true });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.next_step, 'Тест: согласовать итог с руководителем до пятницы.');
    assert.equal((await call(`/api/center/tasks/${taskId}/next-step`, 'POST', { result: run.body.id, accept: false })).status, 409);
    assert.equal((await call(`/api/center/tasks/${taskId}/results`, 'POST', { ...team, id: 'fake' })).status, 400, 'страница не подделает итог команды');
  });

  // Повторный запуск: всё уже в карточках — ни новых записей, ни новых копий
  await withServer(async (call) => {
    const old = (await call('/api/center/tasks')).body.find((t) => t.id === earlier.id);
    assert.equal(old.results.length, 1);
  });
  assert.equal(backups().length, 1);
});
