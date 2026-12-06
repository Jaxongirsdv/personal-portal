/**
 * Синхронизация прогресса между устройствами через приватный GitHub Gist.
 *
 * Почему именно так. Полноценный бэкенд означал бы сервер, базу и учётные
 * записи — ради переноса нескольких килобайт между двумя своими
 * устройствами это несоразмерно. File System Access API не подошёл:
 * в мобильных браузерах его нет, то есть на телефоне — там, где
 * синхронизация и нужна, — он не работает. Gist остаётся: хранилище уже
 * есть у любого, кто публикует портал на GitHub Pages, сервер поднимать
 * не надо, и открывается из любого браузера.
 *
 * Синхронизация двусторонняя: локальное состояние сливается с удалённым
 * (см. merge.js), результат сохраняется здесь и отправляется обратно.
 *
 * Заметки едут тем же обменом, но отдельным файлом и только там, где их
 * включили в настройках (см. notes.js). Старые версии портала пишут лишь
 * файл прогресса, а файл заметок не трогают и стереть его не могут.
 */

import { loadState, saveState, update, today } from './storage.js';
import { mergeState, masteredCount } from './merge.js';
import { applySyncedNotes, mergeNoteSets, notesSnapshot } from './notes.js';

const API = 'https://api.github.com';
const FILENAME = 'english-portal-progress.json';
const NOTES_FILENAME = 'portal-notes.json';
/** Версия файла заметок. Файл более новой версии этот портал не трогает. */
const NOTES_VERSION = 1;
const GIST_DESCRIPTION = 'English Portal — прогресс занятий';

export function isConfigured() {
  const s = loadState().settings;
  return !!(s.githubToken && s.githubToken.trim());
}

/** Отправлять ли заметки. Решается на каждом устройстве отдельно и по умолчанию выключено. */
export function notesSyncEnabled() {
  return loadState().settings.syncNotes === true;
}

export function saveToken(token) {
  update((s) => {
    s.settings.githubToken = (token || '').trim();
  });
}

export function forgetSync() {
  update((s) => {
    s.settings.githubToken = '';
    s.settings.gistId = '';
    s.settings.lastSyncAt = null;
  });
}

export function syncInfo() {
  const s = loadState().settings;
  return {
    gistId: s.gistId || '',
    lastSyncAt: s.lastSyncAt || null,
    token: s.githubToken ? `${s.githubToken.slice(0, 7)}…` : '',
  };
}

async function github(path, options = {}) {
  const token = loadState().settings.githubToken;
  if (!token) throw new Error('no-token');

  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

  if (!response.ok) {
    const error = new Error(`github-${response.status}`);
    error.status = response.status;
    // GitHub объясняет отказ точнее, чем можно угадать по коду ответа.
    // Заголовки со списком прав браузеру недоступны, а тело — доступно,
    // поэтому показываем его дословно вместо своего предположения.
    try {
      const body = await response.json();
      error.detail = body?.message;
    } catch {
      /* тело может быть не JSON */
    }
    throw error;
  }
  return response.json();
}

/**
 * Готовит состояние к отправке.
 * Ключи и настройки устройства наружу не уходят — на другом устройстве
 * они свои, а секретам вообще не место в облачном хранилище.
 */
function forUpload(state) {
  const copy = JSON.parse(JSON.stringify(state));
  delete copy.settings;
  return copy;
}

/** Крупные файлы GitHub отдаёт усечёнными, а содержимое — по ссылке. */
async function fileText(file) {
  return file.truncated ? fetch(file.raw_url).then((r) => r.text()) : file.content;
}

async function readRemote(gistId, withNotes) {
  const gist = await github(`/gists/${gistId}`);
  const progress = gist.files?.[FILENAME];
  const notes = withNotes ? gist.files?.[NOTES_FILENAME] : null;
  return {
    progress: progress ? JSON.parse(await fileText(progress)) : null,
    notesText: notes ? await fileText(notes) : null,
  };
}

/**
 * Файл заметок из gist. Файла ещё нет — заметок там ноль. null — файл
 * испорчен или записан более новой версией портала: такой не сливаем
 * и не перезаписываем, иначе заметки с другого устройства потерялись бы.
 */
function parseNotesFile(text) {
  if (text == null) return { notes: [], deleted: {} };
  try {
    const data = JSON.parse(text);
    if (data?.format !== 'portal-notes' || data.version > NOTES_VERSION || !Array.isArray(data.notes)) return null;
    return data;
  } catch {
    return null;
  }
}

/** Порядок по id: файл меняется только там, где менялись сами заметки. */
function notesFileText({ notes, deleted }) {
  const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return JSON.stringify({
    format: 'portal-notes',
    version: NOTES_VERSION,
    notes: [...notes].sort((a, b) => byId(a.id, b.id)),
    deleted: Object.fromEntries(Object.entries(deleted).sort(([a], [b]) => byId(a, b))),
  }, null, 2);
}

