/**
 * Объяснения к заданиям: у каждого задания есть правило, у каждого
 * неверного варианта — объяснение, и подсказка не выдаёт ответ.
 *
 * Объяснения привязаны к заданиям по порядку. Этот тест — то, что
 * держит привязку честной: поправил задания урока — он покажет, где
 * объяснения разошлись с ними.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const { allLessons } = await import('../src/data/curriculum.js');
const { EXPLANATIONS, explanationFor, whyWrong } = await import('../src/data/explanations.js');
const { repairTask, correctAnswer } = await import('../src/core/lesson-repair.js');

const LESSONS = allLessons();
const wrongOptions = (ex) => ex.options.filter((o) => o !== correctAnswer(ex));
const isChoiceLike = (ex) => ex.type === 'choice' || ex.type === 'listen';

test('объяснения есть у каждого урока и только у существующих', () => {
  const ids = new Set(LESSONS.map((l) => l.id));
  for (const id of Object.keys(EXPLANATIONS)) assert.ok(ids.has(id), `объяснения к несуществующему уроку ${id}`);
  for (const lesson of LESSONS) {
    const list = EXPLANATIONS[lesson.id];
    assert.ok(list, `нет объяснений к уроку ${lesson.id}`);
    assert.equal(list.length, lesson.exercises.length, `${lesson.id}: объяснений столько же, сколько заданий`);
  }
});

test('у каждого задания есть правило, у каждого неверного варианта — объяснение', () => {
  for (const lesson of LESSONS) {
    lesson.exercises.forEach((ex, i) => {
      const where = `${lesson.id}, задание ${i + 1} (${ex.prompt || ex.word})`;
      const info = explanationFor(ex);
      assert.ok(info?.explain?.trim().length > 10, `${where}: нет правила`);
      if (isChoiceLike(ex)) {
        assert.deepEqual(Object.keys(info.why).sort(), wrongOptions(ex).sort(), `${where}: объяснения не совпадают с неверными вариантами`);
        for (const [option, why] of Object.entries(info.why)) assert.ok(why.trim().length > 3, `${where}: пустое объяснение к «${option}»`);
      } else {
        assert.ok(!Array.isArray(EXPLANATIONS[lesson.id][i]), `${where}: у задания без вариантов не бывает объяснений к вариантам`);
      }
    });
  }
});

test('объяснение неверного варианта не называет правильный ответ', () => {
  for (const lesson of LESSONS) {
    for (const ex of lesson.exercises.filter(isChoiceLike)) {
      const answer = correctAnswer(ex).toLowerCase();
      if (answer.length < 4) continue; // короткие ответы (a, in, is) неизбежно встречаются в объяснениях
      for (const option of wrongOptions(ex)) {
        // Сам неверный вариант может содержать ответ (peoples ⊃ people) — его не считаем
        const why = whyWrong(ex, option).toLowerCase().replaceAll(option.toLowerCase(), '');
        assert.ok(!why.includes(answer), `${lesson.id}: подсказка к «${option}» выдаёт ответ «${correctAnswer(ex)}»`);
      }
    }
  }
});

test('задание разбора ошибок находит объяснение исходного задания', () => {
  const ex = LESSONS.flatMap((l) => l.exercises).find((e) => e.type === 'order');
  const task = repairTask(ex);
  assert.notEqual(task, ex);
  assert.equal(explanationFor(task), explanationFor(ex));
  assert.equal(explanationFor(null), null);
});
