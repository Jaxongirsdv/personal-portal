import test from 'node:test';
import assert from 'node:assert/strict';

import { allLessons } from '../src/data/curriculum.js';
import { buildPractice, checkWriting, isPracticeDone, needsPractice, practiceScore, PRACTICE_STAGES } from '../src/core/lesson-practice.js';

test('практика урока идёт по всем четырём этапам и только по словам урока', () => {
  const lesson = allLessons().find((l) => l.vocab.length >= 4);
  const tasks = buildPractice(lesson, () => 0.3);
  assert.deepEqual([...new Set(tasks.map((t) => t.stage))], PRACTICE_STAGES);
  for (const t of tasks.filter((x) => x.options)) assert.ok(t.options.includes(t.answer), 'верный вариант среди ответов');
});

test('у каждого урока курса есть практика', () => {
  for (const lesson of allLessons().filter((l) => needsPractice(l.id))) assert.ok(buildPractice(lesson).length >= 4, lesson.id);
});

test('письмо прощает регистр, знаки и мелкую опечатку, но не другую фразу', () => {
  assert.equal(checkWriting('I have got a car.', 'i have got a car'), true);
  assert.equal(checkWriting('I have got a car.', 'I have got a cr'), true);
  assert.equal(checkWriting('I have got a car.', 'She is happy'), false);
  assert.equal(checkWriting('I have a car.', 'I have got a car'), true, 'have got — тоже верно');
  assert.equal(checkWriting('I have a car.', 'car'), false);
});

test('практика засчитывается от 70%', () => {
  assert.equal(practiceScore([1, 2, 3, 4], [true, true, true, false]), 75);
  const id = allLessons().find((l) => needsPractice(l.id)).id;
  assert.equal(isPracticeDone({ lessonPractice: { [id]: { score: 70 } } }, id), true);
  assert.equal(isPracticeDone({ lessonPractice: { [id]: { score: 69 } } }, id), false);
  assert.equal(isPracticeDone({}, id), false);
});
