// Задачи «Рабочего центра»: карточки, связанные материалы, результаты тренажёров
// и резервные копии. Перенесено с Python (server.py прежнего центра) без изменения
// формата базы и резервных копий — старые копии восстанавливаются как есть.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { initLibrary, exportFiles, restoreFiles } from './library.js';

export const STATUSES = ['Открыта', 'В работе', 'Готово'];
const NOTES = ['question', 'simulation', 'phrase', 'decision', 'next_step'];
const COLUMNS = ['id', 'title', 'project_id', 'status', 'due_date', ...NOTES, 'updated_at'];
const FIELDS = COLUMNS.join(', ');
const INSERT = `INSERT INTO tasks (${FIELDS}) VALUES (${COLUMNS.map(() => '?').join(', ')})`;
const UPDATE = `UPDATE tasks SET ${COLUMNS.slice(1).map((c) => `${c} = ?`).join(', ')} WHERE id = ?`;
export const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;
export const BACKUP_FORMAT = 'work-center-backup';
export const BACKUP_VERSION = 3;
export const RESULT_TOOLS = new Set(['line-simulator', 'meeting-studio', 'counter-talk']);

export class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new RequestError(status, message); };

// Как в прежнем центре: UTC с микросекундами — 2026-12-07T10:00:00.123000Z
const timestamp = () => new Date().toISOString().replace(/Z$/, '000Z');

function validateId(value, label) {
  if (typeof value !== 'string' || !ID.test(value)) fail(400, `Некорректный идентификатор ${label}.`);
}

function textField(obj, key, max) {
  const value = obj[key] ?? '';
  if (typeof value !== 'string' || value.length > max) fail(400, 'Проверьте текст материала или результата.');
  return value.trim();
}

export function validateMaterials(value) {
  if (!Array.isArray(value)) fail(400, 'Ожидается список связанных материалов.');
  const checked = [];
  const seen = new Set();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail(400, 'Некорректная запись в списке материалов.');
    const ref = { version: textField(entry, 'version', 150) };
    if ('material_id' in entry) {
      validateId(entry.material_id, 'материала');
      ref.material_id = entry.material_id;
    } else {
      const title = textField(entry, 'title', 240);
      const url = textField(entry, 'url', 2048);
      if (!title) fail(400, 'Укажите название своего материала.');
      if (url) {
        let ok = false;
        try {
          const u = new URL(url);
          ok = u.protocol === 'https:' && Boolean(u.hostname) && !u.username && !u.password;
        } catch { ok = false; }
        if (!ok) fail(400, 'Для ссылки на свой материал используйте полный адрес HTTPS.');
      }
      Object.assign(ref, { title, url });
    }
    const identity = JSON.stringify(Object.entries(ref).sort(([a], [b]) => a.localeCompare(b)));
    if (!seen.has(identity)) { checked.push(ref); seen.add(identity); }
  }
  return checked;
}

const MOMENT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/i;

/** Дата из копии → UTC с микросекундами; без часового пояса не принимается. */
export function normalizedTimestamp(value) {
  const m = typeof value === 'string' && value.length <= 40 ? MOMENT.exec(value) : null;
  const t = m ? Date.parse(value.replace(' ', 'T')) : NaN;
  if (Number.isNaN(t)) fail(400, 'Некорректная дата в резервной копии.');
  const micro = (m[1] || '.').slice(1).padEnd(6, '0');
  return `${new Date(t).toISOString().slice(0, 19)}.${micro}Z`;
}

/** Итог команды ИИ-офиса в карточке задачи (см. server/results.js). */
export const TEAM_TOOL = 'team';
const NEXT_STATES = new Set(['proposed', 'accepted', 'dismissed']);

function stringList(value, max, each) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max || value.some((v) => typeof v !== 'string' || v.length > each)) {
    fail(400, 'Не удалось распознать итог команды.');
  }
  return value;
}

