// Экран «Курс»: одно «Ты здесь», короткие закрытые уровни, у текущего уровня на виду две темы.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState } = await import('../src/core/storage.js');
const { renderRoadmap } = await import('../src/views/roadmap.js');
const { CURRICULUM } = await import('../src/data/curriculum.js');

const count = (html, needle) => html.split(needle).length - 1;

test('«Ты здесь» встречается один раз, закрытые уровни без повторного текста', () => {
  resetState();
  const html = renderRoadmap();
  assert.equal(count(html, 'Ты здесь'), 1);
  assert.doesNotMatch(html, /Уровень пока закрыт/);
});

test('у текущего уровня остальные темы спрятаны за «Все темы уровня»', () => {
  resetState();
  const html = renderRoadmap();
  const first = CURRICULUM[0];
  assert.equal(count(html, `data-unit-extra="${first.id}" hidden`), first.units.length - 2);
  assert.match(html, new RegExp(`data-units-all="${first.id}"`));
  assert.match(html, new RegExp(`data-unit-body="${first.units[0].id}" style`), 'текущая тема раскрыта');
});

test('экран экзамена говорит языком единого курса, без «Базы»', async () => {
  resetState();
  const { renderExam: renderExamOverview } = await import('../src/views/exam.js');
  const html = renderExamOverview();
  assert.doesNotMatch(html, /«База»|Открыть базу|программ/i);
  assert.match(html, /ФИНАЛ КУРСА/);
  assert.match(html, /data-nav="roadmap"/);
});

test('до проверки B2 экзамен показывает обзор без заданий, после — задания', async () => {
  const { renderRoute } = await import('../src/core/render-route.js');
  const { update } = await import('../src/core/storage.js');
  resetState();
  for (const name of ['exam', 'exam-mocks', 'b2-reading', 'b2-full-mock']) {
    const html = renderRoute({ name, param: null });
    assert.match(html, /Экзамен откроется после B2/, name);
    assert.doesNotMatch(html, /data-nav="b2-/, `${name}: без ссылок на задания`);
  }
  const last = CURRICULUM[CURRICULUM.length - 1];
  update((s) => { s.milestones[last.id] = { passed: true, bestScore: 90 }; });
  assert.doesNotMatch(renderRoute({ name: 'exam', param: null }), /Экзамен откроется/);
});
