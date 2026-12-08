// Сервер ИИ-офиса. Запуск: npm start в папке портала, затем откройте http://localhost:3300
//
// На этом компьютере сервер открывает весь «Личный портал» из его сборки (dist/), а ИИ-офис
// становится разделом портала: его экран собирается вместе с порталом из src/office/.

import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync, copyFileSync } from 'node:fs';
import { join, extname, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEAM } from './team.js';
import { runProject, MODES } from './office.js';
import { ask, engineName, engineCaps, resetClient, resetCliCheck } from './engine.js';
import { listFiles } from './files.js';
import { ASK_MODEL, ASK_MAX_BYTES, askError, askSystem, parseAnswer, mockAnswer } from './ask.js';
import { lastActivity, planAdoption, taskFromBrief } from './assignments.js';
import { teamResult } from './results.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3300;

// Сервер запускает агентов от вашей подписки и может выполнять Python, поэтому он доступен только
// с этого компьютера. Он слушает 127.0.0.1, а не все сетевые адреса — из локальной сети к нему не подключиться.
// Проверка Host и Origin не даёт сайтам, открытым в браузере, обращаться к серверу:
// ни подделанным запросом с чужой страницы, ни через подмену адреса (DNS rebinding).
const HOST = '127.0.0.1';
const LOCAL = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`]);
const isLocalRequest = ({ headers: { host, origin } }) =>
  LOCAL.has(host) && (origin === undefined || (origin.startsWith('http://') && LOCAL.has(origin.slice(7))));
// <id>.json — проект, <id>/ — его файлы. AI_OFFICE_PROJECTS — другая папка (например, для тестового режима)
const PROJECTS = process.env.AI_OFFICE_PROJECTS ? resolve(process.env.AI_OFFICE_PROJECTS) : join(ROOT, 'projects');
const ENV_FILE = join(ROOT, '.env');
mkdirSync(PROJECTS, { recursive: true });

// Сборка портала (npm start собирает её сама). PORTAL_DIST — другая сборка, если нужна она
const PORTAL_DIST = resolve(process.env.PORTAL_DIST || join(ROOT, '..', 'dist'));
const PORTAL_ASSETS = join(PORTAL_DIST, 'assets');

// .env → process.env
function loadEnv() {
  if (!existsSync(ENV_FILE)) return;
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();

const live = new Map(); // id → { project, listeners:Set, events:[], abort }

const projectDir = (id) => join(PROJECTS, id);
const save = (p) => writeFileSync(join(PROJECTS, `${p.id}.json`), JSON.stringify(p, null, 2), 'utf8');
const load = (id) => {
  const f = join(PROJECTS, `${id}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
};
const projectIds = () => readdirSync(PROJECTS).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

// Проекты, которые «работали» в момент остановки сервера, уже не продолжатся
for (const id of projectIds()) {
  const p = load(id);
  if (p?.status === 'running') {
    p.status = 'error';
    p.error = 'Работа прервана: сервер был остановлен.';
    save(p);
  }
}

// Сводка прогресса английского от портала: только текст и не длиннее этого
const ENGLISH_LIMIT = 6000;

/**
 * Материалы задачи — в папку поручения: materials/01-<материал>.md. Команда получает их текст
 * в задании, а у кого есть файлы, может прочитать и целиком. В проекте остаётся только список.
 */
function writeMaterials(workdir, attached) {
  if (!attached.length) return [];
  mkdirSync(join(workdir, 'materials'), { recursive: true });
  return attached.map((m, i) => {
    const file = `materials/${String(i + 1).padStart(2, '0')}-${m.id}.md`;
    writeFileSync(join(workdir, file), m.text, 'utf8');
    return { id: m.id, title: m.title, file, chars: m.text.length };
  });
}

