/**
 * Проверка упражнений урока — прежде всего того, что считается ошибкой.
 *
 * Оценка урока не остаётся внутри урока: по ней разбор прогресса решает,
 * к каким темам стоит вернуться. Если опечатка занижает оценку, разбор
 * начинает уверенно советовать перечитать материал, который на самом
 * деле усвоен, — а это хуже, чем молчание.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState, loadState } = await import('../src/core/storage.js');
const { allLessons } = await import('../src/data/curriculum.js');
const Lesson = await import('../src/views/lesson.js');
const { repairTask, letterHint, correctAnswer } = await import('../src/core/lesson-repair.js');
const { explanationFor, whyWrong } = await import('../src/data/explanations.js');
const { esc } = await import('../src/core/ui.js');
const { practiceTask } = await import('../src/core/lesson-production.js');

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Урок, в котором есть свободный ввод достаточной длины для опечатки. */
const LESSON = allLessons().find((l) =>
  l.exercises.some((e) => e.type === 'translate' && e.answer.length >= 8),
);
assert.ok(LESSON, 'нужен урок с длинным переводом, иначе опечатку не отличить от другого слова');

/** Задания в том виде, в каком их даёт урок: часть выбора — на воспроизведение. */
const TASKS = LESSON.exercises.map(practiceTask);

const TRANSLATE_IDX = LESSON.exercises.findIndex(
  (e) => e.type === 'translate' && e.answer.length >= 8,
);

/**
 * Отвечает на упражнение верно.
 * Слова для «собери предложение» берём из разметки: банк перемешан,
 * и его порядок известен только самому уроку.
 */
function answerCorrectly(ex) {
  if (ex.type === 'choice') return Lesson.handleAnswerClick(ex.answer);
  if (ex.type === 'listen') return Lesson.handleAnswerClick(ex.word);
  if (ex.type === 'type' || ex.type === 'dictation') {
    Lesson.syncTyped(ex.answer);
    return Lesson.handleLessonAction('check');
  }

  if (ex.type === 'order') {
    const html = Lesson.renderLesson();
    const bank = [...html.matchAll(/data-choose="(\d+)"[^>]*>([^<]+)</g)].map((m) => ({
      index: Number(m[1]),
      word: m[2].trim(),
    }));
    const used = new Set();
    for (const word of ex.answer.split(' ')) {
      const chip = bank.find((b) => b.word === word && !used.has(b.index));
      assert.ok(chip, `слова «${word}» нет в банке`);
      used.add(chip.index);
      Lesson.handleChoose(String(chip.index));
    }
  } else if (ex.type === 'translate') {
    Lesson.syncTyped(ex.answer);
  }
  return Lesson.handleLessonAction('check');
}

/** Доводит урок до упражнения с переводом и оставляет его неотвеченным. */
function upToTranslate() {
  resetState();
  Lesson.startLesson(LESSON.id);
  Lesson.handleLessonAction('to-exercises');
  for (let i = 0; i < TRANSLATE_IDX; i++) {
    answerCorrectly(TASKS[i]);
    Lesson.handleLessonAction('next');
  }
  return TASKS[TRANSLATE_IDX];
}

const xp = () => loadState().xp;

test.afterEach(() => Lesson.exitLesson());

test('теория проходится короткими шагами', () => {
  resetState();
  Lesson.startLesson(LESSON.id);
  const first = Lesson.renderLesson();
  assert.ok(first.includes('ТЕОРИЯ · ШАГ 1'), 'виден номер текущего шага');

  if (LESSON.theory.length > 1) {
    Lesson.handleLessonAction('next-theory');
    assert.ok(Lesson.renderLesson().includes('ТЕОРИЯ · ШАГ 2'), 'открывается следующий блок, а не вся теория сразу');
  }
});

test('точный перевод засчитывается', () => {
  const ex = upToTranslate();
  const before = xp();

  Lesson.syncTyped(ex.answer);
  Lesson.handleLessonAction('check');

  const html = Lesson.renderLesson();
  assert.ok(html.includes('Верно'), 'ответ признан верным');
  assert.equal(xp() - before, 10, 'полные очки');
});

