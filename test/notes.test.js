/**
 * Заметки: хранение, поиск, связи и перенос из «Второго мозга».
 *
 * Самое дорогое здесь — импорт. Он принимает чужой файл, поэтому не должен
 * ни стирать уже записанное, ни пропускать в заметки мусор.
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

function fresh(saved = null) {
  store.clear();
  if (saved) store.set('portal-notes:v1', JSON.stringify(saved));
  Notes.reloadNotes();
}

/** Заметка в формате экспорта «Второго мозга». */
const SECOND_BRAIN = [
  { id: 'n_lx1abcde', title: 'Добро пожаловать', type: 'note', status: 'todo', tags: ['старт'], content: 'Связь с [[Идеи]].', created: 1_700_000_000_000, updated: 1_700_000_000_000 },
  { id: 'n_lx2abcde', title: 'Идеи', type: 'idea', status: 'todo', tags: ['идея', 'проект'], content: '- первая\n- вторая', created: 1_700_000_100_000, updated: 1_700_000_200_000 },
  { id: 'n_lx3abcde', title: 'Купить билеты', type: 'task', status: 'doing', tags: [], content: '', created: 1_700_000_300_000, updated: 1_700_000_300_000 },
];

test('заметка создаётся, правится и удаляется — и переживает перезагрузку', () => {
  fresh();
  const note = Notes.createNote({ title: '  План  ' }, 1000);
  assert.equal(note.title, 'План');
  assert.match(note.id, /^n_[a-z0-9]+$/);

  Notes.updateNote(note.id, { content: 'Текст', tags: 'работа, #важное, работа', type: 'task', status: 'doing' }, 2000);
  Notes.reloadNotes();
  const saved = Notes.getNote(note.id);
  assert.equal(saved.content, 'Текст');
  assert.deepEqual(saved.tags, ['работа', 'важное']);
  assert.equal(saved.type, 'task');
  assert.equal(saved.status, 'doing');
  assert.equal(saved.updated, 2000);

  assert.equal(Notes.deleteNote(note.id), true);
  Notes.reloadNotes();
  assert.equal(Notes.getNote(note.id), null);
  assert.equal(Notes.deleteNote(note.id), false);
});

test('недопустимый тип или статус не портит заметку', () => {
  fresh();
  const note = Notes.createNote({ title: 'X' });
  Notes.updateNote(note.id, { type: 'constructor', status: '__proto__' });
  assert.equal(Notes.getNote(note.id).type, 'note');
  assert.equal(Notes.getNote(note.id).status, 'todo');
});

test('свежие заметки идут первыми', () => {
  fresh(SECOND_BRAIN);
  assert.deepEqual(Notes.allNotes().map((note) => note.title), ['Купить билеты', 'Идеи', 'Добро пожаловать']);
});

test('поиск идёт по тексту и тегам, а запрос с решёткой — только по тегам', () => {
  fresh(SECOND_BRAIN);
  const list = Notes.allNotes();
  const titles = (options) => Notes.filterNotes(list, options).map((note) => note.title);

  assert.deepEqual(titles({ query: 'ВТОРАЯ' }), ['Идеи']);
  assert.deepEqual(titles({ query: 'проект' }), ['Идеи']);
  assert.deepEqual(titles({ query: '#стар' }), ['Добро пожаловать']);
  assert.deepEqual(titles({ query: '#Идеи' }), []);
  assert.deepEqual(titles({ type: 'task' }), ['Купить билеты']);
  assert.deepEqual(titles({ query: 'идеи', type: 'note' }), ['Добро пожаловать']);
});

test('связи [[…]] находят заметку без учёта регистра, обратные ссылки видны', () => {
  fresh(SECOND_BRAIN);
  const list = Notes.allNotes();
  const ideas = Notes.findNoteByTitle('идеи');

  assert.equal(ideas.id, 'n_lx2abcde');
  assert.deepEqual(Notes.parseLinks('[[ Один ]] и [[Два]], [[]] и [[не\nссылка]]'), ['Один', 'Два']);
  assert.deepEqual(Notes.linkGraph(list), [['n_lx1abcde', 'n_lx2abcde']]);
  assert.deepEqual(Notes.backlinks(list, ideas).map((note) => note.id), ['n_lx1abcde']);
  assert.deepEqual(Notes.noteStats(list), { notes: 3, tags: 3, links: 1 });
});

