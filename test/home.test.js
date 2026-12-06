/**
 * Общий экран «Сегодня»: от каждого раздела — главное на сегодня.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const { resetState, update, loadState } = await import('../src/core/storage.js');
const { createNote, updateNote, reloadNotes } = await import('../src/core/notes.js');
const { dailyPlan } = await import('../src/core/daily-plan.js');
const { b2DailyFocus } = await import('../src/core/b2-readiness.js');
const { renderHome, greeting } = await import('../src/views/home.js');

function fresh() {
  store.clear();
  resetState();
  reloadNotes();
}

test('до первого урока английский зовёт начать', () => {
  fresh();
  const html = renderHome();
  assert.ok(html.includes('Начни с первого шага'));
  assert.ok(html.includes('data-nav="dashboard"'));
});

test('главный шаг английского — первый шаг плана выбранной программы', () => {
  fresh();
  update((state) => { state.onboardingDone = true; });
  const base = dailyPlan(loadState())[0];
  assert.ok(renderHome().includes(`data-nav="${base.route}"`));

  update((state) => { state.settings.activeProgram = 'exam'; });
  const exam = b2DailyFocus(loadState());
  const html = renderHome();
  assert.ok(html.includes('ЭКЗАМЕН B2'));
  assert.ok(html.includes(`data-nav="${exam.route}"`));
  assert.ok(html.includes('data-nav="exam">Весь план'));
});

test('без заметок — подсказка, как перенести их из «Второго мозга»', () => {
  fresh();
  const html = renderHome();
  assert.ok(html.includes('Пока пусто'));
  assert.ok(html.includes('«Второго мозга»'));
  assert.ok(html.includes('data-quick-note'));
});

test('открытые задачи идут отдельно от недавних заметок и не повторяются', () => {
  fresh();
  const task = createNote({ title: 'Позвонить' });
  updateNote(task.id, { type: 'task', status: 'doing' });
  const note = createNote({ title: 'Мысль <script>' });

  const html = renderHome();
  const tasksAt = html.indexOf('Открытые задачи');
  const recentAt = html.indexOf('Недавние');
  assert.ok(tasksAt > 0 && recentAt > tasksAt);
  assert.equal(html.split(`data-nav="notes:${task.id}"`).length - 1, 1);
  assert.ok(html.slice(recentAt).includes(`data-nav="notes:${note.id}"`));
  assert.ok(html.includes('Мысль &lt;script&gt;'));
  assert.ok(html.includes('2 заметки'));
});

test('приветствие по времени суток', () => {
  assert.equal(greeting(3), 'Доброй ночи');
  assert.equal(greeting(9), 'Доброе утро');
  assert.equal(greeting(14), 'Добрый день');
  assert.equal(greeting(21), 'Добрый вечер');
});
