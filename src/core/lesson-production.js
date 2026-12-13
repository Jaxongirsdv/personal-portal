/**
 * Задания на воспроизведение в уроке.
 *
 * Почти две трети заданий курса — выбор из вариантов. Выбор тренирует
 * узнавание: правильную форму видно среди неправильных. А экзамен
 * проверяет письмо и речь — там форму надо вспомнить самому, без списка.
 *
 * Поэтому часть заданий с выбором урок задаёт иначе — но только там,
 * где ответ определён заданием однозначно:
 *
 *   форма слова     «Прошедшее время от study» → ввод с клавиатуры.
 *                   Опечаток здесь не прощаем: правописание и есть навык,
 *                   а studyed — ошибка, а не промах пальцем.
 *   фраза по-русски «Выбери верное: «Она умеет плавать»» → сборка из блоков.
 *                   Слова неверных вариантов лежат в банке ловушками:
 *                   выбор формы остаётся, но предложение строишь сам.
 *
 * Остальное — выбор, как было. «Вставь предлог: The keys are ___ the table»
 * без вариантов допускает и under; «Что неверно?» без вариантов вообще
 * не имеет смысла. Засчитать правильный ответ ошибкой хуже, чем оставить
 * задание на узнавание.
 *
 * Ответы с другой формулировкой, которые тоже верны, перечислены в ACCEPT.
 */

import { normalize } from './ui.js';