function gistFiles(state, notesText) {
  const files = { [FILENAME]: { content: JSON.stringify(forUpload(state), null, 2) } };
  if (notesText) files[NOTES_FILENAME] = { content: notesText };
  return files;
}

async function writeRemote(gistId, state, notesText) {
  const body = JSON.stringify({ files: gistFiles(state, notesText) });
  return github(`/gists/${gistId}`, { method: 'PATCH', body });
}

async function createRemote(state, notesText) {
  const body = JSON.stringify({
    description: GIST_DESCRIPTION,
    public: false,
    files: gistFiles(state, notesText),
  });
  return github('/gists', { method: 'POST', body });
}

/**
 * Двусторонняя синхронизация.
 * Возвращает сводку изменений, чтобы было видно, что именно приехало.
 * notes — что случилось с заметками: null, если они выключены,
 * { skipped: true }, если файл заметок в gist прочитать нельзя.
 */
export async function sync() {
  const local = loadState();
  let gistId = local.settings.gistId;
  const withNotes = notesSyncEnabled();

  const before = {
    lessons: Object.keys(local.lessons).length,
    cards: Object.keys(local.cards).length,
    mastered: masteredCount(local),
  };

  // Первый запуск — заводим хранилище
  if (!gistId) {
    const snapshot = withNotes ? notesSnapshot() : null;
    const created = await createRemote(local, snapshot && notesFileText(snapshot));
    update((s) => {
      s.settings.gistId = created.id;
      s.settings.lastSyncAt = new Date().toISOString();
    });
    const notes = snapshot && { added: 0, updated: 0, removed: 0, total: snapshot.notes.length };
    return { created: true, gistId: created.id, before, after: before, notes };
  }

  const remote = await readRemote(gistId, withNotes);
  const merged = mergeState(local, remote.progress, today());

  // Сохраняем слитое состояние локально, сохранив настройки устройства
  const state = loadState();
  Object.assign(state, merged);
  saveState();

  let notes = null;
  let notesText = null;
  if (withNotes) {
    const remoteNotes = parseNotesFile(remote.notesText);
    if (remoteNotes) {
      const result = mergeNoteSets(notesSnapshot(), remoteNotes);
      applySyncedNotes(result);
      const text = notesFileText(result);
      // Совпало с тем, что уже в gist, — не отправляем лишний раз
      if (text !== remote.notesText) notesText = text;
      notes = { added: result.added, updated: result.updated, removed: result.removed, total: result.notes.length };
    } else {
      notes = { skipped: true };
    }
  }

  await writeRemote(gistId, merged, notesText);
  update((s) => {
    s.settings.lastSyncAt = new Date().toISOString();
  });

  return {
    created: false,
    gistId,
    before,
    after: {
      lessons: Object.keys(merged.lessons).length,
      cards: Object.keys(merged.cards).length,
      mastered: masteredCount(merged),
    },
    notes,
  };
}

/** Подключение к уже существующему хранилищу — со второго устройства. */
export async function connectExisting(gistId) {
  update((s) => {
    s.settings.gistId = (gistId || '').trim();
  });
  return sync();
}

export function describeError(err) {
  if (err?.message === 'no-token') return 'Не задан токен GitHub. Добавь его в «Настройках».';

  // Ответа нет вовсе — запрос не дошёл. Опираться тут на navigator.onLine
  // бессмысленно: он показывает «онлайн» и при мёртвом соединении, лишь бы
  // была сеть. Отсутствие статуса — куда более надёжный признак.
  if (!err?.status) {
    return (
      'Запрос не дошёл до GitHub. Обычно это обрыв связи, блокировщик ' +
      'в браузере или VPN. Прогресс на месте — синхронизация повторится сама.'
    );
  }

  // Своими словами объясняем, что делать, а причину цитируем от GitHub:
  // по одному коду ответа её надёжно не определить
  const detail = err?.detail ? ` GitHub: «${err.detail}»` : '';

  switch (err?.status) {
    case 401:
      return `Токен не принят — возможно, он истёк или скопирован не полностью.${detail}`;
    case 403:
      return `GitHub отклонил запрос. Чаще всего у токена нет области «gist», но проверь текст ниже.${detail}`;
    case 404:
      return `Хранилище недоступно: либо неверный идентификатор gist, либо у токена нет области «gist» — приватные gist без неё не видны.${detail}`;
    case 422:
      return `GitHub не принял содержимое запроса.${detail}`;
    default:
      if (err?.status >= 500) return `Сервис GitHub временно недоступен. Попробуй позже.${detail}`;
      return `Не удалось синхронизировать.${detail || ` ${err?.message || ''}`}`;
  }
}