function startProject(task, allowCode, mode, english, taskId, attached = []) {
  const id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
  const workdir = projectDir(id);
  mkdirSync(workdir, { recursive: true });
  const materials = writeMaterials(workdir, attached);
  const project = {
    id, task, mode, allowCode, ...(english ? { english } : {}), ...(taskId ? { taskId } : {}),
    ...(materials.length ? { materials } : {}),
    createdAt: Date.now(), status: 'running', messages: [], result: null,
  };
  const entry = { project, listeners: new Set(), events: [], abort: new AbortController() };
  live.set(id, entry);
  const emit = (ev) => {
    entry.events.push(ev);
    for (const l of entry.listeners) l(ev);
    if (ev.type === 'end') save(project);
  };
  save(project);
  runProject(project, emit, entry.abort.signal, { workdir })
    .then(() => { project.status = 'done'; })
    .catch((e) => {
      project.status = 'error';
      project.error = e.message;
      emit({ type: 'error', error: e.message });
      console.error(e);
    })
    .finally(async () => {
      save(project);
      // Итог в карточку до сообщения о готовности: страница сразу видит его в задаче
      if (project.status === 'done') await resultToTask(project);
      emit({ type: 'status', status: project.status });
      setTimeout(() => live.delete(id), 60_000);
    });
  return project;
}

const snapshot = (p, withMessages = true) => ({
  ...p, messages: withMessages ? p.messages : [], dir: projectDir(p.id), files: listFiles(projectDir(p.id)),
});

const json = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};
const body = (req) => new Promise((ok) => {
  let s = '';
  req.on('data', (c) => (s += c));
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { ok({}); } });
});
// Тело запроса не больше limit байт: { value } — разобранный JSON (null, если это не JSON), { tooBig: true } — больше лимита
const readJson = (req, limit) => new Promise((ok) => {
  let size = 0;
  const chunks = [];
  req.on('data', (c) => { size += c.length; if (size <= limit) chunks.push(c); });
  req.on('end', () => {
    if (size > limit) return ok({ tooBig: true });
    try { ok({ value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch { ok({ value: null }); }
  });
  req.on('error', () => ok({ value: null }));
});

// Разбор письма и реплики разговора для раздела «Учительская»: один ответ модели по форме, без инструментов.
// Запросов одновременно не больше двух, и каждый ждёт ответа не дольше двух минут
const ASK_TIMEOUT_MS = 2 * 60 * 1000;
const ASK_PARALLEL = 2;
let asking = 0;

async function askEnglish(value, signal) {
  const engine = await engineName();
  if (!engine) {
    throw Object.assign(new Error('Офис не подключён к Claude: выполните в терминале claude auth login или добавьте ключ API в разделе «ИИ-офис».'), { status: 503 });
  }
  if (asking >= ASK_PARALLEL) throw Object.assign(new Error('Офис уже отвечает на другие запросы. Попробуйте через минуту.'), { status: 429 });
  asking++;
  const timeout = AbortSignal.timeout(ASK_TIMEOUT_MS);
  const activeSignal = signal ? AbortSignal.any([signal,timeout]) : timeout;
  try {
    const { system, prompt, schema, required } = value;
    if (engine === 'mock') {
      await new Promise((r) => setTimeout(r, 400));
      return mockAnswer(schema);
    }
    const raw = await ask({
      system: askSystem(system, schema, required), prompt, model: ASK_MODEL,
      tools: [], cwd: PROJECTS, maxTokens: 8000, signal: activeSignal,
    });
    return parseAnswer(raw, schema, required);
  } catch (e) {
    if (/OAuth access token has expired|Failed to authenticate.*401/i.test(e.message)) {
      throw Object.assign(new Error('Вход в Claude истёк. Выполните в PowerShell claude auth login и повторите запрос.'), { status: 503 });
    }
    throw Object.assign(new Error(timeout.aborted ? 'Claude не ответил за две минуты. Попробуйте ещё раз.' : e.message), { status: 502 });
  } finally {
    asking--;
  }
}

async function answer(req, res) {
  const { value, tooBig } = await readJson(req, ASK_MAX_BYTES);
  if (tooBig) return json(res, 413, { error: 'Слишком большой запрос для офиса.' });
  const invalid = askError(value);
  if (invalid) return json(res, 400, { error: invalid });
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableFinished) abort.abort(); });
  try { return json(res, 200, { answer: await askEnglish(value, abort.signal) }); }
  catch (e) { return json(res, e.status || 502, { error: e.message }); }
}

