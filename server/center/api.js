// «Рабочий центр» — данные вкладок «Задачи», «Материалы» и «Инструменты» ИИ-офиса:
// задачи, материалы, импортированные файлы и модули. Экран рисует сам офис (src/office/work.js).
//
//   /center                 — старый адрес экрана центра, ведёт во вкладку «Задачи» офиса
//   /api/center/…           — состояние, каталог, задачи, результаты, резервная копия, отметки «в Claude»
//   /api/library/…          — импортированные файлы материалов
//   /api/modules/…          — действия встроенных модулей (Fieldnote, Астра, ИИ-чат, практика B1)
//   /tools/…                — страницы и файлы материалов из папки содержимого
//   /static/tool-results.js — общий скрипт тренажёров «Сохранить результат в задачу»
//
// Содержимое (contentDir) личное и живёт вне портала; без него раздел просто не появляется.
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { materialText } from './attach.js';
import { hasContent, loadCatalog, loadConfig, loadMaterials } from './content.js';
import { entries, filePath, getFile, kind, MAX_FILE, preview, putFile, sha256 } from './library.js';
import { createModules } from './modules.js';
import { CenterStore, ID, RequestError, checkTeamResult } from './store.js';

// Общий скрипт тренажёров: страницы инструментов подключают его по /static/tool-results.js
const STATIC_DIR = join(dirname(fileURLToPath(import.meta.url)), 'static');
const OFFICE_TASKS = '/#/office:tasks';
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv', '.md': 'text/markdown',
  '.txt': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2', '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const TEXT = /^(text\/|application\/(json|manifest\+json)|image\/svg)/;
const typeOf = (name) => {
  const type = TYPES[extname(name).toLowerCase()] || 'application/octet-stream';
  return TEXT.test(type) ? `${type}; charset=utf-8` : type;
};
const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const MAX_JSON = 32 * 1024 * 1024;
const MAX_RESTORE = 512 * 1024 * 1024;

function send(res, status, body, type, extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': body.length, ...NO_STORE, ...extra });
  res.end(body);
}

/** Файл из base и только из неё. */
function serveFile(res, base, rel) {
  const parts = rel.split('/');
  if (!rel || parts.some((p) => ['', '.', '..'].includes(p)) || /[\\:\0]/.test(rel)) return false;
  const root = resolve(base);
  const file = resolve(root, rel);
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return false;
  send(res, 200, readFileSync(file), typeOf(file));
  return true;
}

function readBody(req, limit) {
  return new Promise((ok, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= limit) chunks.push(c); });
    req.on('end', () => (size > limit ? fail(new RequestError(413, 'Выберите непустой файл до 64 МБ.')) : ok(Buffer.concat(chunks))));
    req.on('error', fail);
  });
}

