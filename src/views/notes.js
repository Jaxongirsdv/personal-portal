/**
 * Раздел «Заметки» — «Второй мозг» внутри портала.
 *
 * На компьютере слева список, справа открытая заметка. На телефоне это два
 * экрана: #/notes — список, #/notes:<id> — заметка. Граф связей живёт
 * по адресу #/notes:graph.
 *
 * Заметка открывается для чтения, а правится по кнопке «Изменить».
 * Отдельной кнопки «Сохранить» нет: каждое изменение сохраняется сразу,
 * поэтому закрытая вкладка ничего не теряет.
 */
import {
  NOTE_TYPES,
  TASK_STATUSES,
  allNotes,
  backlinks,
  exportNotes,
  filterNotes,
  findNoteByTitle,
  getNote,
  hasNotesSaveError,
  importNotes,
  linkGraph,
  noteStats,
  noteTitle,
} from '../core/notes.js';
import { renderMarkdown } from '../core/markdown.js';
import { today } from '../core/storage.js';
import { esc, plural } from '../core/ui.js';

export const GRAPH = 'graph';

let query = '';
let typeFilter = 'all';
let editingId = null;
/** Только что созданная заметка: курсор сразу в заголовке. */
let freshId = null;

export function setNotesQuery(value) {
  query = String(value ?? '');
}

export function setNotesFilter(value) {
  typeFilter = value === 'all' || Object.hasOwn(NOTE_TYPES, value) ? value : 'all';
}

export function startEditing(id, { fresh = false } = {}) {
  editingId = id;
  freshId = fresh ? id : null;
}

export function stopEditing() {
  editingId = null;
  freshId = null;
}

export function editingNoteId() {
  return editingId;
}

export function saveStatusText() {
  return hasNotesSaveError() ? '⚠ Не сохранилось: хранилище браузера недоступно' : 'Сохраняется автоматически';
}