let classroom;
let center;
const CENTER_DIR = resolve(process.env.CENTER_DIR || join(ROOT, '..', '..', 'work-center'));
const CENTER_PATHS = /^\/(center(\/|$)|api\/(center|library|modules)\/|tools\/|static\/tool-results\.js$)/;

// Задачи, материалы и инструменты офиса («Рабочий центр»): его материалы личные и лежат
// вне портала (CENTER_DIR), данные — в CENTER_DATA. Модуль загружается, когда нужен
async function getCenter() {
  if (!center) {
    const { createCenter } = await import('./center/api.js');
    center ??= createCenter({ contentDir: CENTER_DIR, dataDir: process.env.CENTER_DATA, json, readJson });
  }
  return center;
}

/** Задача поручения: выбранная в карточке или новая. Без задач на компьютере поручение живёт само. */
async function taskForAssignment(brief, taskId) {
  const tasks = (await getCenter()).tasks;
  if (taskId !== undefined && taskId !== null && taskId !== '') {
    if (!tasks.find(taskId)) throw Object.assign(new Error('Задача не найдена: обновите вкладку «Задачи» и дайте поручение из карточки снова.'), { status: 400 });
    return taskId;
  }
  // Поручение без карточки становится новой задачей: во «Задачах» видно всё, что делает команда
  return tasks.available() ? tasks.create(taskFromBrief(brief)).id : undefined;
}

/**
 * Задача — главное: прежние поручения без задачи становятся задачами. Один раз — потом у всех
 * поручений уже есть задача — и с копией: база задач и файлы поручений до переноса.
 */
async function adoptAssignments() {
  const loose = projectIds().map(load).filter((p) => p && !p.taskId);
  if (!loose.length) return;
  const tasks = (await getCenter()).tasks;
  if (!tasks.available()) return;
  const plan = planAdoption(loose);
  const dir = tasks.backup('before-office-tasks');
  mkdirSync(join(dir, 'projects'), { recursive: true });
  for (const p of loose) copyFileSync(join(PROJECTS, `${p.id}.json`), join(dir, 'projects', `${p.id}.json`));
  const added = tasks.adopt(plan.map((group) => group.task));
  for (const { task, projects } of plan) {
    for (const p of projects) {
      p.taskId = task.id;
      save(p);
    }
  }
  console.log(`Поручения команды стали задачами: поручений ${loose.length}, новых задач ${added}. Копия до переноса — ${dir}`);
}

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.csv': 'text/csv', '.txt': 'text/plain', '.md': 'text/markdown', '.py': 'text/plain', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
};
const BINARY = /^(image\/(?!svg)|audio\/|font\/|application\/octet-stream)/;
const typeOf = (f) => {
  const type = TYPES[extname(f).toLowerCase()] || 'application/octet-stream';
  return BINARY.test(type) ? type : `${type}; charset=utf-8`;
};

