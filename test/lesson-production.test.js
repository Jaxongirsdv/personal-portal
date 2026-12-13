/**
 * Задания на воспроизведение: урок задаёт часть выбора вводом и сборкой —
 * только там, где ответ определён заданием однозначно.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const { allLessons } = await import('../src/data/curriculum.js');
const {
  ACCEPT,
  choiceKind,
  decoyWords,
  matchesAnswer,
  practiceTask,
  wrongOptionFor,
} = await import('../src/core/lesson-production.js');

const ALL = allLessons().flatMap((l) => l.exercises);
const CHOICES = ALL.filter((e) => e.type === 'choice');
const find = (prompt) => {
  const ex = ALL.find((e) => e.prompt === prompt);
  assert.ok(ex, `нет задания «${prompt}»`);
  return ex;
};

test('выбор больше не основа урока: узнавания меньше половины заданий', () => {
  const tasks = ALL.map(practiceTask);
  const recognition = tasks.filter((t) => t.type === 'choice').length;
  const before = CHOICES.length;
  assert.ok(recognition < before, 'часть выбора переведена на воспроизведение');
  assert.ok(recognition / ALL.length < 0.45, `выбор — ${recognition} из ${ALL.length}, было ${before}`);
});

test('задание урока сохраняет ответ и ссылку на исходное', () => {
  for (const ex of ALL) {
    const task = practiceTask(ex);
    if (task === ex) continue;
    assert.equal(task.answer, ex.answer, ex.prompt);
    assert.equal(task.source, ex);
    if (task.type === 'order') {
      for (const word of ex.answer.split(/\s+/)) assert.ok(task.words.includes(word), `${ex.prompt}: нет слова «${word}»`);
      for (const decoy of task.decoys) assert.ok(!ex.answer.split(/\s+/).includes(decoy), `${ex.prompt}: ловушка «${decoy}» есть в ответе`);
    }
  }
});

test('форма слова — ввод без поблажек, фраза по смыслу — сборка с ловушками', () => {
  const form = practiceTask(find('Прошедшее время от «study»'));
  assert.deepEqual({ type: form.type, exact: form.exact }, { type: 'type', exact: true });

  const phrase = practiceTask(find('Выбери верное: «Она умеет плавать»'));
  assert.equal(phrase.type, 'order');
  assert.equal(phrase.prompt, 'Собери по-английски: «Она умеет плавать»');
  assert.deepEqual(phrase.decoys, ['cans', 'to', 'swims'], 'ловушки — слова неверных вариантов');
});

test('без однозначного ответа задание остаётся выбором', () => {
  for (const prompt of [
    'Что неверно?', // без вариантов вопрос теряет смысл
    'Вставь предлог: «The keys are ___ the table»', // без вариантов подходит и under
    'Выбери верный вопрос', // без смысла в кавычках верных вопросов несколько
    'Как правильно «принять решение»?', // take a decision — тоже по-британски
    'Выбери верное: «Ты когда-нибудь был в Риме?»', // собирается Were you ever in Rome?
  ]) {
    assert.equal(practiceTask(find(prompt)).type, 'choice', prompt);
  }
  assert.equal(choiceKind(find('Как называется буква «W»?')), 'choice', 'русский ответ не набирают');
});

test('инверсию просят явно: иначе соберут обычный порядок слов', () => {
  const task = practiceTask(find('Выбери верное: «Редко мы туда ходим»'));
  assert.equal(task.prompt, 'Собери с инверсией: «Редко мы туда ходим»');
});

test('неверный вариант узнаётся и набранным, и собранным', () => {
  const study = find('Прошедшее время от «study»');
  assert.equal(wrongOptionFor(practiceTask(study), 'Studyed'), 'studyed');
  assert.equal(wrongOptionFor(practiceTask(study), 'studied'), null, 'верный ответ — не ловушка');
  assert.equal(wrongOptionFor(practiceTask(study), 'studdied'), null, 'чего нет среди вариантов, то не ловушка');

  const swim = practiceTask(find('Выбери верное: «Она умеет плавать»'));
  assert.equal(wrongOptionFor(swim, 'She can to swim'), 'She can to swim');
});

test('правильный английский в другой формулировке засчитывается', () => {
  const unless = practiceTask(find('Как сказать «Если не поторопишься, опоздаешь»?'));
  assert.ok(matchesAnswer(unless, 'If you don’t hurry, you will be late'));
  assert.ok(matchesAnswer(unless, "if you don't hurry you will be late"), 'регистр и апостроф не важны');
  assert.ok(!matchesAnswer(unless, 'Unless you don’t hurry, you will be late'));

  assert.ok(matchesAnswer(practiceTask(find('Превосходная степень от «big»')), 'biggest'));
});

test('каждый принятый вариант относится к настоящему заданию', () => {
  const answers = new Set(ALL.map((e) => e.answer));
  for (const key of Object.keys(ACCEPT)) assert.ok(answers.has(key), `в ACCEPT лишний ключ «${key}»`);
});

test('ловушки собираются только из английских слов', () => {
  const ex = { type: 'choice', prompt: 'x', answer: 'do / does / did', options: ['do / does / did', 'be', 'ничего'] };
  assert.deepEqual(decoyWords(ex), ['be']);
});