test('регистр и знаки препинания ошибкой не считаются', () => {
  const ex = upToTranslate();
  const before = xp();

  Lesson.syncTyped(`  ${ex.answer.toUpperCase()}!  `);
  Lesson.handleLessonAction('check');

  assert.ok(Lesson.renderLesson().includes('Верно'));
  assert.equal(xp() - before, 10, 'это тот же самый ответ, а не опечатка');
});

test('опечатка названа опечаткой, а не ошибкой', () => {
  const ex = upToTranslate();
  const before = xp();

  Lesson.syncTyped(ex.answer.slice(0, -1)); // потеряна последняя буква
  Lesson.handleLessonAction('check');

  const html = Lesson.renderLesson();
  assert.ok(html.includes('Почти — опечатка'), 'разбор должен отличать промах пальцем от незнания');
  assert.ok(html.includes(ex.answer), 'и показывать правильное написание');
  assert.ok(!html.includes('Не совсем'), 'но не называть это ошибкой');
  assert.equal(xp() - before, 7, 'очков меньше, чем за точный ответ, но больше, чем за ошибку');
});

test('другое слово опечаткой не считается', () => {
  upToTranslate();
  const before = xp();

  Lesson.syncTyped('zzzz qqqq');
  Lesson.handleLessonAction('check');

  const html = Lesson.renderLesson();
  assert.ok(html.includes('Не совсем'), 'это ошибка, а не опечатка');
  assert.ok(!html.includes('Почти'), '«почти» здесь было бы поблажкой');
  assert.equal(xp() - before, 3);
});

test('пустой ответ ошибкой и остаётся', () => {
  upToTranslate();
  Lesson.syncTyped('');
  Lesson.handleLessonAction('check');

  assert.ok(Lesson.renderLesson().includes('Не совсем'));
});

test('опечатки не занижают оценку урока', () => {
  resetState();
  Lesson.startLesson(LESSON.id);
  Lesson.handleLessonAction('to-exercises');

  for (const ex of TASKS) {
    if (ex.type === 'translate') {
      Lesson.syncTyped(ex.answer.slice(0, -1)); // всюду промахиваемся на букву
      Lesson.handleLessonAction('check');
    } else {
      answerCorrectly(ex);
    }
    Lesson.handleLessonAction('next');
  }

  const saved = loadState().lessons[LESSON.id];
  assert.ok(saved, 'урок засчитан пройденным');
  assert.equal(saved.score, 100, 'материал усвоен — оценка не должна страдать из-за опечаток');
});

test('в «собери предложение» опечаток не бывает: неверный порядок — ошибка', () => {
  const orderIdx = LESSON.exercises.findIndex((e) => e.type === 'order');
  if (orderIdx < 0) return; // в этом уроке такого упражнения нет

  resetState();
  Lesson.startLesson(LESSON.id);
  Lesson.handleLessonAction('to-exercises');
  for (let i = 0; i < orderIdx; i++) {
    answerCorrectly(TASKS[i]);
    Lesson.handleLessonAction('next');
  }

  // Слова те же, но собраны задом наперёд — «почти» тут было бы бессмыслицей:
  // из банка нельзя опечататься, можно только выбрать не тот порядок
  const html = Lesson.renderLesson();
  const bank = [...html.matchAll(/data-choose="(\d+)"/g)].map((m) => Number(m[1]));
  for (const i of [...bank].reverse()) Lesson.handleChoose(String(i));
  Lesson.handleLessonAction('check');

  const after = Lesson.renderLesson();
  assert.ok(!after.includes('Почти'), 'порядок слов — это выбор, а не опечатка');
});

/** Неверная попытка: для выбора — настоящий неверный вариант, а не выдуманный. */
function answerWrong(ex) {
  if (ex.type === 'choice' || ex.type === 'listen') {
    return Lesson.handleAnswerClick(ex.options.find((o) => o !== correctAnswer(ex)));
  }
  if (ex.type !== 'order') Lesson.syncTyped('zzzz qqqq');
  return Lesson.handleLessonAction('check');
}

