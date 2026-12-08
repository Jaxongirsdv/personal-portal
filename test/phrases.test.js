/**
 * Один словарь: фразы, сохранённые у учителей, живут в прогрессе портала.
 *
 * Проверяется путь фразы целиком: кнопка «На повторение» → общий словарь →
 * очередь «Практики» → слияние с другим устройством (так фраза приходит на
 * телефон) — и перенос прежнего «Моего словаря» без потерь и без дублей.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState, loadState, importState, exportState, today, update } = await import('../src/core/storage.js');
const { addPhrase, hasPhrase, getPhrase, listPhrases, phraseKey, phraseSource, importClassroomCards } = await import('../src/core/phrases.js');
const { phraseCardId, isPhraseCard, isWordCard, duePhraseKeys, newPhraseKeys, GRADE } = await import('../src/core/srs.js');
const { mergeState, masteredCount } = await import('../src/core/merge.js');
const { sideBalance } = await import('../src/core/analytics.js');
const Review = await import('../src/views/review.js');

const DAY = 86400000;
const local = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test.afterEach(() => Review.exitReview());

test('фраза у учителя сохраняется в общий словарь один раз и с источником', () => {
  resetState();
  const first = addPhrase({ en: "I'd rather stay in.", ru: 'я бы лучше остался дома', from: 'Эмма', lesson: 3, topic: 'Вчера и на прошлой неделе' });
  assert.equal(first.added, true);
  // Регистр, пробелы, вид апострофа и точка в конце — та же фраза
  assert.equal(addPhrase({ en: '  i’d   RATHER stay in ', ru: 'другой перевод', from: 'Анна' }).added, false);
  assert.ok(hasPhrase('I’d rather stay in!'));
  assert.equal(listPhrases().length, 1);
  const saved = getPhrase(first.key);
  assert.equal(saved.ru, 'я бы лучше остался дома', 'первый перевод и первый источник остаются');
  assert.equal(phraseSource(saved), 'Эмма · Вчера и на прошлой неделе');
  assert.equal(phraseSource({ from: '', topic: '' }), 'Учительская');
  assert.match(first.key, /^[0-9a-z]{1,16}$/, 'ключ — короткий хеш, а не текст фразы');
  assert.throws(() => addPhrase({ en: 'no meaning', ru: '  ' }), /перевод/);
});

test('новая фраза приходит в «Практику» первой и тренируется как фраза', () => {
  resetState();
  // Ни одного урока: новых слов и грамматики нет, в очереди только своя фраза
  const { key } = addPhrase({ en: 'Could you say that again?', ru: 'можешь повторить?', from: 'Эмма', lesson: 1, topic: 'Мой обычный день' });
  assert.deepEqual(newPhraseKeys(), [key]);
  Review.startReview();
  const html = Review.renderReview();
  assert.ok(html.includes('можешь повторить?'), 'на лицевой стороне — русский смысл');
  assert.ok(html.includes('фраза с занятия'));
  assert.ok(!html.includes('Could you say that again?'), 'английский ответ откроется только после попытки');

  // Молодую фразу собирают из готовых слов: берём их по порядку из банка
  const bank = [...html.matchAll(/data-bank-pick="(\d+)">([^<]*)</g)].map((m) => ({ index: m[1], word: m[2] }));
  for (const word of 'Could you say that again?'.split(' ')) {
    const chip = bank.find((b) => b.word === word && !b.used);
    chip.used = true;
    assert.equal(Review.handleBankPick(chip.index), true);
  }
  assert.equal(Review.handleCheck(), true);
  assert.ok(Review.renderReview().includes('Эмма · Мой обычный день'), 'после ответа видно, откуда фраза');
  assert.equal(Review.handleGrade(GRADE.GOOD), true);
  const card = loadState().cards[phraseCardId(key)];
  assert.equal(card.reps, 1);
  assert.equal(card.interval, 1);
  assert.deepEqual(newPhraseKeys(), []);
  assert.deepEqual(duePhraseKeys(), [], 'следующий повтор — завтра');
});

test('просроченная фраза стоит в долгах вместе с остальными', () => {
  resetState();
  const { key } = addPhrase({ en: 'by the way', ru: 'кстати', from: 'Эмма' });
  update((s) => {
    s.cards[phraseCardId(key)] = { ease: 2.5, interval: 6, reps: 2, lapses: 0, due: '2020-01-01' };
  });
  assert.deepEqual(duePhraseKeys(), [key]);
  Review.openReview();
  assert.match(Review.renderReview(), /<strong>1<\/strong><small>срочно повторить/);
});

test('фраза с компьютера приходит на телефон при слиянии, ранняя запись побеждает', () => {
  resetState();
  const { key } = addPhrase({ en: 'make up your mind', ru: 'решиться', from: 'Эмма', topic: 'Планы' });
  update((s) => {
    s.cards[phraseCardId(key)] = { ease: 2.5, interval: 6, reps: 2, lapses: 0, due: '2099-01-01' };
  });
  const computer = JSON.parse(exportState());
  const phone = { ...JSON.parse(exportState()), phrases: {}, cards: {} };

  const merged = mergeState(phone, computer, today());
  assert.deepEqual(merged.phrases[key], computer.phrases[key]);
  assert.equal(merged.cards[phraseCardId(key)].reps, 2);
  assert.deepEqual(mergeState(merged, merged, today()).phrases, merged.phrases, 'повторное слияние ничего не меняет');

  const later = { ...computer.phrases[key], ru: 'позже', addedAt: '2099-01-01T00:00:00.000Z' };
  const both = mergeState({ ...phone, phrases: { [key]: later } }, computer, today());
  assert.equal(both.phrases[key].ru, 'решиться', 'остаётся фраза, сохранённая раньше');

  const strange = mergeState(phone, { ...computer, phrases: { ...computer.phrases, '__proto__': later, 'Bad Key': later } }, today());
  assert.deepEqual(Object.keys(strange.phrases), [key], 'чужие ключи не принимаются');
});

test('фразы не считаются словами в статистике', () => {
  const state = {
    cards: {
      [phraseCardId('abc')]: { interval: 30, reps: 5, ease: 2.5, lapses: 0, due: '2099-01-01' },
      hello: { interval: 30, reps: 5, ease: 2.5, lapses: 0, due: '2099-01-01' },
    },
  };
  assert.equal(masteredCount(state), 1);
  assert.equal(sideBalance(state).recognition, 1, 'фраза не считается узнаванием слова');
  assert.ok(isPhraseCard(phraseCardId('abc')) && !isWordCard(phraseCardId('abc')) && isWordCard('hello'));
});

test('прежний «Мой словарь» переносится без потерь, повторный перенос ничего не дублирует', () => {
  resetState();
  addPhrase({ en: 'get up', ru: 'вставать', from: 'Эмма', lesson: 1 });
  const now = new Date(2026, 11, 8, 12).getTime();
  const cards = [
    { phrase: 'Get up', meaning: 'вставать', lesson: 1, stage: 2, due: now, added: now - 9 * DAY }, // уже есть
    { phrase: 'on the way', meaning: 'по дороге', lesson: 3, stage: 0, due: now + DAY, added: now },
    { phrase: 'once in a while', meaning: 'время от времени', lesson: 3, stage: 1, due: now + 6 * DAY, added: now - DAY },
    { phrase: 'as usual', meaning: 'как обычно', lesson: 1, stage: 3, due: now, added: now - 40 * DAY },
    { phrase: 'ON THE WAY', meaning: 'дубль в самой базе', lesson: 3, stage: 0, due: now, added: now },
    { phrase: '', meaning: 'пусто', lesson: 1, stage: 0, due: now, added: now },
  ];
  const titles = { 1: 'Мой обычный день', 3: 'Вчера и на прошлой неделе' };
  assert.equal(importClassroomCards(cards, (n) => titles[n]), 3);
  assert.equal(importClassroomCards(cards, (n) => titles[n]), 0);
  assert.equal(listPhrases().length, 4);

  const s = loadState();
  const card = (en) => s.cards[phraseCardId(phraseKey(en))];
  assert.equal(getPhrase(phraseKey('get up')).from, 'Эмма', 'уже сохранённая фраза не перезаписывается');
  assert.equal(card('get up'), undefined, 'и её прогресс тоже');
  assert.deepEqual([card('on the way').reps, card('on the way').interval, card('on the way').due], [0, 0, local(now + DAY)]);
  assert.deepEqual([card('once in a while').reps, card('once in a while').interval], [1, 1]);
  assert.equal(card('once in a while').due, local(now + 6 * DAY));
  assert.deepEqual([card('as usual').reps, card('as usual').interval], [3, 23], 'освоенная остаётся освоенной');
  assert.equal(card('as usual').due, local(now + 23 * DAY));
  const moved = getPhrase(phraseKey('once in a while'));
  assert.equal(phraseSource(moved), 'Вчера и на прошлой неделе');
  assert.equal(moved.addedAt, new Date(now - DAY).toISOString());
  assert.equal(importClassroomCards(null), 0);
});

test('резервная копия переносит фразы и не принимает испорченные', () => {
  resetState();
  addPhrase({ en: 'no worries', ru: 'не переживай', from: 'Эмма' });
  const backup = exportState();
  resetState();
  importState(backup);
  assert.ok(hasPhrase('no worries'));
  const broken = JSON.parse(backup);
  broken.phrases[Object.keys(broken.phrases)[0]].en = 42;
  assert.throws(() => importState(JSON.stringify(broken)), /invalid-backup-phrases/);
});
