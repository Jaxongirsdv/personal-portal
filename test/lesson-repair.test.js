/**
 * Разбор ошибок урока: ошибка возвращается другим заданием на тот же материал,
 * а подсказка наводит на ответ, но не выдаёт его.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const { repairTask, letterHint, retryHint, correctAnswer } = await import('../src/core/lesson-repair.js');
const { allLessons } = await import('../src/data/curriculum.js');
const { choiceKind } = await import('../src/core/lesson-production.js');

const ALL = allLessons().flatMap((l) => l.exercises);

test('выбор с английским ответом становится вводом с клавиатуры', () => {
  const ex = { type: 'choice', prompt: 'I ___ a student.', options: ['am', 'is', 'are'], answer: 'am' };
  assert.deepEqual(repairTask(ex), { type: 'type', prompt: ex.prompt, answer: 'am', source: ex });
});

test('выбор с русским ответом остаётся выбором: набирать по-русски незачем', () => {
  const ex = { type: 'choice', prompt: 'Как называется буква «W»?', options: ['дабл-ю', 'ви'], answer: 'дабл-ю' };
  const task = repairTask(ex);
  assert.equal(task.type, 'choice');
  assert.equal(task.source, ex);
});

test('сборка фразы становится переводом, аудирование — диктантом', () => {
  const order = { type: 'order', prompt: 'Собери: «Как тебя зовут?»', words: ['What', 'is', 'your', 'name'], answer: 'What is your name' };
  assert.deepEqual(repairTask(order), { type: 'type', prompt: 'Напиши по-английски: «Как тебя зовут?»', answer: 'What is your name', source: order });

  const listen = { type: 'listen', word: 'water', options: ['water', 'winter'] };
  assert.deepEqual(repairTask(listen), { type: 'dictation', word: 'water', answer: 'water', source: listen });
});

test('перевод становится сборкой из слов, если слов хотя бы три', () => {
  const long = { type: 'translate', prompt: 'Переведи: «приятно познакомиться»', answer: 'nice to meet you' };
  const task = repairTask(long);
  assert.equal(task.type, 'order');
  assert.deepEqual(task.words, ['nice', 'to', 'meet', 'you']);

  const short = { type: 'translate', prompt: 'Переведи: «Доброе утро»', answer: 'good morning' };
  assert.equal(repairTask(short).type, 'translate', 'из двух слов собирать нечего');
});

test('повторный разбор строится от исходного задания, а не от разбора', () => {
  const ex = { type: 'listen', word: 'this', options: ['this', 'that'] };
  const once = repairTask(ex);
  assert.deepEqual(repairTask(once), once);
});

test('каждое задание курса превращается в задание с тем же ответом', () => {
  for (const ex of ALL) {
    const task = repairTask(ex);
    assert.equal(correctAnswer(task), correctAnswer(ex), ex.prompt || ex.word);
    assert.equal(task.source, ex);
    if (task.type === 'order') assert.ok(task.words.length >= 3);
  }
  const changed = ALL.filter((ex) => repairTask(ex).type !== ex.type).length;
  assert.ok(changed / ALL.length > 0.6, `форму меняет большинство заданий, а не ${changed} из ${ALL.length}`);
});

test('вопрос без вариантов не задаётся: «Что неверно?» в разборе остаётся выбором', () => {
  // Раньше любой выбор с английским ответом становился вводом с тем же
  // вопросом — и «Что неверно?» приходилось угадывать вслепую
  for (const ex of ALL.filter((e) => e.type === 'choice')) {
    const task = repairTask(ex);
    if (choiceKind(ex) === 'choice') assert.equal(task.type, 'choice', ex.prompt);
    else assert.equal(task.type, 'type', ex.prompt);
  }
  const judgement = ALL.find((e) => e.prompt === 'Что неверно?');
  assert.equal(repairTask(judgement).type, 'choice');
});

test('фраза по смыслу в разборе пишется целиком, форма слова — без поблажек на опечатки', () => {
  const phrase = ALL.find((e) => e.prompt === 'Выбери верное: «Она умеет плавать»');
  const task = repairTask(phrase);
  assert.equal(task.prompt, 'Напиши по-английски: «Она умеет плавать»');
  assert.equal(task.answer, 'She can swim');

  const form = ALL.find((e) => e.prompt === 'Прошедшее время от «study»');
  assert.equal(repairTask(form).exact, true);
});

test('подсказка из первых букв не выдаёт короткие слова', () => {
  assert.equal(letterHint('nice to meet you'), 'n___ __ m___ y__');
  assert.equal(letterHint('I am a student'), '_ __ _ s______');
  assert.equal(letterHint("I'm fine, thanks"), "_'_ f___, t_____");
  assert.equal(letterHint('J'), '_');
});

test('подсказка к повтору не содержит ответа', () => {
  for (const ex of ALL) {
    const hint = retryHint(ex);
    assert.ok(hint, 'подсказка есть всегда');
    if (ex.type === 'translate') assert.ok(!hint.includes(ex.answer), hint);
  }
  const order = { type: 'order', answer: 'What is your name' };
  assert.equal(retryHint(order), 'Предложение начинается со слова «What».');
});
