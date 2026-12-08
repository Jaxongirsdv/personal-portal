// «Рабочий центр» внутри портала: задачи, резервные копии (в том числе прежнего центра на Python),
// импортированные файлы, Fieldnote и модули. Содержимое центра здесь тестовое, не настоящее.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { CenterStore, normalizedTimestamp } from '../server/center/store.js';
import { parseCsv, reportBaseline } from '../server/center/fieldnote.js';
import { preview } from '../server/center/library.js';
import { loadCatalog, loadConfig } from '../server/center/content.js';
import { createCenter } from '../server/center/api.js';
import { ChatStore } from '../server/center/chat-store.js';

const tmp = mkdtempSync(join(tmpdir(), 'center-test-'));
// Базы SQLite нужно закрыть до удаления папки, иначе Windows её не отдаст
const cleanups = [];
test.after(() => {
  for (const close of cleanups) close();
  rmSync(tmp, { recursive: true, force: true });
});

// Тестовое содержимое центра: три материала в двух проектах
const content = join(tmp, 'content');
mkdirSync(join(content, 'assets', 'modules', 'demo'), { recursive: true });
const MATERIALS = [
  { id: 'alpha', title: 'Альфа', area: 'Работа', summary: 'Первый', status: 'Готов', url: '/tools/alpha.html', library: [] },
  { id: 'beta', title: 'Бета', area: 'Работа', summary: 'Второй', status: 'Черновик', url: '', library: [] },
  { id: 'gamma', title: 'Гамма', area: 'Учёба', summary: 'Третий', status: 'Готов', url: '', library: [] },
];
writeFileSync(join(content, 'projects.json'), '﻿' + JSON.stringify(MATERIALS), 'utf8');
writeFileSync(join(content, 'catalog.json'), JSON.stringify([
  { id: 'alpha', title: 'Проект А', sections: { 'Раздел 1': ['alpha', 'beta'] } },
  { id: 'gamma' },
]));
const SAMPLE = { id: 'demo-sample', title: 'Пример', project_id: 'alpha', next_step: 'Открыть материал' };
writeFileSync(join(content, 'center.json'), JSON.stringify({
  sample: SAMPLE,
  linked: { alpha: ['alpha', 'beta'] },
  presets: { alpha: [{ label: 'Готовая', title: 'Карточка', next_step: 'Шаг', materials: ['alpha'] }] },
  legacy_links: { 'https://example.com/old': 'beta' },
  portal_links: { gamma: '#/office' },
}));
writeFileSync(join(content, 'assets', 'alpha.html'), '<!doctype html><title>alpha</title>');
writeFileSync(join(content, 'secret.txt'), 'вне assets');

// ── Хранилище задач ───────────────────────────────────────────

