/**
 * Синхронизация заметок: слияние двух устройств и удаления.
 *
 * Самое дорогое здесь — потерять заметку или вернуть удалённую. Поэтому
 * проверяется, какая версия побеждает и как живут отметки об удалении.
 * Сам обмен с Gist — в sync.test.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const Notes = await import('../src/core/notes.js');

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 6);
/** Время «десять дней назад плюс n мс»: отметки старше года отбрасываются. */
const T = (n) => NOW - 10 * DAY + n;

function note(id, updated, fields = {}) {
  return { id, title: id, type: 'note', status: 'todo', tags: [], content: '', created: 1000, updated, ...fields };
}

function fresh() {
  store.clear();
  Notes.reloadNotes();
}

test('из двух версий заметки остаётся более свежая', () => {
  const local = { notes: [note('n_a', 200, { content: 'моя' }), note('n_b', 100)], deleted: {} };
  const remote = {
    notes: [note('n_a', 100, { content: 'старая' }), note('n_b', 300, { content: 'с телефона' }), note('n_c', 50)],
    deleted: {},
  };

  const result = Notes.mergeNoteSets(local, remote, NOW);
  const byId = Object.fromEntries(result.notes.map((n) => [n.id, n]));

  assert.equal(byId.n_a.content, 'моя', 'своя правка новее — остаётся');
  assert.equal(byId.n_b.content, 'с телефона', 'чужая правка новее — приезжает');
  assert.ok(byId.n_c, 'новая заметка с другого устройства появляется');
  assert.deepEqual([result.added, result.updated, result.removed], [1, 1, 0]);
});

test('удаление побеждает версию до него, а правка после удаления возвращает заметку', () => {
  const local = { notes: [note('n_a', T(100)), note('n_b', T(500))], deleted: {} };
  const remote = { notes: [], deleted: { n_a: T(300), n_b: T(300) } };

  const result = Notes.mergeNoteSets(local, remote, NOW);

  assert.deepEqual(result.notes.map((n) => n.id), ['n_b'], 'n_a удалили позже последней правки');
  assert.equal(result.removed, 1);
  assert.deepEqual({ ...result.deleted }, { n_a: T(300) }, 'отметка о n_b не нужна: заметку правили после удаления');
});

test('удалённое здесь не возвращается с другого устройства', () => {
  const local = { notes: [], deleted: { n_a: T(300) } };
  const remote = { notes: [note('n_a', T(100))], deleted: { n_a: T(200) } };

  const result = Notes.mergeNoteSets(local, remote, NOW);

  assert.deepEqual(result.notes, []);
  assert.deepEqual({ ...result.deleted }, { n_a: T(300) }, 'из двух отметок берётся поздняя');
  assert.deepEqual([result.added, result.updated, result.removed], [0, 0, 0]);
});

test('отметки об удалении помнятся год, мусор отбрасывается', () => {
  const remote = {
    notes: [],
    deleted: { n_old: NOW - 400 * DAY, n_new: NOW - DAY, 'плохой id!': NOW, n_str: '123', constructor: NOW - DAY },
  };

  const result = Notes.mergeNoteSets({ notes: [], deleted: {} }, remote, NOW);
  assert.deepEqual({ ...result.deleted }, { n_new: NOW - DAY, constructor: NOW - DAY });
});

test('заметки без годного id и не-заметки из файла не принимаются', () => {
  const remote = { notes: [note('n_ok', 1), { title: 'без id' }, note('плохой id!', 1), null, 'строка'], deleted: {} };

  const result = Notes.mergeNoteSets({ notes: [], deleted: {} }, remote, NOW);
  assert.deepEqual(result.notes.map((n) => n.id), ['n_ok'], 'новый id на каждом обмене плодил бы копии');

  // Испорченный файл — как пустой: свои заметки не теряются
  const mine = { notes: [note('n_mine', 1)], deleted: {} };
  assert.deepEqual(Notes.mergeNoteSets(mine, { notes: 'мусор', deleted: [] }, NOW).notes.map((n) => n.id), ['n_mine']);
  assert.deepEqual(Notes.mergeNoteSets(mine, null, NOW).notes.map((n) => n.id), ['n_mine']);
});

test('удаление оставляет отметку, и она переживает перезагрузку', () => {
  fresh();
  // Перечитанные отметки сверяются с настоящими часами — время берём от них
  const now = Date.now();
  const kept = Notes.createNote({ title: 'Оставить' }, now - 3000);
  const gone = Notes.createNote({ title: 'Удалить' }, now - 2000);

  Notes.deleteNote(gone.id, now - 1000);
  Notes.reloadNotes();

  const snapshot = Notes.notesSnapshot();
  assert.deepEqual(snapshot.notes.map((n) => n.id), [kept.id]);
  assert.deepEqual(snapshot.deleted, { [gone.id]: now - 1000 });
});

test('импорт возвращает удалённую заметку и при синхронизации', () => {
  fresh();
  const old = note('n_back', NOW - 10 * DAY, { title: 'Вернуть' });
  Notes.importNotes(JSON.stringify([old]), NOW - 3 * DAY);
  Notes.deleteNote('n_back', NOW - 2 * DAY);

  Notes.importNotes(JSON.stringify([old]), NOW - DAY);

  const snapshot = Notes.notesSnapshot();
  assert.equal(snapshot.notes[0].updated, NOW - DAY, 'свежее время побеждает удаление на другом устройстве');
  assert.deepEqual(snapshot.deleted, {});
  // Другое устройство ещё помнит удаление — а заметка всё равно остаётся
  const merged = Notes.mergeNoteSets(snapshot, { notes: [], deleted: { n_back: NOW - 2 * DAY } }, NOW);
  assert.deepEqual(merged.notes.map((n) => n.id), ['n_back']);
});

test('итог обмена записывается молча, а правки человека будят подписчика', () => {
  fresh();
  let calls = 0;
  const off = Notes.onNotesChange(() => { calls += 1; });

  const created = Notes.createNote({ title: 'Правка' });
  Notes.updateNote(created.id, { content: 'текст' });
  assert.equal(calls, 2);

  const recent = Date.now() - DAY;
  Notes.applySyncedNotes({ notes: [note('n_sync', 10)], deleted: { n_x: recent } });
  assert.equal(calls, 2, 'иначе синхронизация запускала бы сама себя');

  Notes.reloadNotes();
  assert.deepEqual(Notes.allNotes().map((n) => n.id), ['n_sync'], 'итог обмена сохранён');
  assert.deepEqual(Notes.notesSnapshot().deleted, { n_x: recent });
  off();
});
