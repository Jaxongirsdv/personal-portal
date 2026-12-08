// Экран «Словарь»: уровни курса A1–B2 и подсказка новичку вместо «Ничего не найдено».
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState } = await import('../src/core/storage.js');
const { renderVocab, setVocabControl } = await import('../src/views/vocab.js');
const { VOCAB } = await import('../src/data/vocab.js');

const levelOptions = (html) => [...html.matchAll(/<option value="(A\d|B\d|C\d)"/g)].map((m) => m[1]);
const found = (html) => Number(html.match(/vocab-result-count"><strong>(\d+)/)[1]);

test('в фильтре только уровни курса A1–B2', () => {
  resetState();
  assert.deepEqual(levelOptions(renderVocab()), ['A1', 'A2', 'B1', 'B2']);
});

test('слова A0 попадают в A1, слова C1 — в B2', () => {
  resetState();
  setVocabControl('scope', 'all');
  const by = (lv) => VOCAB.filter((w) => w.level === lv).length;
  setVocabControl('level', 'A1');
  assert.equal(found(renderVocab()), by('A0') + by('A1'));
  setVocabControl('level', 'B2');
  assert.equal(found(renderVocab()), by('B2') + by('C1'));
  setVocabControl('level', 'C1');
  assert.equal(found(renderVocab()), VOCAB.length, 'старое значение C1 сбрасывается на «все уровни»');
  setVocabControl('scope', 'unlocked');
});

test('новичку пустой словарь объясняет, откуда возьмутся слова', () => {
  resetState();
  const html = renderVocab();
  assert.match(html, /Слова откроются после первого урока/);
  assert.match(html, /data-nav="roadmap"/);
  assert.doesNotMatch(html, /Ничего не найдено/);
});