/** Ответ, который набирают на английской раскладке. */
const ENGLISH = /^[A-Za-z][A-Za-z0-9'’ .,!?-]*$/;
const CYRILLIC = /[А-Яа-яЁё]/;

/** Задание спрашивает форму данного слова: ответ у него один. */
const FORM_PROMPTS = [
  /^(?:Прошедшее время|Множественное число|Форма с -ing|Сравнительная степень|Превосходная степень|3-я форма|Существительное|Пассив) от «[^»]+»/,
  /^Какая форма у «[^»]+» для /,
  /^Как будет \d+\??$/,
  /^Переведи «[^»]+»$/,
];

/**
 * Задание даёт смысл по-русски (или исходную фразу) и спрашивает, как это
 * сказать: ответ — предложение, которое можно собрать. Без смысла в кавычках
 * («Выбери верный вопрос», «Земля мокрая. Что скажешь?») верных фраз
 * несколько, и сборка засчитала бы верную ошибкой.
 */
const PHRASE_PROMPTS = [
  { from: 'Выбери верный вопрос:', build: 'Собери вопрос по-английски:', write: 'Напиши вопрос по-английски:' },
  { from: 'Выбери верное:', build: 'Собери по-английски:', write: 'Напиши по-английски:' },
  { from: 'Как естественнее сказать', build: 'Собери, как сказать естественнее:', write: 'Напиши, как сказать естественнее:' },
  { from: 'Как сказать', build: 'Собери по-английски:', write: 'Напиши по-английски:' },
  { from: 'Как правильно спросить', build: 'Собери вопрос по-английски:', write: 'Напиши вопрос по-английски:' },
  { from: 'Как правильно', build: 'Собери по-английски:', write: 'Напиши по-английски:' },
  { from: 'Как выделить', build: 'Собери с выделением:', write: 'Напиши с выделением:' },
  { from: 'Переведи в косвенную:', build: 'Собери в косвенной речи:', write: 'Напиши в косвенной речи:', english: true },
];

/**
 * Другие верные ответы. Ключ — ответ задания.
 * Сборка и ввод принимают их наравне с ним: ученик не должен получить
 * «ошибку» за правильный английский.
 */
export const ACCEPT = {
  'thank you': ['thanks'],
  'I am 25': ['I’m 25', 'I am 25 years old', 'I’m 25 years old'],
  'Unless you hurry, you will be late': ['If you don’t hurry, you will be late', 'Unless you hurry, you’ll be late'],
  'I have lived here for five years': ['I’ve lived here for five years', 'I have been living here for five years'],
  'I have been working since morning': ['I’ve been working since morning'],
  'She has got a car': ['She has a car', 'She’s got a car'],
  'I have lost my keys': ['I’ve lost my keys'],
  'I am working now': ['I’m working now'],
  'She will come tomorrow': ['She’ll come tomorrow'],
  'I have a lot of work': ['I’ve got a lot of work'],
  'He said he was tired': ['He said that he was tired'],
  'She is a doctor': ['She’s a doctor'],
  'Look! It is raining': ['Look! It’s raining'],
  'When I arrived, she had left': ['When I arrived, she had already left'],
  'If it rains, we will stay home': ['If it rains, we’ll stay home', 'We will stay home if it rains'],
  'If I had money, I would buy a house': ['If I had money, I’d buy a house', 'I would buy a house if I had money'],
  'If I had known, I would have come': ['If I’d known, I would have come', 'I would have come if I had known'],
  'It is essential that she be present': ['It’s essential that she be present'],
  // Из блоков собираются и такие фразы — они тоже верны
  'If it rains, we will stay home': ['If it rains, we’ll stay home', 'We will stay home if it rains', 'If it rains, we will stay home tomorrow'],
  'English is spoken here': ['Here English is spoken'],
  'I have been working since morning': ['I’ve been working since morning', 'I have worked since morning'],
  'What I need is time': ['Time is what I need'],
  'He can’t have known': ['He couldn’t have known', 'He cannot have known'],
  // Форма слова — biggest; артикль the относится к употреблению, а не к форме
  'the biggest': ['biggest'],
  'the best': ['best'],
};

/** Задания, которые остаются выбором, хотя подходят под правила выше. */
const KEEP_CHOICE = new Set([
  // «take a decision» тоже говорят в британском английском, а в банке оказались бы оба глагола
  'Как правильно «принять решение»?',
  // Из блоков собирается «Were you ever in Rome?»: так говорят, но урок — о Present Perfect для опыта
  'Выбери верное: «Ты когда-нибудь был в Риме?»',
  // Из блоков собирается «He must not be at home» — в американском английском это тоже вывод «наверное, нет дома»
  'Как сказать «Не может быть, что он дома»?',
]);

/** Инверсия после отрицательного наречия: без указания соберут обычный порядок слов. */
const INVERSION = /^(?:Never|Rarely|Seldom|Hardly|Little|Not only) (?:have|has|had|do|does|did|is|are|was|were|can|will)\b/;

function phrasePrompt(source) {
  if (KEEP_CHOICE.has(source.prompt)) return null;
  const found = PHRASE_PROMPTS.find((p) => source.prompt.startsWith(p.from));
  if (!found) return null;
  const rest = source.prompt.slice(found.from.length).trim().replace(/»\?$/, '»');
  // Смысл должен быть в кавычках по-русски — или, для косвенной речи, исходной фразой
  if (!found.english && !/«[^»]*[А-Яа-яЁё][^»]*»/.test(rest)) return null;
  const rule = INVERSION.test(source.answer)
    ? { build: 'Собери с инверсией:', write: 'Напиши с инверсией:' }
    : found;
  return { rule, rest };
}

/**
 * Что проверяет задание с выбором.
 *   form   — форму данного слова: однозначно, можно набрать
 *   phrase — фразу по смыслу: можно собрать из блоков
 *   gap    — пропуск без подсказки: набирать можно только после разбора
 *   choice — узнавание или суждение: только выбор
 */
export function choiceKind(exercise) {
  if (exercise.type !== 'choice' || !ENGLISH.test(exercise.answer)) return 'choice';
  if (FORM_PROMPTS.some((re) => re.test(exercise.prompt))) return 'form';
  if (phrasePrompt(exercise) && exercise.answer.split(/\s+/).length >= 2) return 'phrase';
  if (exercise.prompt.includes('___')) return 'gap';
  return 'choice';
}

/** Слова неверных вариантов, которых нет в ответе: ловушки в банке. */
export function decoyWords(exercise) {
  const answerWords = new Set(exercise.answer.split(/\s+/));
  const decoys = [];
  for (const option of exercise.options || []) {
    if (option === exercise.answer || CYRILLIC.test(option)) continue;
    for (const word of option.split(/\s+/)) {
      if (word && !answerWords.has(word) && !decoys.includes(word)) decoys.push(word);
    }
  }
  return decoys;
}

/** Задание, которое урок даёт вместо исходного. Исходное — в source. */
export function practiceTask(exercise) {
  const kind = choiceKind(exercise);
  if (kind === 'form') {
    return { type: 'type', prompt: exercise.prompt, answer: exercise.answer, exact: true, source: exercise };
  }
  if (kind === 'phrase') {
    const { rule, rest } = phrasePrompt(exercise);
    const decoys = decoyWords(exercise);
    return {
      type: 'order',
      prompt: `${rule.build} ${rest}`,
      words: [...exercise.answer.split(/\s+/), ...decoys],
      decoys,
      answer: exercise.answer,
      source: exercise,
    };
  }
  return exercise;
}

/** Задание на ввод для разбора ошибок, если ответ можно честно набрать. Иначе null. */
export function typedChoiceTask(exercise) {
  const kind = choiceKind(exercise);
  if (kind === 'form') return practiceTask(exercise);
  if (kind === 'phrase') {
    const { rule, rest } = phrasePrompt(exercise);
    return { type: 'type', prompt: `${rule.write} ${rest}`, answer: exercise.answer, source: exercise };
  }
  if (kind === 'gap') return { type: 'type', prompt: exercise.prompt, answer: exercise.answer, source: exercise };
  return null;
}

/** Все ответы, которые засчитываются: основной и равноценные ему. */
export function acceptedAnswers(exercise) {
  const answer = exercise.type === 'listen' || exercise.type === 'dictation' ? exercise.word : exercise.answer;
  return [answer, ...(ACCEPT[answer] || [])];
}

/** Ответ засчитывается: совпал с основным или равноценным, без учёта регистра и знаков. */
export function matchesAnswer(exercise, text) {
  const want = normalize(text);
  return Boolean(want) && acceptedAnswers(exercise).some((answer) => normalize(answer) === want);
}

/**
 * Набранный или собранный ответ — это один из неверных вариантов исходного
 * задания? Тогда это ошибка, а не опечатка, и к ней есть объяснение.
 * Возвращает сам вариант или null.
 */
export function wrongOptionFor(exercise, text) {
  const source = exercise.source || exercise;
  const want = normalize(text);
  if (!want || matchesAnswer(exercise, text)) return null;
  return (source.options || []).find((option) => normalize(option) === want) || null;
}
