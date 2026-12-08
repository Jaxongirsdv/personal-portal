/**
 * Сводка прогресса для преподавателя в ИИ-офисе.
 *
 * Сводка уходит модели, поэтому проверяем две вещи: в ней есть то,
 * что нужно преподавателю, и нет ничего лишнего — ключей, токенов, заметок.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState, update, loadState } = await import('../src/core/storage.js');
const { englishSummary, hardWords, hardToPronounce, SUMMARY_LIMIT } = await import('../src/core/english-summary.js');
const { allLessons } = await import('../src/data/curriculum.js');
const { grammarCardId } = await import('../src/core/srs.js');

const TODAY = new Date('2026-12-06T12:00:00');

function withProgress() {
  resetState();
  const lessons = allLessons().slice(0, 14);
  update((s) => {
    s.level = 'A1';
    s.streak = 4;
    for (const [i, l] of lessons.entries()) s.lessons[l.id] = { score: i === 3 ? 55 : 90, attempts: 1 };
    s.cards.hello = { lapses: 3, reps: 1, interval: 1, ease: 2 };
    s.cards['hello::prod'] = { lapses: 1, reps: 0, interval: 0, ease: 2 };
    s.cards.goodbye = { lapses: 2, reps: 2, interval: 3, ease: 2.3 };
    s.cards.hi = { lapses: 1, reps: 2, interval: 3, ease: 2.3 };
    s.pronunciation.hi = { attempts: 4, exact: 1, close: 2 };
    s.pronunciation.goodbye = { attempts: 4, exact: 4, close: 0 };
    s.writing = { checked: 3, errorsFound: 7 };
    s.history['2026-12-05'] = 20;
    s.history['2026-12-06'] = 12;
    s.settings.apiKey = 'sk-ant-СЕКРЕТ';
    s.settings.geminiKey = 'AIzaСЕКРЕТ';
    s.settings.githubToken = 'ghp_СЕКРЕТ';
  });
}

test('новичок: честно сказано, что он только начинает', () => {
  resetState();
  const text = englishSummary(loadState(), TODAY);

  assert.match(text, /Уровень по урокам: A1/);
  assert.match(text, /только начинает/);
  assert.match(text, /Следующий урок: «.+» \(A1\)/);
  assert.ok(!/Трудные слова|Практика|B2/.test(text), 'пустые разделы не выводятся');
});

test('в сводке — то, что нужно преподавателю', () => {
  withProgress();
  const text = englishSummary(loadState(), TODAY);

  assert.match(text, /Уровень по урокам: A1/);
  assert.match(text, /A1 — 14 из 20/, 'уроки A0 влиты в начало A1');
  assert.match(text, /серия 4 дн\.; за 14 дней занимался 2 дн\., повторений 32/);
  assert.match(text, /hello — привет, здравствуйте \(4\); goodbye — до свидания \(2\)/, 'обе стороны карточки складываются');
  assert.ok(!text.includes('hi — '), 'одна ошибка — ещё не трудное слово');
  assert.match(text, /Слабо пройденные уроки: «.+» \(A1, 55%\)/);
  assert.match(text, /Трудно произнести .*hi \(1 из 4\)/);
  assert.match(text, /письменных работ проверено 3, ошибок найдено 7/);
  assert.match(text, /Узкие места .*грамматика ни разу не повторялась/);
});

test('ключи, токены и прочие настройки в сводку не попадают', () => {
  withProgress();
  const text = englishSummary(loadState(), TODAY);
  assert.ok(!text.includes('СЕКРЕТ'));
  assert.ok(!/sk-ant|AIza|ghp_/.test(text));
});

test('программа B2: видны навыки экзамена', () => {
  resetState();
  update((s) => {
    s.settings.activeProgram = 'exam';
    s.b2Training.Reading = { 'part-1': { score: 80, at: '2026-12-01' } };
  });
  const text = englishSummary(loadState(), TODAY);
  assert.match(text, /подготовка к экзамену B2/);
  assert.match(text, /Тренировка B2: Reading \d+%/);
  assert.match(text, /Слабее всего: \w+/);
});

test('трудные слова и произношение: порядок и отбор', () => {
  withProgress();
  const state = loadState();
  assert.deepEqual(hardWords(state).map((w) => [w.id, w.lapses]), [['hello', 4], ['goodbye', 2]]);
  assert.deepEqual(hardToPronounce(state).map((w) => w.id), ['hi'], 'goodbye произносится чисто');
});

test('неизвестные слова и фразы грамматики в трудные не попадают', () => {
  resetState();
  update((s) => {
    s.cards['нет-такого-слова'] = { lapses: 9 };
    // Фраза грамматики с id, совпадающим со словом, — всё равно не слово
    s.cards[grammarCardId('hello')] = { lapses: 9 };
  });
  assert.deepEqual(hardWords(loadState()), []);
});

test('сводка не длиннее предела', () => {
  withProgress();
  update((s) => {
    for (const id of Object.keys(s.cards)) s.cards[id].lapses = 5;
  });
  assert.ok(englishSummary(loadState(), TODAY).length <= SUMMARY_LIMIT);
});