/** Ошибка до конца: мимо с первой попытки, затем «Показать ответ». */
function failExercise(ex) {
  answerWrong(ex);
  Lesson.handleLessonAction('reveal');
}

function failWholeLesson() {
  resetState();
  Lesson.startLesson(LESSON.id);
  Lesson.handleLessonAction('to-exercises');
  for (const ex of TASKS) {
    failExercise(ex);
    Lesson.handleLessonAction('next');
  }
}

test('первая ошибка даёт подсказку и вторую попытку, а не готовый ответ', () => {
  const ex = upToTranslate();
  Lesson.syncTyped('zzzz qqqq');
  Lesson.handleLessonAction('check');

  const hint = Lesson.renderLesson();
  assert.ok(hint.includes('попробуй ещё раз'), 'сначала — попытка исправить самому');
  assert.ok(hint.includes(letterHint(ex.answer)), 'подсказка — первые буквы, а не ответ');
  assert.ok(!hint.includes('Правильный ответ'), 'ответ пока не раскрыт');
  assert.ok(hint.includes('Показать ответ'), 'но сдаться можно честно');
  assert.equal(Lesson.handleLessonAction('next'), false, 'пропустить задание без ответа нельзя');

  const before = xp();
  Lesson.syncTyped(ex.answer);
  Lesson.handleLessonAction('check');
  const after = Lesson.renderLesson();
  assert.ok(after.includes('Верно со второй попытки'));
  assert.ok(after.includes('вернётся в работе над ошибками'), 'ошибка не пропадает молча');
  assert.equal(xp() - before, 2, 'за исправление — немного очков, без вычетов');
});

test('отвергнутый вариант убирается, а правильный не подсвечивается', () => {
  const lesson = allLessons().find((l) => practiceTask(l.exercises[0]).type === 'choice');
  resetState();
  Lesson.startLesson(lesson.id);
  Lesson.handleLessonAction('to-exercises');
  const ex = lesson.exercises[0];
  const wrong = ex.options.find((o) => o !== ex.answer);

  assert.equal(Lesson.handleAnswerClick(wrong), true);
  const html = Lesson.renderLesson();
  assert.match(html, new RegExp(`class="option wrong" data-answer="${escapeRe(wrong)}" disabled`));
  assert.ok(!html.includes('option correct'), 'правильный вариант не выдан до второй попытки');
  assert.equal(Lesson.handleAnswerClick(wrong), false, 'тот же неверный вариант второй раз не принимается');
});

test('ошибка объяснена: чем плох вариант — в подсказке, правило — после ответа', () => {
  const lesson = allLessons().find((l) => practiceTask(l.exercises[0]).type === 'choice');
  resetState();
  Lesson.startLesson(lesson.id);
  Lesson.handleLessonAction('to-exercises');
  const ex = lesson.exercises[0];
  const wrong = ex.options.find((o) => o !== ex.answer);

  Lesson.handleAnswerClick(wrong);
  const hint = Lesson.renderLesson();
  assert.ok(hint.includes(esc(whyWrong(ex, wrong))), 'подсказка объясняет, чем плох выбранный вариант');
  assert.ok(!hint.includes('Почему так'), 'правило не раскрыто до второй попытки — оно навело бы на ответ');

  Lesson.handleLessonAction('reveal');
  const done = Lesson.renderLesson();
  assert.ok(done.includes('Почему так'));
  assert.ok(done.includes(esc(explanationFor(ex).explain)), 'после ответа — правило, на котором ошибся');
});

test('верный ответ с первой попытки не загромождён объяснением', () => {
  const lesson = allLessons().find((l) => practiceTask(l.exercises[0]).type === 'choice');
  resetState();
  Lesson.startLesson(lesson.id);
  Lesson.handleLessonAction('to-exercises');
  Lesson.handleAnswerClick(lesson.exercises[0].answer);
  assert.ok(!Lesson.renderLesson().includes('Почему так'));
});