test('пример виден, пока его не сохранят; материалы по умолчанию из linked', () => {
  const s = new CenterStore(join(tmp, 'a.sqlite3'), { sample: SAMPLE, linked: { alpha: ['alpha', 'beta'] } });
  const [sample] = s.list();
  assert.equal(sample.id, 'demo-sample');
  assert.equal(sample.status, 'Открыта');
  assert.deepEqual(sample.materials.map((m) => m.material_id), ['alpha', 'beta']);
  assert.match(sample.updated_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
  const saved = s.save({ updated_at: sample.updated_at, status: 'В работе' }, 'demo-sample');
  assert.equal(saved.status, 'В работе');
  assert.equal(s.list().length, 1);
  s.close();
});

test('карточка: создание, проверка полей и конфликт правок из двух вкладок', () => {
  const s = new CenterStore(join(tmp, 'b.sqlite3'));
  assert.equal(s.list().length, 0, 'без настроек примера нет');
  const t = s.save({ title: '  Новая  ', project_id: 'gamma', due_date: '2026-12-31' });
  assert.equal(t.title, 'Новая');
  assert.equal(t.status, 'Открыта');
  assert.deepEqual(t.materials, [{ material_id: 'gamma', version: '' }]);
  assert.throws(() => s.save({ title: 'x', due_date: '2026-02-30' }), { status: 400 });
  assert.throws(() => s.save({ title: '' }), { status: 400 });
  assert.throws(() => s.save({ title: 'x', status: 'Потом' }), { status: 400 });
  assert.throws(() => s.save({ id: t.id, title: 'x' }), { status: 409 });
  assert.throws(() => s.save({ title: 'x', materials: [{ title: 'Ссылка', url: 'http://example.com' }] }), { status: 400 });
  const second = s.save({ updated_at: t.updated_at, title: 'Правка', materials: [{ title: 'Мой файл', url: 'https://example.com/f', version: 'v2' }] }, t.id);
  assert.deepEqual(second.materials, [{ version: 'v2', title: 'Мой файл', url: 'https://example.com/f' }]);
  assert.throws(() => s.save({ updated_at: t.updated_at, title: 'Старая вкладка' }, t.id), { status: 409 });
  assert.throws(() => s.save({ title: 'x' }, 'missing'), { status: 404 });
  s.close();
});

test('результат тренажёра записывается один раз, повтор с другим текстом — конфликт', () => {
  const s = new CenterStore(join(tmp, 'c.sqlite3'), { sample: SAMPLE });
  const first = s.recordResult('demo-sample', { id: 'try1', tool: 'line-simulator', text: 'Итог' });
  assert.equal(first.tool, 'line-simulator');
  assert.deepEqual(s.recordResult('demo-sample', { id: 'try1', tool: 'line-simulator', text: 'Итог' }), first);
  assert.throws(() => s.recordResult('demo-sample', { id: 'try1', tool: 'line-simulator', text: 'Другой' }), { status: 409 });
  assert.throws(() => s.recordResult('demo-sample', { id: 'try2', tool: 'calc', text: 'x' }), { status: 400 });
  assert.throws(() => s.recordResult('missing', { id: 'try3', tool: 'line-simulator', text: 'x' }), { status: 404 });
  assert.equal(s.find('demo-sample').results.length, 1);
  s.close();
});

test('копия прежнего центра (Python) восстанавливается, повтор ничего не дублирует', () => {
  const s = new CenterStore(join(tmp, 'd.sqlite3'));
  const body = Buffer.from('файл');
  const backup = {
    format: 'work-center-backup', version: 3,
    tasks: [{
      id: 'old-task', title: 'Из Python', project_id: 'beta', status: 'Готово', due_date: '',
      question: 'q', simulation: '', phrase: '', decision: '', next_step: '',
      updated_at: '2026-12-05T10:00:00.123456+00:00', materials: [{ material_id: 'beta', version: '' }],
      results: [{ id: 'r1', tool: 'meeting-studio', text: 'Встреча', at: '2026-12-05T11:00:00.5Z' }],
    }],
    files: [{ material: 'beta', name: 'заметка.txt', sha256: '8d2f8ed2e1af8e5fec5cdd4e6f63a9a32ba1a8b0b6c2f87fbd6fb8a1a4bf9a49', data: body.toString('base64') }],
  };
  // Контрольная сумма неверна — вся копия отклоняется, ничего не записано
  assert.throws(() => s.restore(backup, new Set(['beta'])), { status: 400 });
  assert.equal(s.list().length, 0);
  backup.files[0].sha256 = createHash('sha256').update(body).digest('hex');
  assert.throws(() => s.restore(backup, new Set(['alpha'])), { status: 400 }, 'неизвестный материал');
  assert.deepEqual(s.restore(backup, new Set(['beta'])), { added: 1, skipped: 0, files_added: 1 });
  const task = s.find('old-task');
  assert.equal(task.updated_at, '2026-12-05T10:00:00.123456Z');
  assert.equal(task.results[0].at, '2026-12-05T11:00:00.500000Z');
  assert.deepEqual(s.restore(backup, new Set(['beta'])), { added: 0, skipped: 1, files_added: 0 });
  const copy = s.backup();
  assert.equal(copy.files.length, 1);
  assert.equal(Buffer.from(copy.files[0].data, 'base64').toString(), 'файл');
  assert.throws(() => s.restore({ format: 'work-center-backup', version: 4, tasks: [] }, new Set()), { status: 400 });
  const { results, ...withoutResults } = backup.tasks[0];
  assert.ok(results);
  assert.throws(() => s.restore({ ...backup, version: 2, tasks: [{ ...withoutResults, id: 'x2' }] }, new Set()), { status: 400 });
  s.close();
});


test('даты из копии: без часового пояса не принимаются', () => {
  assert.equal(normalizedTimestamp('2026-12-05T15:00:00+05:00'), '2026-12-05T10:00:00.000000Z');
  assert.equal(normalizedTimestamp('2026-12-05 10:00Z'), '2026-12-05T10:00:00.000000Z');
  assert.throws(() => normalizedTimestamp('2026-12-05T10:00:00'), { status: 400 });
  assert.throws(() => normalizedTimestamp('вчера'), { status: 400 });
});

// ── Содержимое и каталог ──────────────────────────────────────

test('каталог: разделы, готовые карточки и материалы-разделы портала', () => {
  const projects = loadCatalog(content);
  assert.deepEqual(projects.map((p) => p.title), ['Проект А', 'Гамма']);
  assert.deepEqual(projects[0].sections[0].materials.map((m) => m.id), ['alpha', 'beta']);
  assert.equal(projects[0].presets[0].label, 'Готовая');
  assert.deepEqual(projects[1].sections, [{ title: 'Материалы', materials: [{ ...MATERIALS[2], portal: '#/office' }] }]);
  assert.equal(loadConfig(content).legacy['https://example.com/old'], 'beta');
});

test('каталог без материала в разделе считается ошибкой', () => {
  const broken = join(tmp, 'broken');
  mkdirSync(broken);
  writeFileSync(join(broken, 'projects.json'), JSON.stringify(MATERIALS));
  writeFileSync(join(broken, 'catalog.json'), JSON.stringify([{ id: 'alpha' }]));
  assert.throws(() => loadCatalog(broken), /unassigned/);
});

// ── Fieldnote ─────────────────────────────────────────────────

test('Fieldnote читает CSV с «;», русскими заголовками и кавычками', () => {
  const csv = '﻿Дата;Участок;Проблема;Простой, мин;Приоритет;Статус\n' +
    '2026-12-01;Линия 1;"Обрыв ленты; повтор";75;высокий;открыт\n' +
    '2026-12-02;Линия 1;"Обрыв ленты; повтор";10,5;низкий;закрыт\n' +
    '2026-12-03;Сушилка;Перегрев;;;\n' +
    ';;;;;\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].issue, 'Обрыв ленты; повтор');
  assert.equal(rows[1].duration_min, 10);
  assert.equal(rows[2].duration_min, null);
  assert.equal(rows[2].severity, 'Не указано');
  const report = reportBaseline(rows);
  assert.equal(report.high_priority, 1);
  assert.equal(report.open_count, 1);
  assert.equal(report.unknown_status, 1);
  assert.equal(report.total_downtime, 85);
  assert.deepEqual(report.repeat_groups, [{ label: 'Линия 1 · Обрыв ленты; повтор', count: 2 }]);
  assert.throws(() => parseCsv('a,b\n1,2'), /Не найден столбец/);
  assert.throws(() => parseCsv('  '), /пустой/);
});

// ── Предпросмотр документов ───────────────────────────────────

// Минимальный ZIP (без CRC: читатель его не проверяет)
function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBuf = Buffer.from(name);
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(Buffer.byteLength(text), 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(Buffer.byteLength(text), 24);
    dir.writeUInt16LE(nameBuf.length, 28); dir.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    central.push(dir, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('предпросмотр Word, Excel и текста в cp1251', () => {
  const docx = zip({ 'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>Привет</w:t></w:r><w:r><w:t xml:space="preserve"> &amp; мир</w:t></w:r></w:p><w:p><w:r><w:t>Вторая</w:t></w:r></w:p></w:body></w:document>' });
  assert.equal(preview('a.docx', docx), 'Привет & мир\nВторая');
  const xlsx = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Лист1" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Имя</t></si><si><t>Ода</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row><c t="s"><v>0</v></c><c><v>42</v></c></row><row><c t="s"><v>1</v></c><c t="inlineStr"><is><t>сам</t></is></c></row></sheetData></worksheet>',
  });
  assert.equal(preview('b.xlsx', xlsx), 'Лист1\nИмя  |  42\nОда  |  сам');
  assert.equal(preview('c.txt', Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2])), 'Привет');
});