const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function createCenter({ contentDir, dataDir, json, readJson, ollama, fetch, env }) {
  const content = contentDir ? resolve(contentDir) : '';
  const data = resolve(dataDir || join(content, 'data'));
  let store;
  let modules;
  const available = () => hasContent(content);
  const config = () => loadConfig(content);
  const openStore = () => {
    if (!store) {
      mkdirSync(data, { recursive: true });
      const { sample, linked } = config();
      store = new CenterStore(join(data, 'center.sqlite3'), { sample, linked });
    }
    return store;
  };
  const materialIds = () => new Set(loadMaterials(content).map((m) => m.id));

  async function object(req, limit = MAX_JSON) {
    if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] || '')) {
      throw new RequestError(415, 'Используйте формат application/json.');
    }
    const { value, tooBig } = await readJson(req, limit);
    if (tooBig) throw new RequestError(413, 'Пустой запрос или файл больше 32 МБ.');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, 'Ожидается объект JSON.');
    return value;
  }

  async function library(req, res, parts, url) {
    const [material, digest, name] = parts;
    if (!materialIds().has(material)) throw new RequestError(404, 'Материал не найден.');
    const db = openStore().db;
    const read = ['GET', 'HEAD'].includes(req.method);
    if (parts.length === 1 && read) return json(res, 200, entries(db, material));
    if (parts.length === 1 && req.method === 'POST') {
      const size = Number(req.headers['content-length']);
      if (!(size > 0 && size <= MAX_FILE)) throw new RequestError(400, 'Выберите непустой файл до 64 МБ.');
      const body = await readBody(req, MAX_FILE);
      if (body.length !== size) throw new RequestError(400, 'Загрузка файла прервалась.');
      const fileName = url.searchParams.get('name') ?? '';
      let added;
      try { added = putFile(db, material, fileName, body); }
      catch (e) { throw new RequestError(400, e.message); }
      return json(res, 200, { added, path: filePath(material, sha256(body), fileName) });
    }
    if (parts.length === 3 && read) {
      const body = getFile(db, material, digest, name);
      if (!body) throw new RequestError(404, 'Файл не найден.');
      const wantsPreview = url.searchParams.has('preview');
      const type = kind(name);
      if (wantsPreview && type === 'document') {
        try { return json(res, 200, { text: preview(name, body) }); }
        catch { throw new RequestError(422, 'Предпросмотр недоступен. Можно скачать оригинал.'); }
      }
      const inline = wantsPreview && type === 'media';
      return send(res, 200, body, inline ? typeOf(name) : 'application/octet-stream', {
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      });
    }
    throw new RequestError(404, 'Файл не найден.');
  }

  async function api(req, res, route) {
    const s = openStore();
    let m;
    if (req.method === 'GET' && route === 'catalog') {
      const c = config();
      return json(res, 200, { projects: loadCatalog(content, c), legacy: c.legacy, cloud: s.cloudAllowed() });
    }
    // Отметка «можно отправлять в Claude» у материала: без неё его текст не уходит с компьютера
    if (req.method === 'POST' && route === 'cloud') {
      const { material, allowed } = await object(req);
      if (!materialIds().has(material)) throw new RequestError(404, 'Материал не найден.');
      return json(res, 200, { cloud: s.setCloud(material, allowed) });
    }
    if (req.method === 'GET' && route === 'tasks') return json(res, 200, s.list());
    if (req.method === 'GET' && route === 'backup') {
      const body = Buffer.from(JSON.stringify(s.backup()));
      return send(res, 200, body, 'application/json; charset=utf-8', {
        'Content-Disposition': `attachment; filename="project-center-${localDay()}.json"`,
      });
    }
    if (req.method === 'POST' && route === 'restore') {
      const payload = await object(req, MAX_RESTORE);
      return json(res, 200, s.restore(payload, materialIds()));
    }
    if (req.method === 'POST' && route === 'tasks') return json(res, 201, s.save(await object(req)));
    if ((m = /^tasks\/([^/]+)$/.exec(route)) && req.method === 'PUT' && ID.test(m[1])) {
      return json(res, 200, s.save(await object(req), m[1]));
    }
    if ((m = /^tasks\/([^/]+)\/results$/.exec(route)) && req.method === 'POST' && ID.test(m[1])) {
      return json(res, 200, s.recordResult(m[1], await object(req)));
    }
    // Следующий шаг, предложенный директором: принять (в «Следующий шаг» карточки) или отказаться
    if ((m = /^tasks\/([^/]+)\/next-step$/.exec(route)) && req.method === 'POST' && ID.test(m[1])) {
      const { result, accept } = await object(req);
      return json(res, 200, s.decideNext(m[1], result, accept));
    }
    throw new RequestError(404, 'Адрес не найден.');
  }

  /** true — запрос обработан центром. */
  async function handle(req, res, url) {
    const p = url.pathname;
    const read = ['GET', 'HEAD'].includes(req.method);
    if (p === '/api/center/status') return json(res, 200, { available: available() }), true;
    // Экран центра переехал в ИИ-офис: старые закладки открывают его задачи, а прежних файлов экрана нет
    if (p === '/center' || p.startsWith('/center/')) {
      if (read && ['/center', '/center/', '/center/index.html'].includes(p)) res.writeHead(302, { Location: OFFICE_TASKS, ...NO_STORE }).end();
      else json(res, 404, { error: 'Рабочий центр теперь во вкладках ИИ-офиса.' });
      return true;
    }
    const isCenter = p.startsWith('/api/center/') || p.startsWith('/api/library/') || p.startsWith('/api/modules/') ||
      p.startsWith('/tools/') || p === '/static/tool-results.js';
    if (!isCenter) return false;
    if (!available()) {
      if (p.startsWith('/api/')) json(res, 404, { error: 'Рабочий центр не найден на этом компьютере.' });
      else res.writeHead(404).end('Not found');
      return true;
    }
    try {
      if (read && (p === '/static/tool-results.js' || p.startsWith('/tools/'))) {
        let rel;
        try { rel = decodeURIComponent(p.replace(/^\/(static|tools)\//, '')); } catch { rel = ''; }
        const base = p.startsWith('/tools/') ? join(content, 'assets') : STATIC_DIR;
        if (!serveFile(res, base, rel)) json(res, 404, { error: 'Файл не найден.' });
        return true;
      }
      if (p.startsWith('/api/library/')) {
        let parts;
        try { parts = p.slice('/api/library/'.length).split('/').map(decodeURIComponent); }
        catch { throw new RequestError(404, 'Файл не найден.'); }
        if (![1, 3].includes(parts.length) || parts.some((x) => !x)) throw new RequestError(404, 'Файл не найден.');
        await library(req, res, parts, url);
        return true;
      }
      if (p.startsWith('/api/modules/')) {
        const rest = p.slice('/api/modules/'.length);
        const slash = rest.indexOf('/');
        if (slash < 1) return json(res, 404, { error: 'Действие не найдено.' }), true;
        modules ??= createModules({ dataDir: data, json, readJson, ollama, fetch, env });
        await modules(req, res, rest.slice(0, slash), rest.slice(slash + 1));
        return true;
      }
      await api(req, res, p.slice('/api/center/'.length));
    } catch (e) {
      if (!(e instanceof RequestError)) {
        console.error('Рабочий центр:', e);
        json(res, 500, { error: 'Не удалось прочитать или сохранить локальные данные.' });
      } else json(res, e.status, { error: e.message });
    }
    return true;
  }
  /**
   * Задачи для ИИ-офиса: поручение команды — часть задачи. available() — есть ли задачи на этом
   * компьютере; find(id) — задача или null; create(fields) — новая задача; adopt(items) — добавить
   * готовые карточки, которых нет; backup(label) — копия базы в data/backups, путь к папке копии.
   */
  handle.tasks = {
    available,
    find: (id) => (available() && typeof id === 'string' && ID.test(id) ? openStore().find(id) : null),
    create: (fields) => openStore().save(fields),
    adopt: (items) => openStore().adopt(items),
    /** Итог команды — в результаты задачи (server/results.js). null — уже записан. */
    recordTeam: (taskId, entry, at) => openStore().recordTeam(taskId, entry, at),
    /** Проверить итог без записи: RequestError, если карточка его не примет. */
    checkTeam: (entry) => checkTeamResult(entry),
    /**
     * Материалы задачи для поручения: [{ id, title, text, documents }]. Только связанные с задачей
     * и только с отметкой «можно отправлять в Claude» — иначе RequestError, и поручение не начнётся.
     */
    attachments(taskId, ids) {
      if (!Array.isArray(ids) || ids.length > 12 || ids.some((id) => typeof id !== 'string' || !ID.test(id))) {
        throw new RequestError(400, 'Проверьте список материалов: не больше 12.');
      }
      if (!ids.length) return [];
      const task = handle.tasks.find(taskId);
      if (!task) throw new RequestError(400, 'Задача не найдена: материалы прикладываются к поручению из карточки задачи.');
      const linked = new Set((task.materials || []).map((r) => r.material_id).filter(Boolean));
      const allowed = new Set(openStore().cloudAllowed());
      const catalog = new Map(loadMaterials(content).map((m) => [m.id, m]));
      return [...new Set(ids)].map((id) => {
        const material = catalog.get(id);
        if (!material || !linked.has(id)) throw new RequestError(400, 'Можно приложить только материалы этой задачи.');
        if (!allowed.has(id)) {
          throw new RequestError(400, `Материал «${material.title}» не отмечен «можно отправлять в Claude», поэтому его текст остаётся на компьютере.`);
        }
        return materialText({ material, assets: join(content, 'assets'), db: openStore().db });
      });
    },
    backup(label) {
      // Время в имени папки — местное, как в именах копий «Учительской»
      const now = new Date();
      const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
      const dir = join(data, 'backups', `${label}-${stamp}`);
      mkdirSync(dir, { recursive: true });
      openStore().copyTo(join(dir, 'center.sqlite3'));
      return dir;
    },
  };
  /** Закрывает базы (тесты, остановка сервера). */
  handle.close = () => {
    store?.close();
    modules?.close();
    store = modules = undefined;
  };
  return handle;
}
