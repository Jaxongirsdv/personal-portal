/**
 * «Быстрая проверка памяти» в теории: только после материала и не теми
 * вопросами, что потом задаст практика.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState } = await import('../src/core/storage.js');
const { allLessons, findLesson } = await import('../src/data/curriculum.js');
const { recallPlan, tableCards } = await import('../src/core/theory-recall.js');
const Lesson = await import('../src/views/lesson.js');
const { esc } = await import('../src/core/ui.js');

const LESSONS = allLessons();

test('проверка — только после материала: по таблице с прошлого шага', () => {
  for (const lesson of LESSONS) {
    const plan = recallPlan(lesson);
    assert.equal(plan[0], null, `${lesson.id}: на первом шаге вспоминать ещё нечего`);
    plan.forEach((check, step) => {
      if (!check) return;
      assert.ok(check.fromStep < step, `${lesson.id}, шаг ${step + 1}: таблица ещё на экране или впереди`);
      assert.equal(lesson.theory[check.fromStep].type, 'table');
    });
  }
});

test('практика не повторяет вопросы проверки дословно', () => {
  for (const lesson of LESSONS) {
    const prompts = new Set(lesson.exercises.map((e) => e.prompt).filter(Boolean));
    for (const check of recallPlan(lesson).filter(Boolean)) {
      assert.ok(!prompts.has(check.prompt), `${lesson.id}: «${check.prompt}» есть в практике`);
    }
  }
});

test('проверка есть почти в каждом уроке и не повторяется внутри урока', () => {
  const without = LESSONS.filter((l) => !recallPlan(l).some(Boolean)).map((l) => l.id);
  assert.ok(without.length <= 3, `без проверки: ${without.join(', ')}`);
  for (const lesson of LESSONS) {
    const asked = recallPlan(lesson).filter(Boolean).map((c) => c.prompt);
    assert.equal(new Set(asked).size, asked.length, `${lesson.id}: вопрос повторился`);
  }
});

test('у каждого вопроса есть ответ, и вопрос его не выдаёт', () => {
  for (const lesson of LESSONS) {
    for (const block of lesson.theory.filter((b) => b.type === 'table')) {
      for (const card of tableCards(block)) {
        assert.ok(card.answer && card.answer !== '—', card.prompt);
        assert.ok(!card.prompt.includes(`«${card.answer}»`), `«${card.prompt}» содержит ответ`);
      }
    }
  }
});

test('таблица из двух пар колонок читается как две: и W в алфавите спрашивается', () => {
  const alphabet = findLesson('a0-u1-l1').theory.find((b) => b.type === 'table');
  const cards = tableCards(alphabet);
  assert.equal(cards.length, 26);
  assert.ok(cards.some((c) => c.prompt === 'Буква «W w» — название?' && c.answer === 'дабл-ю'));
});

test('противопоставление спрашивает категорию, по одному примеру из строки', () => {
  const markers = tableCards({ head: ['Маркеры Simple', 'Маркеры Continuous'], rows: [['always', 'now'], ['usually', 'today']] });
  assert.deepEqual(markers, [
    { prompt: '«always» — маркеры Simple или маркеры Continuous?', answer: 'Маркеры Simple', extra: ['Маркеры Continuous: now'] },
    { prompt: '«today» — маркеры Simple или маркеры Continuous?', answer: 'Маркеры Continuous', extra: ['Маркеры Simple: usually'] },
  ]);
  assert.deepEqual(tableCards({ head: ['make (создавать)', 'do (выполнять)'], rows: [['make a decision', 'do homework']] }), [], 'в ячейке уже есть ответ');
});

test('одинаковая подсказка в двух строках — один вопрос с обоими ответами', () => {
  const cards = tableCards({ head: ['Тип', 'Смысл'], rows: [['0', 'закон природы'], ['0', 'привычка'], ['1', 'реальное будущее']] });
  assert.deepEqual(cards.map((c) => [c.prompt, c.answer]), [['Тип «0» — смысл?', 'закон природы / привычка'], ['Тип «1» — смысл?', 'реальное будущее']]);
});

test('особые таблицы спрашивают нужную колонку', () => {
  const passive = tableCards({ head: ['Время', 'Актив', 'Пассив'], rows: [['Present Simple', 'They build houses.', 'Houses are built.']] });
  assert.deepEqual(passive, [{ prompt: 'Актив «They build houses.» — пассив?', answer: 'Houses are built.', extra: ['Время: Present Simple'] }]);
});

test('на экране урока: вопрос после таблицы, тот же при возврате, ответ — по кнопке', () => {
  resetState();
  Lesson.startLesson('a0-u1-l1');
  assert.ok(!Lesson.renderLesson().includes('БЫСТРАЯ ПРОВЕРКА'), 'шаг 1: материала ещё не было');
  Lesson.handleLessonAction('next-theory');
  assert.ok(!Lesson.renderLesson().includes('БЫСТРАЯ ПРОВЕРКА'), 'шаг 2: таблица на экране — ответ виден');

  Lesson.handleLessonAction('next-theory');
  const step3 = Lesson.renderLesson();
  assert.ok(step3.includes('БЫСТРАЯ ПРОВЕРКА'));
  assert.ok(step3.includes('это было в таблице на шаге 2'));
  const asked = step3.match(/Буква «[^»]+» — название\?/)[0];

  Lesson.handleLessonAction('prev-theory');
  Lesson.handleLessonAction('next-theory');
  assert.ok(Lesson.renderLesson().includes(asked), 'вернулся — вопрос тот же');

  Lesson.handleLessonAction('reveal-check');
  const card = recallPlan(findLesson('a0-u1-l1')).find(Boolean);
  assert.ok(Lesson.renderLesson().includes('Ответ: <strong>'));
  assert.ok(card.prompt.startsWith('Буква «'), esc(card.prompt));
  Lesson.exitLesson();
});
