/**
 * Заметки — личная база знаний, перенесённая из «Второго мозга».
 *
 * Хранятся в localStorage этого браузера отдельно от прогресса английского.
 * Поэтому они не попадают ни в бэкап прогресса, ни в синхронизацию через
 * Gist: прогресс занятий не секрет, а в заметках бывает что угодно, и
 * отправлять их в облако без явного решения нельзя. Между устройствами
 * заметки переносятся экспортом и импортом.
 *
 * Формат заметки тот же, что во «Втором мозге», поэтому его экспорт
 * загружается сюда как есть, а наш экспорт открывается там.
 */

const KEY = 'portal-notes:v1';

export const NOTE_TYPES = { note: 'Заметка', idea: 'Идея', task: 'Задача' };
export const TASK_STATUSES = { todo: 'К выполнению', doing: 'В процессе', done: 'Готово' };

/** Идентификатор попадает в адрес (#/notes:<id>) и в разметку — только безопасные символы. */
const ID_PATTERN = /^[\w-]{1,64}$/;

let notes = null;
let saveFailed = false;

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

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(notes));
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
  return !saveFailed;
}

/** Не удалось ли последнее сохранение — переполнено или запрещено хранилище браузера. */
export function hasNotesSaveError() {
  return saveFailed;
}

/** Забыть прочитанное и перечитать хранилище при следующем обращении. */
export function reloadNotes() {
  notes = null;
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

export function deleteNote(id) {
  const list = store();
  const index = list.findIndex((note) => note.id === id);
  if (index < 0) return false;
  list.splice(index, 1);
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
export function importNotes(json) {
  const parsed = JSON.parse(json);
  if (!Array.isArray(parsed)) throw new Error('invalid-notes');
  const { notes: merged, ...result } = mergeNotes(store(), parsed);
  notes = merged;
  persist();
  return result;
}
