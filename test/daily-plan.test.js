import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const { resetState, update, loadState } = await import('../src/core/storage.js');
const { allLessons } = await import('../src/data/curriculum.js');
const { dailyPlan } = await import('../src/core/daily-plan.js');

test('план начинает с повторения, когда карточки уже ждут', () => {
  resetState();
  update((state) => {
    state.cards = { hello: { due: '2000-01-01', reps: 1, interval: 1, ease: 2.5, lapses: 0 } };
  });
  const plan = dailyPlan(loadState());
  assert.equal(plan[0].kind, 'review');
  assert.equal(plan[0].route, 'review');
});

test('слабый урок появляется раньше нового материала', () => {
  const lesson = allLessons()[0];
  resetState();
  update((state) => { state.lessons = { [lesson.id]: { score: 45 } }; });
  const plan = dailyPlan(loadState());
  const kinds = plan.map((item) => item.kind);
  const repair = kinds.indexOf('repair');
  assert.ok(repair >= 0, 'слабый урок в плане');
  assert.equal(plan[repair].route, `lesson:${lesson.id}`);
  assert.ok(kinds.indexOf('advance') === -1 || kinds.indexOf('advance') > repair, 'раньше нового материала');
});

test('план не разрастается больше трёх шагов', () => {
  const lessons = allLessons();
  resetState();
  update((state) => {
    state.cards = { hello: { due: '2000-01-01', reps: 1, interval: 1, ease: 2.5, lapses: 0 } };
    state.lessons = { [lessons[0].id]: { score: 45 } };
  });
  assert.ok(dailyPlan(loadState()).length <= 3);
});
