/**
 * Один прогресс: занятия с учителями засчитываются в курс, XP и серию.
 *
 * Учителя есть только на компьютере, поэтому проверяется весь путь записи:
 * завершение занятия → прогресс портала → слияние с другим устройством (так
 * отметка приходит на телефон) → урок курса и сводка видят пройденное занятие.
 * Плюс сервер Учительской: он отдаёт время завершения и отличает настоящую
 * попытку ученика от вопроса учителю.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { resetState, loadState, importState, exportState, today, toISODate } = await import('../src/core/storage.js');
const {
  TEACHER_XP, creditTeacherTurn, recordTeacherLesson, importTeacherLessons, listTeacherLessons, teacherLessonFor,
} = await import('../src/core/teacher-progress.js');
const { mergeState } = await import('../src/core/merge.js');
const { englishSummary } = await import('../src/core/english-summary.js');
const { getLesson } = await import('../src/classroom/course.js');
const { ClassroomStore } = await import('../server/classroom-store.js');
const { handleClassroom } = await import('../server/classroom-api.js');

const DAY = 86400000;

test('завершённое занятие засчитывается в курс, XP и серию — один раз', () => {
  resetState();
  const lesson = getLesson(3);
  assert.equal(recordTeacherLesson({ lesson: 3, title: lesson.title, course: lesson.course }), true);
  const s = loadState();
  assert.equal(s.xp, TEACHER_XP.lesson);
  assert.equal(s.history[today()], 1, 'день занятий отмечен');
  assert.equal(s.streak, 1, 'серия началась');
  assert.deepEqual(s.teacherLessons['3'].course, lesson.course);
  // Урок курса знает, что занятие с учителем по его теме пройдено
  assert.equal(teacherLessonFor(lesson.course[0])?.lesson, 3);
  assert.equal(teacherLessonFor('a0-u1-l1'), null);
  // Повтор ничего не добавляет
  assert.equal(recordTeacherLesson({ lesson: 3, title: lesson.title, course: lesson.course }), false);
  assert.equal(loadState().xp, TEACHER_XP.lesson);
  // Мусор не записывается
  assert.equal(recordTeacherLesson({ lesson: 0 }), false);
  assert.equal(recordTeacherLesson({ lesson: 'x' }), false);
  assert.equal(recordTeacherLesson({ lesson: 4, at: 'вчера' }), false);
});

test('ответ учителя на попытку даёт XP и день занятий', () => {
  resetState();
  creditTeacherTurn();
  creditTeacherTurn();
  const s = loadState();
  assert.equal(s.xp, TEACHER_XP.turn * 2);
  assert.equal(s.history[today()], 2);
  assert.equal(s.streak, 1);
});

test('прежние завершения из дневника переносятся со своими датами и без дублей', () => {
  resetState();
  const twoDaysAgo = Date.now() - 2 * DAY;
  const describe = (n) => getLesson(n);
  assert.equal(importTeacherLessons({ 1: twoDaysAgo, 12: Date.now(), 99: 'мусор' }, describe), 2);
  assert.equal(importTeacherLessons({ 1: twoDaysAgo, 12: Date.now() }, describe), 0, 'второй раз ничего не добавляется');
  const s = loadState();
  assert.equal(s.xp, TEACHER_XP.lesson * 2);
  assert.equal(s.history[toISODate(new Date(twoDaysAgo))], 1, 'день прошлого занятия отмечен в истории');
  const list = listTeacherLessons();
  assert.deepEqual(list.map((r) => r.lesson), [12, 1], 'новые сначала');
  assert.deepEqual(list[0].course, [], 'разговорная тема не привязана к урокам курса');
  assert.equal(list[1].title, getLesson(1).title);
});

test('отметка о занятии приходит на телефон и не теряется при слиянии', () => {
  resetState();
  const computer = structuredClone(loadState());
  computer.teacherLessons = {
    3: { at: '2026-12-08T09:00:00.000Z', title: 'Вчера и на прошлой неделе', course: ['a2-u1-l1'] },
    5: { at: '2026-12-08T10:00:00.000Z', title: 'Вопросы и беседа', course: [] },
  };
  const phone = structuredClone(loadState());
  phone.teacherLessons = {
    3: { at: '2026-12-09T09:00:00.000Z', title: 'Вчера и на прошлой неделе', course: ['a2-u1-l1'] },
    77: { at: 'не дата' },
    abc: { at: '2026-12-08T10:00:00.000Z' },
  };
  const merged = mergeState(phone, computer, '2026-12-09');
  assert.deepEqual(Object.keys(merged.teacherLessons).sort(), ['3', '5']);
  assert.equal(merged.teacherLessons['3'].at, '2026-12-08T09:00:00.000Z', 'остаётся более раннее завершение');
  assert.equal(teacherLessonFor('a2-u1-l1', merged)?.lesson, 3);
  // Слияние с самим собой ничего не меняет
  assert.deepEqual(mergeState(merged, merged, '2026-12-09').teacherLessons, merged.teacherLessons);
});

test('занятия с учителями сохраняются в бэкапе и проверяются при восстановлении', () => {
  resetState();
  recordTeacherLesson({ lesson: 2, title: 'Что происходит сейчас', course: ['a2-u2-l1'] });
  const backup = exportState();
  resetState();
  importState(backup);
  assert.equal(loadState().teacherLessons['2'].title, 'Что происходит сейчас');
  const broken = JSON.parse(backup);
  broken.teacherLessons['2'].at = 42;
  assert.throws(() => importState(JSON.stringify(broken)));
});

test('сводка для команды называет пройденные занятия с учителями', () => {
  resetState();
  assert.ok(!englishSummary().includes('Занятия с учителями'), 'пустой строки нет');
  recordTeacherLesson({ lesson: 1, title: 'Мой обычный день', course: ['a1-u1-l1'] });
  assert.match(englishSummary(), /Занятия с учителями: пройдено 1, последние — «Мой обычный день»/);
});

test('дневник Учительской отдаёт время завершения занятия', () => {
  const db = new ClassroomStore(':memory:');
  try {
    const id = randomUUID();
    const run = db.begin({ id, teacher: 'anna', lesson: 2, input: 'I am reading now.', mode: 'text' });
    db.finish(id, run.lease, { reply: 'Верно.', note: 'Ученик верно построил Present Continuous.' });
    const before = Date.now();
    const progress = db.complete(2);
    assert.deepEqual(progress.completed, [2]);
    assert.ok(progress.completedAt[2] >= before, 'время завершения записано');
    assert.deepEqual(Object.keys(db.snapshot('anna', 2).completedAt), ['2']);
  } finally { db.close(); }
});

test('сервер отличает настоящую попытку от вопроса: только попытка идёт в XP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'teacher-progress-'));
  let note = 'Ученик назвал время подъёма без ошибок.';
  const handle = handleClassroom({
    dir,
    askEnglish: async () => ({ reply: 'Good! What time do you have breakfast?', spoken: '', note, phrase: '', meaning: '' }),
    engineName: async () => 'mock',
    json: (res, code, data) => { res.code = code; res.data = data; },
    readJson: async (req) => ({ value: req.body }),
  });
  const send = async (input) => {
    const res = { setHeader() {} };
    await handle(
      { method: 'POST', body: { id: randomUUID(), teacher: 'emma', lesson: 1, input, mode: 'text', due: [] } },
      res,
      new URL('http://localhost/api/classroom/message'),
    );
    return res;
  };
  try {
    const attempt = await send('I usually get up at seven.');
    assert.equal(attempt.code, 200);
    assert.deepEqual(attempt.data, { status: 'done', attempt: true });
    note = '';
    const question = await send('Can you give me an example?');
    assert.deepEqual(question.data, { status: 'done', attempt: false });
  } finally {
    // База дневника остаётся открытой до конца процесса: на Windows папку тогда не удалить
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* временная папка */ }
  }
});