function validateTeamResult(entry) {
  validateId(entry.id, 'результата');
  validateId(entry.project, 'поручения');
  const text = textField(entry, 'text', 4000);
  const title = textField(entry, 'title', 240);
  if (!text || !title) fail(400, 'Не удалось распознать итог команды.');
  const mode = typeof entry.mode === 'string' && /^[a-z]{1,20}$/.test(entry.mode) ? entry.mode : 'standard';
  const sources = Number.isInteger(entry.sources) && entry.sources >= 0 ? Math.min(entry.sources, 9999) : 0;
  let next = null;
  if (entry.next !== undefined && entry.next !== null) {
    const n = entry.next;
    if (typeof n !== 'object' || Array.isArray(n) || !NEXT_STATES.has(n.state)) fail(400, 'Не удалось распознать следующий шаг.');
    const step = textField(n, 'text', 1000);
    if (!step) fail(400, 'Не удалось распознать следующий шаг.');
    next = { text: step, state: n.state };
    if (n.decidedAt !== undefined) next.decidedAt = normalizedTimestamp(n.decidedAt);
    if (n.replaced !== undefined) next.replaced = textField(n, 'replaced', 20000);
  }
  return {
    id: entry.id, tool: TEAM_TOOL, project: entry.project, title, text, mode,
    files: stringList(entry.files, 40, 300), materials: stringList(entry.materials, 12, 240), sources, next,
  };
}

/** Проверка итога команды без записи — сервер не делает копию базы ради итога, который не запишется. */
export function checkTeamResult(entry) {
  if (!entry || typeof entry !== 'object') fail(400, 'Не удалось распознать итог команды.');
  return validateTeamResult(entry);
}

function validateResult(entry) {
  if (!entry || typeof entry !== 'object') fail(400, 'Ожидается результат инструмента.');
  if (entry.tool === TEAM_TOOL) return validateTeamResult(entry);
  validateId(entry.id, 'результата');
  const summary = textField(entry, 'text', 6000);
  if (typeof entry.tool !== 'string' || !RESULT_TOOLS.has(entry.tool) || !summary) {
    fail(400, 'Не удалось распознать результат инструмента.');
  }
  return { id: entry.id, tool: entry.tool, text: summary };
}

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
}

export function validateTask(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) fail(400, 'Ожидается карточка задачи.');
  const task = Object.fromEntries(COLUMNS.map((c) => [c, source[c] ?? '']));
  validateId(task.id, 'задачи');
  for (const field of ['title', 'project_id', 'due_date', 'status', ...NOTES]) {
    if (typeof task[field] !== 'string') fail(400, `Поле ${field} должно содержать текст.`);
    task[field] = task[field].trim();
  }
  if (!task.title || task.title.length > 240) fail(400, 'Введите название задачи длиной от 1 до 240 символов.');
  if (task.project_id) validateId(task.project_id, 'проекта');
  if (!STATUSES.includes(task.status)) fail(400, 'Недопустимый статус задачи.');
  if (NOTES.some((f) => task[f].length > 20000)) fail(400, 'Каждое текстовое поле ограничено 20 000 символами.');
  if (task.due_date && !validDate(task.due_date)) fail(400, 'Проверьте дату. Ожидается формат ГГГГ-ММ-ДД.');
  return task;
}

/**
 * Настройки берутся из содержимого центра (center.json) и могут отсутствовать:
 * sample — задача-пример: она видна в списке, пока её не сохранят, и тогда становится обычной строкой базы;
 * linked — какие материалы связываются с карточкой по умолчанию: { проект: [материалы] }.
 */