// Файл из папки dir — и только из неё: «..» и прочие попытки выйти наружу дают 404
function sendStatic(res, dir, rel) {
  let name;
  try { name = decodeURIComponent(rel); } catch { return res.writeHead(404).end('Not found'); }
  const file = resolve(dir, name);
  if (!file.startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end('Not found');
  res.writeHead(200, {
    'Content-Type': typeOf(file),
    // В именах файлов сборки — хеш содержимого, их можно хранить сколько угодно. Остальное браузер сверяет каждый раз
    'Cache-Control': file.startsWith(PORTAL_ASSETS + sep) ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(readFileSync(file));
}

const PORTAL_MISSING = `<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><title>Портал не собран</title>
<body style="font:16px/1.6 'Segoe UI',sans-serif;max-width:640px;margin:60px auto;padding:0 20px;color:#202b29;background:#f4f0e8">
<h1>Портал ещё не собран</h1>
<p>Сервер ИИ-офиса открывает «Личный портал», но не нашёл его сборку в папке <code>dist</code>.</p>
<p>Запустите его командой <code>npm start</code> в папке портала: она сначала соберёт портал.</p>
</body></html>`;

/**
 * Итог в карточку: отчёт и файлы готового поручения становятся результатом его задачи, а шаг,
 * предложенный директором, ждёт подтверждения в карточке. Без задач на компьютере ничего не делает.
 */
async function resultToTask(project) {
  if (!project.taskId || !project.result) return false;
  try {
    const tasks = (await getCenter()).tasks;
    if (!tasks.available() || !tasks.find(project.taskId)) return false;
    return !!tasks.recordTeam(project.taskId, teamResult(project, listFiles(projectDir(project.id))));
  } catch (e) {
    console.error('Итог поручения в карточку задачи:', e.message);
    return false;
  }
}

/**
 * Прежние готовые поручения тоже получают итог в карточке своей задачи — без предложенного шага:
 * их отчёты писались до этого. Один раз и с копией базы задач до записи.
 */
async function resultsOfEarlierAssignments() {
  const done = projectIds().map(load).filter((p) => p?.status === 'done' && p.taskId && p.result);
  if (!done.length) return;
  const tasks = (await getCenter()).tasks;
  if (!tasks.available()) return;
  // Только то, что запишется: иначе непригодный отчёт заставлял бы делать копию при каждом запуске
  const ready = done.filter((p) => tasks.find(p.taskId)?.results.every((r) => r.id !== p.id)).flatMap((p) => {
    const entry = { ...teamResult(p, listFiles(projectDir(p.id))), next: null };
    try { tasks.checkTeam(entry); } catch (e) {
      console.error(`Итог поручения ${p.id} не подходит для карточки:`, e.message);
      return [];
    }
    // Дата итога — когда команда закончила работу: файл поручения мог меняться и позже
    return [{ p, entry, finished: new Date(lastActivity(p)).toISOString() }];
  });
  if (!ready.length) return;
  const dir = tasks.backup('before-team-results');
  let added = 0;
  for (const { p, entry, finished } of ready) {
    try {
      if (tasks.recordTeam(p.taskId, entry, finished)) added++;
    } catch (e) { console.error(`Итог поручения ${p.id} в карточку:`, e.message); }
  }
  console.log(`Итоги прежних поручений записаны в карточки задач: ${added}. Копия базы до записи — ${dir}`);
}

try { await adoptAssignments(); } catch (e) { console.error('Поручения команды → задачи:', e.message); }
try { await resultsOfEarlierAssignments(); } catch (e) { console.error('Итоги прежних поручений → карточки:', e.message); }

http.createServer(async (req, res) => {
  if (!isLocalRequest(req)) return json(res, 403, { error: 'AI Office доступен только с этого компьютера' });
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/status') {
      const engine = await engineName();
      return json(res, 200, { engine, caps: engineCaps(engine), team: TEAM.map(({ prompt, ...t }) => t) });
    }
    if (p === '/api/key' && req.method === 'POST') {
      const { key } = await body(req);
      if (!key || !/^sk-ant-/.test(key)) return json(res, 400, { error: 'Ключ должен начинаться с sk-ant-' });
      const rest = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('ANTHROPIC_API_KEY=')) : [];
      writeFileSync(ENV_FILE, [...rest, `ANTHROPIC_API_KEY=${key.trim()}`].join('\n') + '\n', 'utf8');
      process.env.ANTHROPIC_API_KEY = key.trim();
      resetClient();
      const engine = await engineName();
      return json(res, 200, { engine, caps: engineCaps(engine) });
    }
    if (p === '/api/recheck' && req.method === 'POST') {
      resetCliCheck();
      const engine = await engineName();
      return json(res, 200, { engine, caps: engineCaps(engine) });
    }
    if (p === '/api/ask' && req.method === 'POST') return await answer(req, res);
    if (p.startsWith('/api/classroom/')) {
      const { handleClassroom } = await import('./classroom-api.js');
      classroom ??= handleClassroom({
        dir: process.env.CLASSROOM_DATA || join(PROJECTS, 'classroom'),
        askEnglish, engineName, json, readJson,
      });
      return await classroom(req, res, url);
    }
    // «Рабочий центр»: задачи, материалы и инструменты офиса
    if (CENTER_PATHS.test(p) && await (await getCenter())(req, res, url)) return;
    if (p === '/api/projects' && req.method === 'GET') {
      const list = projectIds().map((id) => {
        const pr = live.get(id)?.project || load(id);
        return { id: pr.id, task: pr.task, mode: pr.mode, createdAt: pr.createdAt, status: pr.status, taskId: pr.taskId };
      }).sort((a, b) => b.createdAt - a.createdAt);
      return json(res, 200, list);
    }
    if (p === '/api/projects' && req.method === 'POST') {
      const { task, allowCode, mode, english, taskId, materials = [] } = await body(req);
      if (typeof task !== 'string' || !task.trim()) return json(res, 400, { error: 'Пустая задача' });
      if (!(await engineName())) return json(res, 400, { error: 'Нет доступа к Claude: войдите в Claude Code или добавьте ключ API.' });
      const summary = typeof english === 'string' ? english.trim().slice(0, ENGLISH_LIMIT) : '';
      let link;
      let attached = [];
      try {
        // Материалы — только из карточки задачи и только с отметкой «можно отправлять в Claude»:
        // иначе поручение не начинается, и текст материала не уходит с компьютера
        if (!Array.isArray(materials) || (materials.length && !taskId)) {
          return json(res, 400, { error: 'Материалы прикладываются к поручению из карточки задачи.' });
        }
        if (materials.length) attached = (await getCenter()).tasks.attachments(taskId, materials);
        link = await taskForAssignment(task.trim(), taskId);
      } catch (e) { return json(res, e.status || 500, { error: e.message }); }
      return json(res, 200, startProject(task.trim(), allowCode !== false, Object.hasOwn(MODES, mode) ? mode : 'standard', summary, link, attached));
    }
    let m;
    if ((m = p.match(/^\/api\/projects\/([\w-]+)$/))) {
      const pr = live.get(m[1])?.project || load(m[1]);
      return pr ? json(res, 200, snapshot(pr)) : json(res, 404, { error: 'Не найден' });
    }
    if ((m = p.match(/^\/api\/projects\/([\w-]+)\/stop$/)) && req.method === 'POST') {
      live.get(m[1])?.abort.abort();
      return json(res, 200, { ok: true });
    }
    if ((m = p.match(/^\/api\/projects\/([\w-]+)\/files\/(.+)$/))) {
      // Скачать файл проекта (только из его папки)
      const dir = resolve(projectDir(m[1]));
      let rel;
      try { rel = decodeURIComponent(m[2]); } catch { return json(res, 400, { error: 'Неверный путь' }); }
      const file = resolve(dir, rel);
      if (!file.startsWith(dir + sep) || !existsSync(file)) return json(res, 404, { error: 'Файл не найден' });
      res.writeHead(200, {
        'Content-Type': typeOf(file),
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(rel.split('/').pop())}`,
      });
      return res.end(readFileSync(file));
    }
    if ((m = p.match(/^\/api\/projects\/([\w-]+)\/events$/))) {
      // Живой поток: сначала всё, что уже было, затем новое
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      const send = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
      const entry = live.get(m[1]);
      if (!entry) {
        const pr = load(m[1]);
        send({ type: 'snapshot', project: pr && snapshot(pr) });
        return res.end();
      }
      send({ type: 'snapshot', project: snapshot(entry.project, false) });
      entry.events.forEach(send);
      entry.listeners.add(send);
      req.on('close', () => entry.listeners.delete(send));
      return;
    }
    if (p.startsWith('/api/')) return json(res, 404, { error: 'Нет такого адреса' });
    // Всё остальное — сам портал, вместе с разделом офиса
    if (!existsSync(join(PORTAL_DIST, 'index.html'))) {
      res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(PORTAL_MISSING);
    }
    return sendStatic(res, PORTAL_DIST, p === '/' ? 'index.html' : p.slice(1));
  } catch (e) {
    console.error(e);
    json(res, 500, { error: e.message });
  }
}).listen(PORT, HOST, () => console.log(`AI Office: http://localhost:${PORT}`));