test('вторая попытка не поднимает оценку урока', () => {
  resetState();
  Lesson.startLesson(LESSON.id);
  Lesson.handleLessonAction('to-exercises');

  const [first, ...rest] = TASKS;
  answerWrong(first);
  answerCorrectly(first); // исправился со второй попытки
  Lesson.handleLessonAction('next');
  for (const ex of rest) {
    answerCorrectly(ex);
    Lesson.handleLessonAction('next');
  }

  const total = LESSON.exercises.length;
  assert.equal(loadState().lessons[LESSON.id].score, Math.round(((total - 1) / total) * 100), 'в оценку идут только первые попытки');
});

test('разбор ошибок идёт другими заданиями и не меняет оценку урока', () => {
  failWholeLesson();
  const total = LESSON.exercises.length;

  const result = Lesson.renderLesson();
  assert.ok(result.includes('Работа над ошибками'));
  assert.ok(result.includes('Следующий урок пока закрыт'));
  assert.ok(!result.includes('бонус за освоение'), 'нулевой бонус не показываем');
  assert.ok(!result.includes('+0'));

  assert.equal(Lesson.handleLessonAction('repair-mistakes'), true);
  assert.ok(Lesson.renderLesson().includes(`РАБОТА НАД ОШИБКАМИ · 1 ИЗ ${total}`));

  const tasks = LESSON.exercises.map(repairTask);
  assert.ok(tasks.some((task, i) => task.type !== LESSON.exercises[i].type), 'хотя бы часть заданий меняет форму');
  for (const task of tasks) {
    answerCorrectly(task);
    Lesson.handleLessonAction('next');
  }

  const done = Lesson.renderLesson();
  assert.ok(done.includes('Ошибки исправлены'));
  assert.ok(done.includes('Оценка урока не изменилась'));
  const saved = loadState().lessons[LESSON.id];
  assert.equal(saved.score, 0, 'раньше здесь было 100% и «Урок освоен» — за ответы, показанные минуту назад');
  assert.equal(saved.masteredAt, null);

  assert.equal(Lesson.handleLessonAction('retake'), true);
  assert.ok(Lesson.renderLesson().includes(`ПРАКТИКА · 1 ИЗ ${total}`), 'путь к освоению — практика заново');
});

test('неисправленная в разборе ошибка возвращается снова', () => {
  failWholeLesson();
  Lesson.handleLessonAction('repair-mistakes');
  const [first, ...rest] = LESSON.exercises.map(repairTask);
  failExercise(first);
  Lesson.handleLessonAction('next');
  for (const task of rest) {
    answerCorrectly(task);
    Lesson.handleLessonAction('next');
  }

  const done = Lesson.renderLesson();
  assert.ok(done.includes('Часть ошибок осталась'));
  assert.ok(done.includes('Ещё раз разобрать · 1'));
  Lesson.handleLessonAction('repair-mistakes');
  assert.ok(Lesson.renderLesson().includes('РАБОТА НАД ОШИБКАМИ · 1 ИЗ 1'));
});

test('повторное прохождение не начисляет второй бонус за урок', () => {
  const complete = () => {
    Lesson.startLesson(LESSON.id);
    Lesson.handleLessonAction('to-exercises');
    for (const ex of TASKS) {
      answerCorrectly(ex);
      Lesson.handleLessonAction('next');
    }
    Lesson.exitLesson();
  };

  resetState();
  complete();
  const afterFirst = xp();
  complete();
  assert.equal(xp() - afterFirst, LESSON.exercises.length * 10, 'за ответы XP остаётся, бонус +25 выдаётся один раз');
});

