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