export class CenterStore {
  constructor(file, { sample = null, linked = {} } = {}) {
    this.db = new DatabaseSync(file, { timeout: 8000 });
    this.sample = sample && typeof sample.id === 'string' && ID.test(sample.id) ? sample : null;
    this.linked = linked && typeof linked === 'object' ? linked : {};
    const db = this.db;
    db.exec('PRAGMA journal_mode=WAL');
    db.exec(`CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, project_id TEXT NOT NULL,
      status TEXT NOT NULL, due_date TEXT NOT NULL, question TEXT NOT NULL,
      simulation TEXT NOT NULL, phrase TEXT NOT NULL, decision TEXT NOT NULL,
      next_step TEXT NOT NULL, updated_at TEXT NOT NULL)`);
    const columns = new Set(db.prepare('PRAGMA table_info(tasks)').all().map((r) => r.name));
    if (!columns.has('materials')) db.exec('ALTER TABLE tasks ADD COLUMN materials TEXT');
    if (!columns.has('results')) db.exec("ALTER TABLE tasks ADD COLUMN results TEXT NOT NULL DEFAULT '[]'");
    db.exec('CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
    // Материалы, текст которых можно отправлять в Claude вместе с поручением команде.
    // Нет строки — нельзя: так по умолчанию для каждого материала
    db.exec('CREATE TABLE IF NOT EXISTS material_cloud (material TEXT PRIMARY KEY, allowed_at TEXT NOT NULL)');
    initLibrary(db);
    db.prepare("INSERT OR IGNORE INTO settings VALUES ('sample_created_at', ?)").run(timestamp());
  }

  close() { this.db.close(); }

  /** Транзакция с блокировкой записи: всё или ничего. */
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  defaultMaterials(task) {
    const ids = Object.hasOwn(this.linked, task.project_id) && Array.isArray(this.linked[task.project_id])
      ? this.linked[task.project_id] : task.project_id ? [task.project_id] : [];
    return ids.map((material_id) => ({ material_id, version: '' }));
  }

  decode(row) {
    const task = { ...row };
    task.materials = row.materials == null ? this.defaultMaterials(task) : JSON.parse(row.materials);
    task.results = JSON.parse(row.results);
    return task;
  }

  sampleTask() {
    if (!this.sample) return null;
    const createdAt = this.db.prepare("SELECT value FROM settings WHERE name = 'sample_created_at'").get().value;
    const base = Object.fromEntries(COLUMNS.map((c) => [c, '']));
    const task = { ...base, status: STATUSES[0], ...Object.fromEntries(COLUMNS.filter((c) => c in this.sample).map((c) => [c, this.sample[c]])) };
    return { ...task, updated_at: createdAt, materials: this.defaultMaterials(task), results: [] };
  }

  find(id) {
    const row = this.db.prepare(`SELECT ${FIELDS}, materials, results FROM tasks WHERE id = ?`).get(id);
    if (row) return this.decode(row);
    return this.sample && id === this.sample.id ? this.sampleTask() : null;
  }

  list() {
    const rows = this.db.prepare(`SELECT ${FIELDS}, materials, results FROM tasks`).all().map((r) => this.decode(r));
    if (this.sample && !rows.some((r) => r.id === this.sample.id)) rows.push(this.sampleTask());
    return rows.sort((a, b) => (b.updated_at.localeCompare(a.updated_at) || b.id.localeCompare(a.id)));
  }

  save(payload, taskId = null) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail(400, 'Ожидается карточка задачи.');
    return this.tx(() => {
      let task;
      if (taskId == null) {
        const id = payload.id ?? randomUUID().replace(/-/g, '');
        validateId(id, 'задачи');
        if (this.find(id)) fail(409, 'Такая задача уже существует.');
        task = validateTask({ status: STATUSES[0], ...payload, id });
        taskId = id;
      } else {
        const previous = this.find(taskId);
        if (!previous) fail(404, 'Задача не найдена.');
        if ('id' in payload && payload.id !== taskId) fail(400, 'Идентификатор карточки отличается от адреса.');
        if ('updated_at' in payload && payload.updated_at !== previous.updated_at) {
          fail(409, 'Карточка уже обновлена в другой вкладке. Откройте её заново.');
        }
        task = validateTask({ ...previous, ...payload });
      }
      task.updated_at = timestamp();
      const values = COLUMNS.map((c) => task[c]);
      if (!Number(this.db.prepare(UPDATE).run(...values.slice(1), taskId).changes)) this.db.prepare(INSERT).run(...values);
      if ('materials' in payload) {
        const refs = validateMaterials(payload.materials);
        this.db.prepare('UPDATE tasks SET materials = ? WHERE id = ?').run(JSON.stringify(refs), taskId);
      }
      return this.find(taskId);
    });
  }

