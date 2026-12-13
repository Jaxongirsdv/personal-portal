/**
 * Работа над ошибками урока.
 *
 * Раньше «Повторить ошибки» давало те же вопросы сразу после показа
 * ответа и записывало результат как оценку урока: ошибка в одном вопросе
 * из трёх превращалась в «1 из 1 · 100% · Урок освоен». Так проверялась
 * память на последние десять секунд, а не знание, и порог 80% ничего
 * не значил.
 *
 * Теперь цикл такой:
 *   1. Неверный ответ не раскрывается сразу: сначала подсказка и вторая
 *      попытка. Исправить себя самому полезнее, чем прочитать готовый ответ.
 *   2. Если и вторая попытка мимо — правильный ответ и объяснение.
 *   3. После урока ошибки возвращаются другим заданием на тот же материал:
 *      выбор варианта — вводом с клавиатуры, сборка фразы — переводом,
 *      аудирование — диктантом, перевод — сборкой из слов.
 *
 * Оценку урока считают только первые попытки в самой практике.
 * Разбор ошибок её не меняет — ни вверх, ни вниз.
 */

import { typedChoiceTask } from './lesson-production.js';
import { plural } from './ui.js';

/** Сборка из одного-двух слов — не задание: порядок угадывается сразу. */
const MIN_ORDER_WORDS = 3;

/** Русская фраза из «Собери: «…»». */
function quotedRussian(prompt) {
  const match = String(prompt || '').match(/«(.+)»/);
  return match ? match[1] : null;
}

/**
 * Другое задание на тот же материал.
 * source — исходное упражнение: по нему ошибка вернётся и в следующий разбор.
 */
export function repairTask(exercise) {
  const source = exercise.source || exercise;
  switch (source.type) {
    case 'choice':
      // Английский ответ набирают сами — там, где задание определяет его
      // однозначно (core/lesson-production.js). «Что неверно?» без вариантов
      // не имеет смысла, а русский ответ набирать незачем: такие задания
      // остаются выбором, с другим порядком вариантов
      return typedChoiceTask(source) || { ...source, source };
    case 'order': {
      const ru = quotedRussian(source.prompt);
      return {
        type: 'type',
        prompt: ru ? `Напиши по-английски: «${ru}»` : source.prompt,
        answer: source.answer,
        source,
      };
    }
    case 'listen':
      return { type: 'dictation', word: source.word, answer: source.word, source };
    case 'translate': {
      const words = source.answer.split(/\s+/).filter(Boolean);
      if (words.length >= MIN_ORDER_WORDS) {
        return { type: 'order', prompt: source.prompt, words, answer: source.answer, source };
      }
      return { ...source, source };
    }
    default:
      return { ...source, source };
  }
}

/**
 * Подсказка к набору ответа: первая буква длинных слов, остальное — пропуски.
 * Короткие слова скрыты целиком: «I», «a», «am» с первой буквой — это уже ответ.
 *
 *   nice to meet you → n___ __ m___ y__
 */
export function letterHint(answer) {
  return String(answer || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const letters = word.replace(/[^A-Za-z]/g, '').length;
      const first = letters >= 3 ? word.search(/[A-Za-z]/) : -1;
      return [...word].map((ch, i) => (i !== first && /[A-Za-z]/.test(ch) ? '_' : ch)).join('');
    })
    .join(' ');
}

/** Правильный ответ упражнения любого типа. */
export function correctAnswer(exercise) {
  return exercise.type === 'listen' ? exercise.word : exercise.answer;
}

/** Упражнения, где ответ выбирают из вариантов, а не набирают и не собирают. */
export function isChoiceLike(exercise) {
  return exercise.type === 'choice' || exercise.type === 'listen';
}

/** Упражнения со свободным вводом: только в них бывает опечатка. */
export function isTyped(exercise) {
  return exercise.type === 'translate' || exercise.type === 'type' || exercise.type === 'dictation';
}

/**
 * Подсказка перед второй попыткой. Ответа она не раскрывает:
 * её задача — навести на ответ, а не подменить его.
 * Подсказка из данных урока (поле hint) важнее общей.
 */
export function retryHint(exercise) {
  const source = exercise.source || exercise;
  if (exercise.hint || source.hint) return exercise.hint || source.hint;
  if (exercise.type === 'choice') return 'Неверный вариант убран — выбери из оставшихся.';
  if (exercise.type === 'listen') return 'Послушай ещё раз, медленно. Неверный вариант убран.';
  if (exercise.type === 'order' && exercise.decoys?.length) {
    // Первое слово здесь выдало бы ответ: «at» из at / in / on — это и есть выбор
    const count = String(exercise.answer).split(/\s+/).length;
    return `В ответе ${plural(count, 'слово', 'слова', 'слов')}, остальные в банке — ловушки.`;
  }
  if (exercise.type === 'order') {
    const first = String(exercise.answer).split(/\s+/)[0];
    return `Предложение начинается со слова «${first}».`;
  }
  if (exercise.type === 'dictation') return `Послушай ещё раз, медленно. Подсказка: ${letterHint(exercise.answer)}`;
  return `Подсказка: ${letterHint(exercise.answer)}`;
}