// ── Личный чат ────────────────────────────────────────────────

test('чат: заголовок по первому вопросу, в том числе у чатов прежней версии', () => {
  const chats = new ChatStore(join(tmp, 'assistant.db'));
  const id = chats.create();
  chats.addExchange(id, 'Как подготовить план недели и что проверить к пятнице вечером?', 'Ответ');
  assert.equal(chats.list()[0].title, 'Как подготовить план недели и что проверить к...');
  assert.deepEqual(chats.messages(id).map((m) => m.role), ['user', 'assistant']);
  const old = chats.create('New chat');
  chats.addExchange(old, 'Коротко', 'Да');
  assert.equal(chats.list().find((c) => c.id === old).title, 'Коротко');
  chats.close();
});

// ── HTTP: центр как часть сервера портала ─────────────────────

const json = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};
const readJson = (req, limit) => new Promise((ok) => {
  let size = 0;
  const chunks = [];
  req.on('data', (c) => { size += c.length; if (size <= limit) chunks.push(c); });
  req.on('end', () => {
    if (size > limit) return ok({ tooBig: true });
    try { ok({ value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch { ok({ value: null }); }
  });
});

// Ollama и OpenAI подменены: настоящие сервисы в тестах не вызываются
const calls = [];
async function fakeFetch(url, init) {
  calls.push({ url, body: init.body && JSON.parse(init.body) });
  const reply = (data) => new Response(JSON.stringify(data), { status: 200 });
  if (url.endsWith('/api/tags')) return reply({ models: [{ name: 'tiny', size: 5, details: { parameter_size: '1B' } }] });
  if (url.endsWith('/api/chat')) {
    const body = JSON.parse(init.body);
    if (body.format === 'json') return reply({ message: { content: JSON.stringify({ summary: 'Сводка модели', hypotheses: ['Г'], checks: [], limitations: '' }) } });
    return reply({ message: { content: `Ответ ${body.model}` } });
  }
  if (url.startsWith('https://api.openai.com/')) return reply({ output: [{ content: [{ type: 'output_text', text: 'Ответ чата' }] }] });
  throw new TypeError('fetch failed');
}

async function startCenter(options) {
  const handle = createCenter({ json, readJson, fetch: fakeFetch, ...options });
  const server = http.createServer(async (req, res) => {
    if (!(await handle(req, res, new URL(req.url, 'http://x')))) json(res, 418, { error: 'не центр' });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  cleanups.push(() => { server.close(); handle.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, init = {}) => fetch(base + path, init);
}
const post = (body, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('HTTP: каталог, задачи и результат тренажёра', async () => {
  const call = await startCenter({ contentDir: content, dataDir: join(tmp, 'http-data'), env: {} });
  assert.deepEqual(await (await call('/api/center/status')).json(), { available: true });
  const catalog = await (await call('/api/center/catalog')).json();
  assert.equal(catalog.projects.length, 2);
  assert.equal(catalog.legacy['https://example.com/old'], 'beta');
  const tasks = await (await call('/api/center/tasks')).json();
  assert.deepEqual(tasks.map((t) => t.id), ['demo-sample']);
  const created = await call('/api/center/tasks', post({ title: 'Через HTTP', project_id: 'beta' }));
  assert.equal(created.status, 201);
  const task = await created.json();
  const updated = await call(`/api/center/tasks/${task.id}`, post({ updated_at: task.updated_at, status: 'Готово' }, 'PUT'));
  assert.equal((await updated.json()).status, 'Готово');
  const stale = await call(`/api/center/tasks/${task.id}`, post({ updated_at: task.updated_at, status: 'В работе' }, 'PUT'));
  assert.equal(stale.status, 409);
  const result = await call(`/api/center/tasks/${task.id}/results`, post({ id: 'att1', tool: 'counter-talk', text: 'Готово' }));
  assert.equal(result.status, 200);
  const notJson = await call('/api/center/tasks', { method: 'POST', body: '{}' });
  assert.equal(notJson.status, 415);
  assert.equal((await call('/api/center/nothing')).status, 404);
  const backup = await call('/api/center/backup');
  assert.match(backup.headers.get('content-disposition'), /project-center-\d{4}-\d{2}-\d{2}\.json/);
  const copy = await backup.json();
  assert.equal(copy.tasks.length, 2);
  const restored = await call('/api/center/restore', post(copy));
  // Несохранённый пример попадает в копию и из неё становится обычной карточкой — как в прежнем центре
  assert.deepEqual(await restored.json(), { added: 1, skipped: 1 });
  assert.equal((await call('/somewhere-else')).status, 418, 'чужие адреса центр не трогает');
});

test('HTTP: файлы материалов — загрузка, список, предпросмотр, скачивание', async () => {
  const call = await startCenter({ contentDir: content, dataDir: join(tmp, 'lib-data'), env: {} });
  const upload = (material, name, body) => call(`/api/library/${material}?name=${encodeURIComponent(name)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body,
  });
  const first = await (await upload('alpha', 'план работ.md', 'Строка 1')).json();
  assert.equal(first.added, 1);
  assert.equal((await (await upload('alpha', 'план работ.md', 'Строка 1')).json()).added, 0);
  assert.equal((await upload('alpha', '../x.md', 'x')).status, 400);
  assert.equal((await upload('nope', 'x.md', 'x')).status, 404);
  const list = await (await call('/api/library/alpha')).json();
  assert.deepEqual(list.map((f) => [f.title, f.kind, f.size]), [['план работ.md', 'document', Buffer.byteLength('Строка 1')]]);
  assert.equal(list[0].path, first.path);
  assert.deepEqual(await (await call(`${first.path}?preview=1`)).json(), { text: 'Строка 1' });
  const file = await call(first.path);
  assert.match(file.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''/);
  assert.equal(await file.text(), 'Строка 1');
  await upload('alpha', 'фото.png', Buffer.from([0x89, 0x50]));
  const png = (await (await call('/api/library/alpha')).json()).find((f) => f.kind === 'media');
  const inline = await call(`${png.path}?preview=1`);
  assert.equal(inline.headers.get('content-type'), 'image/png');
  assert.match(inline.headers.get('content-disposition'), /^inline/);
});

test('HTTP: страницы материалов только из assets', async () => {
  const call = await startCenter({ contentDir: content, dataDir: join(tmp, 'tools-data'), env: {} });
  const page = await call('/tools/alpha.html');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.equal((await call('/tools/..%2Fsecret.txt')).status, 404);
  // %2e%2e адресная строка схлопывает сама — центр такой адрес даже не получает
  assert.notEqual(await (await call('/tools/%2e%2e/secret.txt')).text(), 'вне assets');
  assert.equal((await call('/tools/missing.html')).status, 404);
  const script = await call('/static/tool-results.js');
  assert.equal(script.status, 200, 'тренажёры по-прежнему сохраняют результат в задачу');
  assert.match(await script.text(), /\/api\/center\/tasks\//);
});

test('HTTP: старый экран центра ведёт во вкладку «Задачи» ИИ-офиса', async () => {
  for (const contentDir of [content, join(tmp, 'nothing-here')]) {
    const call = await startCenter({ contentDir, dataDir: join(tmp, 'redirect-data'), env: {} });
    for (const path of ['/center', '/center/', '/center/index.html']) {
      const moved = await call(path, { redirect: 'manual' });
      assert.equal(moved.status, 302, path);
      assert.equal(moved.headers.get('location'), '/#/office:tasks', path);
    }
    assert.equal((await call('/center/app.js')).status, 404, 'прежнего экрана во фрейме больше нет');
  }
});

test('HTTP: модули Fieldnote, Астра и личный чат', async () => {
  const call = await startCenter({ contentDir: content, dataDir: join(tmp, 'mod-data'), env: { OPENAI_API_KEY: 'test' } });
  assert.deepEqual(await (await call('/api/modules/fieldnote/status')).json(), { ollama_available: true, models: ['tiny'] });
  const csv = 'issue,status\nПерегрев,open\nПерегрев,open\n';
  const rules = await (await call('/api/modules/fieldnote/analyze', post({ csv }))).json();
  assert.equal(rules.mode, 'rules');
  assert.equal(rules.open_count, 2);
  const model = await (await call('/api/modules/fieldnote/analyze', post({ csv, model: 'tiny' }))).json();
  assert.equal(model.mode, 'ollama');
  assert.equal(model.summary, 'Сводка модели');
  assert.equal(model.checks.length, rules.checks.length, 'без проверок от модели остаются проверки по правилам');
  const missing = await (await call('/api/modules/fieldnote/analyze', post({ csv, model: 'нет-такой' }))).json();
  assert.equal(missing.mode, 'rules');
  assert.equal((await call('/api/modules/fieldnote/analyze', post({ csv: 'a\n1' }))).status, 400);

  const status = await (await call('/api/modules/astra-local/status')).json();
  assert.deepEqual(status.models, [{ name: 'tiny', size: 5, parameterSize: '1B' }]);
  const astra = await call('/api/modules/astra-local/chat', post({ model: 'tiny', messages: [{ role: 'user', content: 'Привет' }] }));
  assert.deepEqual(await astra.json(), { answer: 'Ответ tiny', model: 'tiny' });
  assert.equal(calls.at(-1).body.messages[0].role, 'system');
  const practice = await call('/api/modules/english-skill/practice', post({ model: 'unknown', messages: [] }));
  assert.equal(practice.status, 400);

  const { id } = await (await call('/api/modules/personal-ai/chats', { method: 'POST' })).json();
  const said = await call(`/api/modules/personal-ai/chats/${id}`, post({ message: 'Здравствуй' }));
  assert.deepEqual(await said.json(), { reply: 'Ответ чата' });
  const { chats, configured } = await (await call('/api/modules/personal-ai/chats')).json();
  assert.equal(configured, true);
  assert.equal(chats[0].title, 'Здравствуй');
  assert.equal((await (await call(`/api/modules/personal-ai/chats/${id}`)).json()).length, 2);
  assert.equal((await call('/api/modules/personal-ai/chats/other')).status, 404);
  assert.equal((await call('/api/modules/ai-office/status')).status, 404, 'прокси к старому офису больше нет');
});

test('HTTP: без содержимого центра раздел недоступен', async () => {
  const call = await startCenter({ contentDir: join(tmp, 'nothing-here'), dataDir: join(tmp, 'empty-data'), env: {} });
  assert.deepEqual(await (await call('/api/center/status')).json(), { available: false });
  assert.equal((await call('/api/center/tasks')).status, 404);
  assert.equal((await call('/tools/alpha.html')).status, 404);
});

test('сервер портала отдаёт центр из CENTER_DIR', async () => {
  const PORT = 3350 + Math.floor(Math.random() * 9);
  const server = spawn(process.execPath, ['server.js'], {
    cwd: join(dirname(fileURLToPath(import.meta.url)), '..', 'server'),
    env: {
      ...process.env, AI_OFFICE_MOCK: '1', AI_OFFICE_PROJECTS: join(tmp, 'office'), PORT: String(PORT),
      CENTER_DIR: content, CENTER_DATA: join(tmp, 'server-data'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((ok, fail) => {
      server.stdout.on('data', (d) => String(d).includes('AI Office') && ok());
      server.on('exit', (code) => fail(new Error(`сервер завершился с кодом ${code}`)));
    });
    const base = `http://127.0.0.1:${PORT}`;
    assert.deepEqual(await (await fetch(`${base}/api/center/status`)).json(), { available: true });
    assert.equal((await (await fetch(`${base}/api/center/tasks`)).json())[0].id, 'demo-sample');
    const foreign = await fetch(`${base}/api/center/tasks`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(foreign.status, 403);
  } finally {
    // Сервер мог уже упасть (например, порт занят): тогда ждать его выхода нечего
    if (server.exitCode === null && server.signalCode === null) {
      const exited = new Promise((ok) => server.once('exit', ok));
      server.kill();
      await exited;
    }
  }
});