  recordResult(taskId, payload) {
    // Итог команды записывает сам сервер, когда поручение готово, — не страница инструмента
    if (payload?.tool === TEAM_TOOL) fail(400, 'Не удалось распознать результат инструмента.');
    return this.tx(() => {
      const task = this.find(taskId);
      if (!task) fail(404, 'Сначала сохраните карточку задачи.');
      const result = validateResult(payload);
      const previous = task.results.find((r) => r.id === result.id);
      if (previous) {
        if (Object.entries(result).some(([k, v]) => previous[k] !== v)) fail(409, 'У этой попытки уже есть другой результат.');
        return previous;
      }
      result.at = timestamp();
      // Без строки в базе может существовать только встроенный пример
      this.db.prepare(INSERT.replace('INSERT INTO', 'INSERT OR IGNORE INTO')).run(...COLUMNS.map((c) => task[c]));
      this.db.prepare('UPDATE tasks SET results = ? WHERE id = ?').run(JSON.stringify([...task.results, result]), taskId);
      return result;
    });
  }

  /**
   * Итог команды — результат задачи. Один раз на поручение: повторная запись ничего не меняет.
   * at — когда поручение завершилось (для прежних поручений), иначе сейчас.
   * Дату карточки не меняет, как и результаты инструментов: открытая карточка сохраняется без конфликта.
   */
  recordTeam(taskId, payload, at = null) {
    return this.tx(() => {
      const task = this.find(taskId);
      if (!task) fail(404, 'Задача не найдена.');
      const result = validateTeamResult(payload);
      if (task.results.some((r) => r.id === result.id)) return null;
      result.at = at ? normalizedTimestamp(at) : timestamp();
      this.db.prepare(INSERT.replace('INSERT INTO', 'INSERT OR IGNORE INTO')).run(...COLUMNS.map((c) => task[c]));
      this.db.prepare('UPDATE tasks SET results = ? WHERE id = ?').run(JSON.stringify([...task.results, result]), taskId);
      return result;
    });
  }

  /**
   * Решение по шагу, который предложил директор: accept — записать его в «Следующий шаг»
   * карточки (прежний текст остаётся в итоге команды), иначе — отказаться. Возвращает карточку.
   */
  decideNext(taskId, resultId, accept) {
    validateId(resultId, 'результата');
    if (typeof accept !== 'boolean') fail(400, 'Укажите, принять ли следующий шаг.');
    return this.tx(() => {
      const task = this.find(taskId);
      if (!task) fail(404, 'Задача не найдена.');
      const results = task.results.map((r) => ({ ...r }));
      const entry = results.find((r) => r.id === resultId && r.tool === TEAM_TOOL);
      if (!entry?.next) fail(404, 'У этого итога нет предложенного шага.');
      if (entry.next.state !== 'proposed') fail(409, 'По этому шагу решение уже принято.');
      const decidedAt = timestamp();
      entry.next = { ...entry.next, state: accept ? 'accepted' : 'dismissed', decidedAt };
      this.db.prepare(INSERT.replace('INSERT INTO', 'INSERT OR IGNORE INTO')).run(...COLUMNS.map((c) => task[c]));
      if (accept) {
        const previous = task.next_step.trim();
        if (previous && previous !== entry.next.text) entry.next.replaced = previous;
        this.db.prepare('UPDATE tasks SET next_step = ?, updated_at = ? WHERE id = ?').run(entry.next.text, decidedAt, taskId);
      }
      this.db.prepare('UPDATE tasks SET results = ? WHERE id = ?').run(JSON.stringify(results), taskId);
      return this.find(taskId);
    });
  }

  backup() {
    this.db.exec('BEGIN');
    try {
      return { format: BACKUP_FORMAT, version: BACKUP_VERSION, tasks: this.list(), files: exportFiles(this.db) };
    } finally { this.db.exec('COMMIT'); }
  }

