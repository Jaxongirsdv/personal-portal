// AI Office — веб-сервер. Запуск: npm start, затем откройте http://localhost:3300
//
// На этом компьютере сервер открывает весь «Личный портал», а ИИ-офис становится его разделом.
// Портал берётся из сборки соседней папки english-portal, раздел офиса — из папки portal/.

import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { join, extname, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEAM } from './team.js';
import { runProject, MODES } from './office.js';
import { ask, engineName, engineCaps, resetClient, resetCliCheck } from './engine.js';
import { listFiles } from './files.js';
import { ASK_MODEL, ASK_MAX_BYTES, askError, askSystem, parseAnswer, mockAnswer } from './ask.js';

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

// Сборка портала (npm start собирает её сама) и раздел офиса для него.
// PORTAL_DIST — другая сборка портала, если она лежит не по соседству.
const PORTAL_DIST = resolve(process.env.PORTAL_DIST || join(ROOT, '..', 'english-portal', 'dist'));
const PORTAL_ASSETS = join(PORTAL_DIST, 'assets');
const SECTION = join(ROOT, 'portal');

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

function startProject(task, allowCode, mode, english) {
  const id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
  const project = {
    id, task, mode, allowCode, ...(english ? { english } : {}),
    createdAt: Date.now(), status: 'running', messages: [], result: null,
  };
  const workdir = projectDir(id);
  mkdirSync(workdir, { recursive: true });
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
    .finally(() => {
      save(project);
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

// Разбор письма и реплики разговора для раздела «Английский»: один ответ модели по форме, без инструментов.
// Запросов одновременно не больше двух, и каждый ждёт ответа не дольше двух минут
const ASK_TIMEOUT_MS = 2 * 60 * 1000;
const ASK_PARALLEL = 2;
let asking = 0;

async function answer(req, res) {
  const { value, tooBig } = await readJson(req, ASK_MAX_BYTES);
  if (tooBig) return json(res, 413, { error: 'Слишком большой запрос для офиса.' });
  const problem = askError(value);
  if (problem) return json(res, 400, { error: problem });
  const engine = await engineName();
  if (!engine) {
    return json(res, 503, { error: 'Офис не подключён к Claude: выполните в терминале claude auth login или добавьте ключ API в разделе «ИИ-офис».' });
  }
  if (asking >= ASK_PARALLEL) return json(res, 429, { error: 'Офис уже отвечает на другие запросы. Попробуйте через минуту.' });

  asking++;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ASK_TIMEOUT_MS);
  // Страницу закрыли, не дождавшись ответа, — Claude можно остановить
  res.on('close', () => { if (!res.writableFinished) abort.abort(); });
  try {
    const { system, prompt, schema, required } = value;
    if (engine === 'mock') {
      await new Promise((r) => setTimeout(r, 400));
      return json(res, 200, { answer: mockAnswer(schema) });
    }
    const raw = await ask({
      system: askSystem(system, schema, required), prompt, model: ASK_MODEL,
      tools: [], cwd: PROJECTS, maxTokens: 8000, signal: abort.signal,
    });
    return json(res, 200, { answer: parseAnswer(raw, schema, required) });
  } catch (e) {
    return json(res, 502, { error: abort.signal.aborted ? 'Claude не ответил за две минуты. Попробуйте ещё раз.' : e.message });
  } finally {
    clearTimeout(timer);
    asking--;
  }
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
<p>Сервер ИИ-офиса открывает «Личный портал», но не нашёл его сборку в папке <code>english-portal/dist</code>.</p>
<p>Запустите офис командой <code>npm start</code> в папке <code>ai-office</code>: она сначала соберёт портал.</p>
</body></html>`;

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
    if (p === '/api/projects' && req.method === 'GET') {
      const list = projectIds().map((id) => {
        const pr = live.get(id)?.project || load(id);
        return { id: pr.id, task: pr.task, mode: pr.mode, createdAt: pr.createdAt, status: pr.status };
      }).sort((a, b) => b.createdAt - a.createdAt);
      return json(res, 200, list);
    }
    if (p === '/api/projects' && req.method === 'POST') {
      const { task, allowCode, mode, english } = await body(req);
      if (typeof task !== 'string' || !task.trim()) return json(res, 400, { error: 'Пустая задача' });
      if (!(await engineName())) return json(res, 400, { error: 'Нет доступа к Claude: войдите в Claude Code или добавьте ключ API.' });
      const summary = typeof english === 'string' ? english.trim().slice(0, ENGLISH_LIMIT) : '';
      return json(res, 200, startProject(task.trim(), allowCode !== false, Object.hasOwn(MODES, mode) ? mode : 'standard', summary));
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
    // Раздел офиса для портала: extensions.js портал ищет рядом с собой, остальное лежит под /office/
    if (p === '/extensions.js') return sendStatic(res, SECTION, 'extensions.js');
    if (p.startsWith('/office/')) return sendStatic(res, SECTION, p.slice('/office/'.length));
    // Всё остальное — сам портал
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
