/**
 * Заметки — личная база знаний, перенесённая из «Второго мозга».
 *
 * Хранятся в localStorage этого браузера отдельно от прогресса английского
 * и в бэкап прогресса не попадают. В Gist они уходят, только если на этом
 * устройстве включить «Синхронизировать и заметки» (см. sync.js): прогресс
 * занятий не секрет, а в заметках бывает что угодно, и отправлять их в облако
 * без явного решения нельзя. Без синхронизации заметки переносятся экспортом
 * и импортом.
 *
 * Формат заметки тот же, что во «Втором мозге», поэтому его экспорт
 * загружается сюда как есть, а наш экспорт открывается там.
 */

const KEY = 'portal-notes:v1';
/** Когда какие заметки удалены: без этого синхронизация вернула бы их с другого устройства. */
const DELETED_KEY = 'portal-notes-deleted:v1';
/** Сколько помнить удаление. Устройство, которое не выходило на связь дольше, может вернуть удалённое. */
const KEEP_DELETED = 365 * 86400000;

export const NOTE_TYPES = { note: 'Заметка', idea: 'Идея', task: 'Задача' };
export const TASK_STATUSES = { todo: 'К выполнению', doing: 'В процессе', done: 'Готово' };

/** Идентификатор попадает в адрес (#/notes:<id>) и в разметку — только безопасные символы. */
const ID_PATTERN = /^[\w-]{1,64}$/;

let notes = null;
let deleted = null;
let saveFailed = false;
const changeListeners = new Set();