  /** Добавляет из копии то, чего нет; совпадающие карточки не трогает. */
  restore(payload, allowedMaterials) {
    if (!payload || payload.format !== BACKUP_FORMAT || !Number.isInteger(payload.version) ||
        ![1, 2, BACKUP_VERSION].includes(payload.version) || !Array.isArray(payload.tasks)) {
      fail(400, 'Выберите JSON-копию, созданную рабочим центром.');
    }
    return this.tx(() => {
      let added = 0;
      let skipped = 0;
      for (const item of payload.tasks) {
        if (!item || typeof item !== 'object' || COLUMNS.some((c) => !(c in item))) fail(400, 'В копии обнаружена неполная карточка.');
        const task = validateTask(item);
        task.updated_at = normalizedTimestamp(task.updated_at);
        if (payload.version >= 2 && (!('materials' in item) || !('results' in item))) {
          fail(400, 'В копии отсутствуют материалы или результаты задачи.');
        }
        const refs = validateMaterials(item.materials ?? this.defaultMaterials(task));
        const raw = item.results ?? [];
        if (!Array.isArray(raw)) fail(400, 'Некорректный журнал в резервной копии.');
        const seen = new Set();
        const results = raw.map((entry) => {
          const record = validateResult(entry);
          if (seen.has(record.id)) fail(400, 'В журнале повторяется идентификатор попытки.');
          seen.add(record.id);
          return { ...record, at: normalizedTimestamp(entry.at) };
        });
        const r = this.db.prepare(INSERT.replace('INSERT INTO', 'INSERT OR IGNORE INTO')).run(...COLUMNS.map((c) => task[c]));
        if (Number(r.changes)) {
          this.db.prepare('UPDATE tasks SET materials=?, results=? WHERE id=?').run(JSON.stringify(refs), JSON.stringify(results), task.id);
          added++;
        } else skipped++;
      }
      const summary = { added, skipped };
      if (payload.version === 3 && !(Array.isArray(payload.files) && payload.files.length === 0)) {
        try { summary.files_added = restoreFiles(this.db, payload.files, allowedMaterials); }
        catch (e) { fail(400, e.message); }
      }
      return summary;
    });
  }

  /**
   * Добавляет готовые карточки, которых ещё нет, сохраняя их дату (прежние поручения команды
   * становятся задачами). Существующие не трогает, поэтому повторный вызов ничего не дублирует.
   */
  adopt(items) {
    return this.tx(() => {
      let added = 0;
      for (const item of items) {
        const task = validateTask(item);
        task.updated_at = normalizedTimestamp(item.updated_at);
        const r = this.db.prepare(INSERT.replace('INSERT INTO', 'INSERT OR IGNORE INTO')).run(...COLUMNS.map((c) => task[c]));
        if (!Number(r.changes)) continue;
        this.db.prepare("UPDATE tasks SET materials = '[]' WHERE id = ?").run(task.id);
        added++;
      }
      return added;
    });
  }

  /** Материалы с отметкой «можно отправлять в Claude». */
  cloudAllowed() {
    return this.db.prepare('SELECT material FROM material_cloud ORDER BY material').all().map((r) => r.material);
  }

  /** Ставит или снимает отметку «можно отправлять в Claude». */
  setCloud(material, allowed) {
    validateId(material, 'материала');
    if (typeof allowed !== 'boolean') fail(400, 'Укажите, можно ли отправлять материал в Claude.');
    if (allowed) this.db.prepare('INSERT OR IGNORE INTO material_cloud VALUES (?, ?)').run(material, timestamp());
    else this.db.prepare('DELETE FROM material_cloud WHERE material = ?').run(material);
    return this.cloudAllowed();
  }

  /** Копия базы целиком (VACUUM INTO) — перед переносом данных. */
  copyTo(file) { this.db.prepare('VACUUM INTO ?').run(file); }

  setting(name) { return this.db.prepare('SELECT value FROM settings WHERE name = ?').get(name)?.value ?? null; }
}
