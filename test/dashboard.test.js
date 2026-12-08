/**
 * Страница «Сегодня»: короткая, без повторов цифр, разбор свёрнут.
 * Проверяем разметку, а не стили: что каждый блок есть ровно один раз.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState, update } = await import('../src/core/storage.js');
const { renderDashboard, setReviewOpen } = await import('../src/views/dashboard.js');
const { allLessons } = await import('../src/data/curriculum.js');

const count = (html, needle) => html.split(needle).length - 1;

function startedLearner() {
  resetState();
  update((s) => {
    s.onboardingDone = true;
    s.streak = 3;
    for (const lesson of allLessons().slice(0, 2)) s.lessons[lesson.id] = { completedAt: Date.now() };
  });
}

test('новичок видит приветствие с новым именем', () => {
  resetState();
  const html = renderDashboard();
  assert.match(html, /ПУТЬ К B2/);
  assert.doesNotMatch(html, /ENGLISH PORTAL|Личный портал/);
  assert.doesNotMatch(html, /next-step/);
});

test('главный шаг один и содержит дневную цель', () => {
  startedLearner();
  const html = renderDashboard();
  assert.equal(count(html, 'class="next-step"'), 1);
  assert.match(html, /Цель дня: \d+ из \d+ повторений|Дневная цель выполнена/);
  assert.doesNotMatch(html, /goal-strip/, 'отдельной полосы цели больше нет');
  assert.doesNotMatch(html, /next-step__meta/, 'серия дней уже в шапке');
});

test('цифры не повторяются: нет «Программы курса» и сводки в разборе', () => {
  startedLearner();
  const html = renderDashboard();
  assert.doesNotMatch(html, /Программа курса|dashboard-course/);
  assert.doesNotMatch(html, /дней подряд/);
  assert.equal(count(html, '<button class="skill-card'), 3);
  assert.match(html, /class="dashboard-levels"/, 'уровни внутри карточки «Курс»');
});

test('подробный разбор свёрнут и помнит, что его раскрыли', () => {
  startedLearner();
  setReviewOpen(false);
  assert.match(renderDashboard(), /<details id="progress-review" class="dashboard-review mt-6">/);
  setReviewOpen(true);
  assert.match(renderDashboard(), /<details id="progress-review" class="dashboard-review mt-6" open>/);
  setReviewOpen(false);
});