/** Подписка на правки заметок — на ней держится автосинхронизация. */
export function onNotesChange(listener) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function newNoteId(now = Date.now()) {
  return `n_${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function time(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/** Теги приходят строкой из поля ввода («идея, проект») или массивом из файла. */
export function parseTags(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  return [...new Set(list.filter((tag) => typeof tag === 'string').map((tag) => tag.trim().replace(/^#/, '')).filter(Boolean))];
}

/**
 * Приводит запись к формату заметки. Неизвестный тип становится обычной
 * заметкой, чужие поля отбрасываются. null — только для того, что заметкой
 * быть не может вовсе.
 */
export function normalizeNote(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const created = time(raw.created) ?? time(raw.updated) ?? now;
  return {
    id: typeof raw.id === 'string' && ID_PATTERN.test(raw.id) ? raw.id : newNoteId(now),
    title: typeof raw.title === 'string' ? raw.title.trim() : '',
    type: Object.hasOwn(NOTE_TYPES, raw.type) ? raw.type : 'note',
    status: Object.hasOwn(TASK_STATUSES, raw.status) ? raw.status : 'todo',
    tags: parseTags(raw.tags),
    content: typeof raw.content === 'string' ? raw.content : '',
    created,
    updated: time(raw.updated) ?? created,
  };
}

export function noteTitle(note) {
  return note.title || 'Без названия';
}

function store() {
  if (notes) return notes;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]');
    notes = Array.isArray(parsed) ? parsed.map((raw) => normalizeNote(raw)).filter(Boolean) : [];
  } catch {
    notes = [];
  }
  return notes;
}

function persist({ quiet = false } = {}) {
  try {
    localStorage.setItem(KEY, JSON.stringify(notes));
    saveFailed = false;
  } catch {
    saveFailed = true;
    return false;
  }
  if (!quiet) {
    for (const listener of changeListeners) {
      try {
        listener();
      } catch {
        // Подписчик не должен ломать сохранение заметки
      }
    }
  }
  return true;
}

/**
 * Отметки об удалении: только годные id и не старше года. Объект без
 * прототипа: id вроде «constructor» иначе нашёл бы чужое свойство.
 */
function cleanTombstones(raw, now = Date.now()) {
  const out = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, at] of Object.entries(raw)) {
    if (ID_PATTERN.test(id) && typeof at === 'number' && Number.isFinite(at) && at > now - KEEP_DELETED) out[id] = at;
  }
  return out;
}

function tombstones() {
  if (deleted) return deleted;
  try {
    deleted = cleanTombstones(JSON.parse(localStorage.getItem(DELETED_KEY) || '{}'));
  } catch {
    deleted = cleanTombstones(null);
  }
  return deleted;
}

function persistDeleted() {
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
  } catch {
    // Не страшно: худшее — удалённая заметка вернётся с другого устройства
  }
}

/** Не удалось ли последнее сохранение — переполнено или запрещено хранилище браузера. */
export function hasNotesSaveError() {
  return saveFailed;
}

/** Забыть прочитанное и перечитать хранилище при следующем обращении. */
export function reloadNotes() {
  notes = null;
  deleted = null;
}

/** Все заметки, свежие первыми. */
export function allNotes() {
  return [...store()].sort((a, b) => b.updated - a.updated);
}

export function getNote(id) {
  return store().find((note) => note.id === id) || null;
}

export function findNoteByTitle(title) {
  const wanted = String(title ?? '').trim().toLowerCase();
  if (!wanted) return null;
  return allNotes().find((note) => note.title.toLowerCase() === wanted) || null;
}

export function createNote(fields = {}, now = Date.now()) {
  const note = normalizeNote({ title: 'Новая заметка', ...fields, id: newNoteId(now), created: now, updated: now }, now);
  store().unshift(note);
  persist();
  return note;
}

export function updateNote(id, patch, now = Date.now()) {
  const note = getNote(id);
  if (!note) return null;
  if ('title' in patch) note.title = String(patch.title ?? '').trim();
  if ('type' in patch && Object.hasOwn(NOTE_TYPES, patch.type)) note.type = patch.type;
  if ('status' in patch && Object.hasOwn(TASK_STATUSES, patch.status)) note.status = patch.status;
  if ('tags' in patch) note.tags = parseTags(patch.tags);
  if ('content' in patch) note.content = String(patch.content ?? '');
  note.updated = now;
  persist();
  return note;
}

export function deleteNote(id, now = Date.now()) {
  const list = store();
  const index = list.findIndex((note) => note.id === id);
  if (index < 0) return false;
  list.splice(index, 1);
  tombstones()[id] = now;
  persistDeleted();
  persist();
  return true;
}

/* ---------- Поиск, связи, сводка ---------- */

/**
 * Поиск по заголовку, тексту и тегам. Запрос с решёткой («#идея») ищет
 * только по тегам — так быстрее найти всё с одним тегом.
 */
export function filterNotes(list, { query = '', type = 'all' } = {}) {
  const q = String(query).trim().toLowerCase();
  return list.filter((note) => {
    if (type !== 'all' && note.type !== type) return false;
    if (!q) return true;
    if (q.startsWith('#')) return note.tags.some((tag) => tag.toLowerCase().includes(q.slice(1)));
    return `${note.title}\n${note.content}\n${note.tags.join(' ')}`.toLowerCase().includes(q);
  });
}

/** Названия, на которые ссылается текст: [[Название]]. */
export function parseLinks(text) {
  return [...String(text ?? '').matchAll(/\[\[([^[\]\n]+)\]\]/g)].map((match) => match[1].trim()).filter(Boolean);
}

/** Связи между заметками: пары [откуда, куда]. Ссылки на несуществующие заметки не считаются. */
export function linkGraph(list) {
  const byTitle = new Map();
  for (const note of [...list].sort((a, b) => b.updated - a.updated)) {
    const key = note.title.toLowerCase();
    if (key && !byTitle.has(key)) byTitle.set(key, note.id);
  }
  const edges = new Map();
  for (const note of list) {
    for (const title of parseLinks(note.content)) {
      const target = byTitle.get(title.toLowerCase());
      if (target && target !== note.id) edges.set(`${note.id}>${target}`, [note.id, target]);
    }
  }
  return [...edges.values()];
}

/** Заметки, которые ссылаются на эту. */
export function backlinks(list, note) {
  const title = note.title.toLowerCase();
  if (!title) return [];
  return list.filter((other) => other.id !== note.id
    && parseLinks(other.content).some((link) => link.toLowerCase() === title));
}

export function noteStats(list) {
  return {
    notes: list.length,
    tags: new Set(list.flatMap((note) => note.tags.map((tag) => tag.toLowerCase()))).size,
    links: linkGraph(list).length,
  };
}

/** Задачи, которые ещё не готовы: начатые первыми. */
export function openTasks(list) {
  const order = { doing: 0, todo: 1 };
  return list
    .filter((note) => note.type === 'task' && note.status !== 'done')
    .sort((a, b) => order[a.status] - order[b.status] || b.updated - a.updated);
}

/* ---------- Экспорт и импорт ---------- */

export function exportNotes() {
  return JSON.stringify(allNotes(), null, 2);
}

/**
 * Сливает загруженные заметки с имеющимися, а не заменяет их: импорт
 * старого файла не должен стирать то, что записано позже. Из двух версий
 * одной заметки остаётся более свежая.
 */
export function mergeNotes(existing, incoming, now = Date.now()) {
  const byId = new Map(existing.map((note) => [note.id, note]));
  const result = { added: 0, updated: 0, unchanged: 0, skipped: 0 };
  for (const raw of incoming) {
    const note = normalizeNote(raw, now);
    if (!note) {
      result.skipped += 1;
      continue;
    }
    const current = byId.get(note.id);
    if (!current) result.added += 1;
    else if (note.updated > current.updated) result.updated += 1;
    else {
      result.unchanged += 1;
      continue;
    }
    byId.set(note.id, note);
  }
  return { ...result, notes: [...byId.values()] };
}

/** Принимает экспорт «Второго мозга» и этого раздела — оба массив заметок. */
export function importNotes(json, now = Date.now()) {
  const parsed = JSON.parse(json);
  if (!Array.isArray(parsed)) throw new Error('invalid-notes');
  const { notes: merged, ...result } = mergeNotes(store(), parsed, now);
  // Удалённую заметку загрузили из файла снова — значит, она нужна. Свежая
  // отметка времени нужна, чтобы и при синхронизации она победила удаление
  const gone = tombstones();
  const revived = merged.filter((note) => gone[note.id]);
  for (const note of revived) {
    note.updated = Math.max(note.updated, now);
    delete gone[note.id];
  }
  if (revived.length) persistDeleted();
  notes = merged;
  persist();
  return result;
}

/* ---------- Синхронизация ---------- */

/** Заметки и отметки об удалении — то, чем устройство делится через Gist. */
export function notesSnapshot() {
  return { notes: store().map((note) => ({ ...note, tags: [...note.tags] })), deleted: { ...tombstones() } };
}

/**
 * Сливает заметки двух устройств. Из двух версий заметки остаётся более
 * свежая. Удаление побеждает версии, сохранённые до него, а правка после
 * удаления возвращает заметку. Счётчики — что изменилось у этого устройства.
 */
export function mergeNoteSets(local, remote, now = Date.now()) {
  const gone = cleanTombstones(local.deleted, now);
  for (const [id, at] of Object.entries(cleanTombstones(remote?.deleted, now))) {
    gone[id] = Math.max(gone[id] || 0, at);
  }

  const mine = new Map(local.notes.map((note) => [note.id, note]));
  const byId = new Map(mine);
  for (const raw of Array.isArray(remote?.notes) ? remote.notes : []) {
    // Без годного id заметку не берём: новый id при каждом обмене плодил бы копии
    if (typeof raw?.id !== 'string' || !ID_PATTERN.test(raw.id)) continue;
    const note = normalizeNote(raw, now);
    const current = byId.get(note.id);
    if (!current || note.updated > current.updated) byId.set(note.id, note);
  }

  const result = { notes: [], deleted: gone, added: 0, updated: 0, removed: 0 };
  for (const note of byId.values()) {
    const before = mine.get(note.id);
    if (gone[note.id] >= note.updated) {
      if (before) result.removed += 1;
      continue;
    }
    delete gone[note.id];
    if (!before) result.added += 1;
    else if (before !== note) result.updated += 1;
    result.notes.push(note);
  }
  return result;
}

/**
 * Записывает итог обмена. Молча: подписчики узнают только о правках
 * человека, иначе синхронизация будила бы сама себя.
 */
export function applySyncedNotes({ notes: list, deleted: gone }) {
  notes = list;
  deleted = gone;
  persistDeleted();
  return persist({ quiet: true });
}