/** «сегодня», «вчера», «3 дня назад» или дата. */
export function formatUpdated(timestamp, now = new Date()) {
  const day = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const then = new Date(timestamp);
  const days = Math.round((day(now) - day(then)) / 86400000);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'вчера';
  if (days < 7) return `${plural(days, 'день', 'дня', 'дней')} назад`;
  return then.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: then.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

function typeBadge(note) {
  return `<span class="note-type note-type--${note.type}">${NOTE_TYPES[note.type]}</span>`;
}

function statusBadge(note) {
  return note.type === 'task' ? `<span class="note-status note-status--${note.status}">${TASK_STATUSES[note.status]}</span>` : '';
}

function tagList(note) {
  return note.tags.map((tag) => `<span class="note-tag">#${esc(tag)}</span>`).join('');
}

export function statsLine(list = allNotes()) {
  const stats = noteStats(list);
  return `${plural(stats.notes, 'заметка', 'заметки', 'заметок')} · ${plural(stats.tags, 'тег', 'тега', 'тегов')} · ${plural(stats.links, 'связь', 'связи', 'связей')}`;
}

/** Список слева. Отдельной функцией — поиск обновляет только его, не трогая поле ввода. */
export function renderNoteList(activeId = null) {
  const list = filterNotes(allNotes(), { query, type: typeFilter });
  if (!list.length) {
    return `<li class="notes-list__empty">${query || typeFilter !== 'all' ? 'Ничего не найдено.' : 'Пока ни одной заметки.'}</li>`;
  }
  return list.map((note) => `<li>
      <button class="notes-list__item${note.id === activeId ? ' active' : ''}" data-nav="notes:${note.id}"${note.id === activeId ? ' aria-current="true"' : ''}>
        <span class="notes-list__title">${esc(noteTitle(note))}</span>
        <span class="notes-list__meta">${typeBadge(note)}${statusBadge(note)}${tagList(note)}<span class="notes-list__date">${formatUpdated(note.updated)}</span></span>
      </button>
    </li>`).join('');
}

function backButton() {
  return '<button class="back-link notes-back" data-nav="notes">← Все заметки</button>';
}

function renderView(note, list) {
  const linkExists = (title) => !!findNoteByTitle(title);
  const body = renderMarkdown(note.content, { linkExists });
  const incoming = backlinks(list, note);
  return `<article class="note-view card" data-note-id="${note.id}">
      ${backButton()}
      <div class="note-view__meta">${typeBadge(note)}${tagList(note)}<span class="faint">изменено ${formatUpdated(note.updated)}</span></div>
      <h2 class="note-view__title">${esc(noteTitle(note))}</h2>
      ${note.type === 'task' ? `<div class="note-status-switch" role="group" aria-label="Статус задачи">
        ${Object.entries(TASK_STATUSES).map(([id, label]) => `<button class="${note.status === id ? 'active' : ''}" data-note-status="${id}" aria-pressed="${note.status === id}">${label}</button>`).join('')}
      </div>` : ''}
      <div class="note-body">${body || '<p class="faint">Пустая заметка. Нажми «Изменить», чтобы написать текст.</p>'}</div>
      ${incoming.length ? `<div class="note-backlinks">
        <h3>Ссылаются на эту заметку</h3>
        <div>${incoming.map((other) => `<button class="note-link" data-nav="notes:${other.id}">${esc(noteTitle(other))}</button>`).join('')}</div>
      </div>` : ''}
      <div class="note-view__actions">
        <button class="btn btn-primary" data-note-edit>Изменить</button>
        <button class="btn btn-ghost note-delete" data-note-delete>Удалить</button>
      </div>
    </article>`;
}

function renderEditor(note) {
  // Курсор в заголовок — только при первом показе новой заметки
  const autofocus = note.id === freshId ? ' data-autofocus' : '';
  freshId = null;
  return `<div class="note-editor card" data-note-id="${note.id}">
      ${backButton()}
      <div class="note-editor__top">
        <span class="faint" data-note-saved>${saveStatusText()}</span>
        <button class="btn btn-primary" data-note-done>Готово</button>
      </div>
      <label class="note-field"><span>Заголовок</span>
        <input class="text-input" data-note-field="title" value="${esc(note.title)}" placeholder="Название заметки" autocomplete="off"${autofocus} />
      </label>
      <div class="note-editor__row">
        <label class="note-field"><span>Тип</span>
          <select class="text-input" data-note-field="type">
            ${Object.entries(NOTE_TYPES).map(([id, label]) => `<option value="${id}"${note.type === id ? ' selected' : ''}>${label}</option>`).join('')}
          </select>
        </label>
        ${note.type === 'task' ? `<label class="note-field"><span>Статус</span>
          <select class="text-input" data-note-field="status">
            ${Object.entries(TASK_STATUSES).map(([id, label]) => `<option value="${id}"${note.status === id ? ' selected' : ''}>${label}</option>`).join('')}
          </select>
        </label>` : ''}
      </div>
      <label class="note-field"><span>Теги через запятую</span>
        <input class="text-input" data-note-field="tags" value="${esc(note.tags.join(', '))}" placeholder="идея, проект, важное" autocomplete="off" />
      </label>
      <label class="note-field"><span>Текст — Markdown; ссылка на другую заметку: [[Название]]</span>
        <textarea class="text-input note-editor__content" data-note-field="content" rows="14" placeholder="# Подзаголовок&#10;&#10;Текст… связь с [[Другой заметкой]]">${esc(note.content)}</textarea>
      </label>
      <div class="note-editor__danger"><button class="btn btn-ghost note-delete" data-note-delete>Удалить заметку</button></div>
    </div>`;
}

function renderGraph(list) {
  return `<section class="notes-graph card">
      ${backButton()}
      <h2>Граф связей</h2>
      <p class="faint">Точка — заметка, линия — ссылка [[…]] из одной заметки в другую. Нажми на точку, чтобы открыть заметку.</p>
      ${list.length ? `<canvas class="notes-graph__canvas" data-notes-graph role="img" aria-label="Граф связей: ${plural(list.length, 'заметка', 'заметки', 'заметок')}, ${plural(linkGraph(list).length, 'связь', 'связи', 'связей')}"></canvas>
      <div class="notes-graph__legend">${Object.entries(NOTE_TYPES).map(([id, label]) => `<span><i class="note-dot note-dot--${id}"></i>${label}</span>`).join('')}</div>` : '<p>Заметок пока нет — связывать нечего.</p>'}
    </section>`;
}

function renderEmpty() {
  return `<section class="notes-empty card">
      <h2>Здесь будут твои заметки</h2>
      <p>Мысли, идеи и задачи в одном месте. Заметки связываются между собой: напиши в тексте [[Название другой заметки]] — получится ссылка.</p>
      <h3>Перенести записи из «Второго мозга»</h3>
      <ol>
        <li>Открой «Второй мозг» и нажми «Экспорт» — скачается файл <code>second-brain.json</code>.</li>
        <li>Здесь нажми «Импорт» и выбери этот файл.</li>
      </ol>
      <p class="faint">Заметки хранятся в этом браузере. На другое устройство их переносит синхронизация заметок в «Настройках» или «Экспорт» здесь и «Импорт» там.</p>
      <div class="row mt-4">
        <button class="btn btn-primary" data-note-new>Создать заметку</button>
        <button class="btn" data-notes-import>Импорт</button>
      </div>
    </section>`;
}

function renderMissing() {
  return `<section class="notes-empty card">
      ${backButton()}
      <h2>Заметка не найдена</h2>
      <p>Возможно, её удалили. Открой другую заметку из списка.</p>
    </section>`;
}

export function renderNotes(param = null) {
  const list = allNotes();
  const graph = param === GRAPH;
  const note = graph ? null : param ? getNote(param) : list[0] || null;

  let pane;
  if (graph) pane = renderGraph(list);
  else if (!list.length) pane = renderEmpty();
  else if (!note) pane = renderMissing();
  else pane = note.id === editingId ? renderEditor(note) : renderView(note, list);

  return `
    <header class="notes-head">
      <div>
        <h1>Заметки</h1>
        <p class="subtitle" data-notes-stats>${statsLine(list)}</p>
      </div>
      <button class="btn btn-primary" data-note-new>+ Новая заметка</button>
    </header>
    ${hasNotesSaveError() ? '<div class="storage-warning" role="alert"><span>⚠ Заметки не сохраняются: хранилище браузера переполнено или запрещено. Сделай экспорт, чтобы не потерять текст.</span></div>' : ''}
    <div class="notes${param ? ' notes--open' : ''}">
      <aside class="notes-side" aria-label="Список заметок">
        <input class="text-input notes-search" type="search" data-notes-search value="${esc(query)}" placeholder="Поиск по тексту и #тегам" aria-label="Поиск по заметкам" autocomplete="off" />
        <div class="notes-filters" role="group" aria-label="Тип заметок">
          ${[['all', 'Все'], ...Object.entries(NOTE_TYPES)].map(([id, label]) => `<button class="${typeFilter === id ? 'active' : ''}" data-notes-filter="${id}" aria-pressed="${typeFilter === id}">${label}</button>`).join('')}
        </div>
        <ul class="notes-list" data-notes-list>${renderNoteList(note?.id)}</ul>
        <div class="notes-tools">
          <button class="btn btn-ghost${graph ? ' active' : ''}" data-nav="notes:${GRAPH}">Граф связей</button>
          <button class="btn btn-ghost" data-notes-export>Экспорт</button>
          <button class="btn btn-ghost" data-notes-import>Импорт</button>
          <input type="file" accept="application/json,.json" data-notes-import-file hidden />
        </div>
      </aside>
      <div class="notes-pane">${pane}</div>
    </div>`;
}

/* ---------- Экспорт и импорт ---------- */

/** Файл в формате «Второго мозга»: массив заметок. Открывается и там, и здесь. */
export function downloadNotes() {
  const blob = new Blob([exportNotes()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `notes-${today()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function importNotesFile(file) {
  try {
    const { added, updated, unchanged, skipped } = importNotes(await file.text());
    alert(`Импорт завершён. Новых: ${added}, обновлено: ${updated}, без изменений: ${unchanged}${skipped ? `, пропущено: ${skipped}` : ''}.`);
    return true;
  } catch {
    alert('Не удалось прочитать файл. Нужен JSON-экспорт «Второго мозга» или этого раздела.');
    return false;
  }
}

/* ---------- Граф ---------- */

let graphNodes = [];

function cssVar(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Рисует граф после того, как холст попал на страницу: ему нужен настоящий размер. */
export function drawNotesGraph(canvas) {
  const list = allNotes();
  // Размер раскладки, а не getBoundingClientRect: тот учитывает анимацию
  // появления карточки и вернул бы холст чуть меньше настоящего
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  // Точки по кругу, как во «Втором мозге»: так видно каждую заметку,
  // а связи читаются хордами
  const radius = Math.min(width, height) * 0.36;
  graphNodes = list.map((note, index) => {
    const angle = (index / Math.max(list.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return {
      note,
      x: width / 2 + (list.length > 1 ? Math.cos(angle) * radius : 0),
      y: height / 2 + (list.length > 1 ? Math.sin(angle) * radius : 0),
    };
  });
  const byId = new Map(graphNodes.map((node) => [node.note.id, node]));

  ctx.strokeStyle = cssVar('--border', '#d8cfc0');
  ctx.lineWidth = 1.5;
  for (const [from, to] of linkGraph(list)) {
    const a = byId.get(from);
    const b = byId.get(to);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  const colors = { note: cssVar('--accent', '#e56f51'), idea: cssVar('--green', '#2f8f83'), task: cssVar('--amber', '#c98228') };
  const text = cssVar('--text', '#202b29');
  ctx.font = `${list.length > 30 ? 10 : 11}px ${cssVar('--font', 'sans-serif')}`;
  ctx.textAlign = 'center';
  for (const { note, x, y } of graphNodes) {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = colors[note.type];
    ctx.fill();
    ctx.fillStyle = text;
    const title = noteTitle(note);
    ctx.fillText(title.length > 18 ? `${title.slice(0, 17)}…` : title, x, y + 20);
  }
}

/** Заметка под точкой нажатия на графе — или null. */
export function noteAtGraphPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scale = canvas.clientWidth / rect.width || 1;
  const x = (clientX - rect.left) * scale;
  const y = (clientY - rect.top) * scale;
  const hit = graphNodes.find((node) => Math.hypot(node.x - x, node.y - y) <= 14);
  return hit ? hit.note : null;
}
