import { allLessons } from './curriculum.js';
import A1 from './explanations-a1.js';
import A2 from './explanations-a2.js';
import B1 from './explanations-b1.js';
import B2 from './explanations-b2.js';

/**
 * Объяснения к заданиям уроков — на русском, статичные, работают офлайн.
 *
 * Раньше после ошибки урок показывал только правильный ответ, а «связка
 * для запоминания» повторяла вопрос. Явное объяснение — почему ответ такой
 * и чем плох выбранный вариант — самая надёжная по исследованиям помощь
 * при ошибке, и русскоязычному ученику нужна она по-русски.
 *
 * Формат файлов по уровням: id урока → массив по порядку заданий урока.
 * Элемент — либо строка (правило), либо [правило, { неверный вариант: почему он неверен }].
 * «Почему неверен» служит подсказкой перед второй попыткой, поэтому
 * правильный ответ в нём не называется.
 *
 * Объяснения живут отдельно от заданий и привязаны к ним по порядку.
 * Если поменять задания урока, тест покрытия покажет, какие объяснения
 * перестали совпадать.
 */
export const EXPLANATIONS = { ...A1, ...A2, ...B1, ...B2 };

let index = null;

function buildIndex() {
  index = new WeakMap();
  for (const lesson of allLessons()) {
    const list = EXPLANATIONS[lesson.id] || [];
    lesson.exercises.forEach((exercise, i) => {
      const entry = list[i];
      if (!entry) return;
      const [explain, why] = Array.isArray(entry) ? entry : [entry, null];
      index.set(exercise, { explain, why: why || {} });
    });
  }
}

/**
 * Объяснение к заданию: { explain, why } или null.
 * Задание разбора ошибок ищется по исходному упражнению урока.
 */
export function explanationFor(exercise) {
  if (!exercise) return null;
  if (!index) buildIndex();
  return index.get(exercise.source || exercise) || null;
}

/** Почему этот вариант неверен — или null, если объяснения нет. */
export function whyWrong(exercise, option) {
  return explanationFor(exercise)?.why?.[option] || null;
}