test('ссылка на саму себя и на несуществующую заметку связью не считается', () => {
  const list = [
    Notes.normalizeNote({ id: 'a', title: 'A', content: '[[A]] [[Нет такой]]' }),
  ];
  assert.deepEqual(Notes.linkGraph(list), []);
});

test('открытые задачи: начатые первыми, готовые не показываются', () => {
  const list = [
    Notes.normalizeNote({ id: 'a', title: 'A', type: 'task', status: 'todo', updated: 3 }),
    Notes.normalizeNote({ id: 'b', title: 'B', type: 'task', status: 'done', updated: 4 }),
    Notes.normalizeNote({ id: 'c', title: 'C', type: 'task', status: 'doing', updated: 1 }),
    Notes.normalizeNote({ id: 'd', title: 'D', type: 'idea', updated: 5 }),
  ];
  assert.deepEqual(Notes.openTasks(list).map((note) => note.id), ['c', 'a']);
});

test('экспорт «Второго мозга» загружается как есть', () => {
  fresh();
  const result = Notes.importNotes(JSON.stringify(SECOND_BRAIN));

  assert.deepEqual(result, { added: 3, updated: 0, unchanged: 0, skipped: 0 });
  assert.equal(Notes.getNote('n_lx2abcde').type, 'idea');
  assert.deepEqual(Notes.getNote('n_lx2abcde').tags, ['идея', 'проект']);
  // Наш экспорт — тот же массив: его можно загрузить обратно в «Второй мозг»
  assert.deepEqual(JSON.parse(Notes.exportNotes()).map((note) => note.id).sort(), SECOND_BRAIN.map((note) => note.id).sort());
});

test('импорт сливает, а не заменяет: свежая версия побеждает, своё не стирается', () => {
  fresh(SECOND_BRAIN);
  const mine = Notes.createNote({ title: 'Только здесь' });
  Notes.updateNote('n_lx1abcde', { content: 'Правка здесь' }, 1_800_000_000_000);

  const older = { ...SECOND_BRAIN[0], content: 'Старая версия' };
  const newer = { ...SECOND_BRAIN[1], content: 'Новая версия', updated: 1_900_000_000_000 };
  const result = Notes.importNotes(JSON.stringify([older, newer, SECOND_BRAIN[2], 'мусор', null]));

  assert.deepEqual(result, { added: 0, updated: 1, unchanged: 2, skipped: 2 });
  assert.equal(Notes.getNote('n_lx1abcde').content, 'Правка здесь');
  assert.equal(Notes.getNote('n_lx2abcde').content, 'Новая версия');
  assert.ok(Notes.getNote(mine.id));
});

test('импорт отбрасывает чужие поля и небезопасные идентификаторы', () => {
  fresh();
  Notes.importNotes(JSON.stringify([
    { id: '"><img src=x onerror=alert(1)>', title: 7, type: 'evil', status: 'x', tags: ['ok', 5, ' '], content: 42, extra: 'лишнее', created: 'не дата' },
  ]));
  const [note] = Notes.allNotes();

  assert.match(note.id, /^n_[a-z0-9]+$/);
  assert.equal(note.title, '');
  assert.equal(Notes.noteTitle(note), 'Без названия');
  assert.equal(note.type, 'note');
  assert.equal(note.status, 'todo');
  assert.deepEqual(note.tags, ['ok']);
  assert.equal(note.content, '');
  assert.ok(!('extra' in note));
  assert.ok(Number.isFinite(note.created));
});

test('файл не того формата не трогает заметки', () => {
  fresh(SECOND_BRAIN);
  assert.throws(() => Notes.importNotes('{"notes": []}'));
  assert.throws(() => Notes.importNotes('не json'));
  assert.equal(Notes.allNotes().length, 3);
});

test('если хранилище браузера не принимает запись, об этом известно', () => {
  fresh();
  const setItem = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  try {
    Notes.createNote({ title: 'Не влезла' });
    assert.equal(Notes.hasNotesSaveError(), true);
  } finally {
    globalThis.localStorage.setItem = setItem;
  }
  Notes.createNote({ title: 'Влезла' });
  assert.equal(Notes.hasNotesSaveError(), false);
});

test('испорченное хранилище не ломает раздел', () => {
  fresh();
  store.set('portal-notes:v1', '{битый json');
  Notes.reloadNotes();
  assert.deepEqual(Notes.allNotes(), []);
});