test('урок курса ведёт к учителю на ту же тему — только там, где учителя есть', async () => {
  const { registerSection, resetExtensions } = await import('../src/core/extensions.js');
  const pastSimple = allLessons().find((l) => l.unitTitle === 'Past Simple');
  resetState();
  resetExtensions();
  Lesson.startLesson(pastSimple.id);
  assert.ok(!Lesson.renderLesson().includes('ЗАНЯТИЕ С УЧИТЕЛЕМ'), 'на сайте и телефоне учителей нет — и карточки нет');

  registerSection({
    id: 'classroom', icon: '🧑‍🏫', label: 'Учителя', render: () => '',
    lessons: [{ lesson: pastSimple.id, param: 'emma-3', label: 'Поговорить с Эммой', note: 'Вчера и на прошлой неделе' }],
  });
  try {
    const theory = Lesson.renderLesson();
    assert.ok(theory.includes('ЗАНЯТИЕ С УЧИТЕЛЕМ'));
    assert.match(theory, /data-nav="classroom:emma-3">.*Поговорить с Эммой<\/button>/, 'один щелчок — и ты у Эммы');
    assert.ok(theory.includes('Вчера и на прошлой неделе'));

    Lesson.handleLessonAction('to-exercises');
    assert.ok(!Lesson.renderLesson().includes('ЗАНЯТИЕ С УЧИТЕЛЕМ'), 'в упражнениях карточка не отвлекает');
    for (const ex of pastSimple.exercises.map(practiceTask)) {
      answerCorrectly(ex);
      Lesson.handleLessonAction('next');
    }
    assert.ok(Lesson.renderLesson().includes('data-nav="classroom:emma-3"'), 'после практики можно закрепить разговором');
  } finally {
    resetExtensions();
  }
});

/** Доводит урок до задания с этим исходным вопросом; возвращает задание урока. */
function upToPrompt(prompt) {
  const lesson = allLessons().find((l) => l.exercises.some((e) => e.prompt === prompt));
  const tasks = lesson.exercises.map(practiceTask);
  const at = lesson.exercises.findIndex((e) => e.prompt === prompt);
  resetState();
  Lesson.startLesson(lesson.id);
  Lesson.handleLessonAction('to-exercises');
  for (let i = 0; i < at; i++) {
    answerCorrectly(tasks[i]);
    Lesson.handleLessonAction('next');
  }
  return tasks[at];
}

/** Собирает фразу из банка слово за словом. */
function build(sentence) {
  const html = Lesson.renderLesson();
  const bank = [...html.matchAll(/data-choose="(\d+)"[^>]*>([^<]+)</g)].map((m) => ({ index: m[1], word: m[2].trim() }));
  const used = new Set();
  for (const word of sentence.split(' ')) {
    const chip = bank.find((b) => b.word === esc(word) && !used.has(b.index));
    assert.ok(chip, `слова «${word}» нет в банке`);
    used.add(chip.index);
    Lesson.handleChoose(chip.index);
  }
  return Lesson.handleLessonAction('check');
}

test('форму слова набирают сами, и неверная форма — ошибка, а не опечатка', () => {
  const task = upToPrompt('Прошедшее время от «study»');
  assert.equal(task.type, 'type');
  assert.ok(Lesson.renderLesson().includes('важна каждая буква'), 'ученик знает, что опечаток здесь не прощают');

  Lesson.syncTyped('studyed');
  Lesson.handleLessonAction('check');
  const hint = Lesson.renderLesson();
  assert.ok(hint.includes('попробуй ещё раз'), 'studyed на две буквы от ответа, но это ошибка');
  assert.ok(hint.includes(esc(whyWrong(task, 'studyed'))), 'подсказка объясняет именно эту ошибку');

  Lesson.syncTyped('studdied');
  Lesson.handleLessonAction('check');
  assert.ok(Lesson.renderLesson().includes('Не совсем'), 'в форме слова и промах буквой — неверная форма');
});

test('фразу собирают из блоков, ловушка из неверного варианта объяснена', () => {
  const task = upToPrompt('Выбери верное: «Она умеет плавать»');
  assert.equal(task.type, 'order');
  assert.ok(Lesson.renderLesson().includes('cans'), 'слова неверных вариантов лежат в банке');

  build('She can to swim');
  const hint = Lesson.renderLesson();
  assert.ok(hint.includes(esc(whyWrong(task, 'She can to swim'))));
  assert.ok(!hint.includes('начинается со слова'), 'первое слово не подсказываем: в коротких фразах это ответ');

  build('She can swim');
  assert.ok(Lesson.renderLesson().includes('Верно со второй попытки'));
});

test('верная фраза в другой формулировке засчитывается', () => {
  upToPrompt('Как сказать «Если не поторопишься, опоздаешь»?');
  build('If you don’t hurry, you will be late');
  assert.ok(Lesson.renderLesson().includes('Верно! 🎉'));
});
