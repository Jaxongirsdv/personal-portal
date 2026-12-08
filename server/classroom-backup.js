import { BOOKS, getLesson, TEACHERS } from '../src/classroom/course.js';
import { problem } from './classroom-store.js';

export function exportDiary(db) {
  return {
    format: 'personal-portal/classroom', version: 1,
    turns: db.prepare('SELECT id,teacher,lesson,input,mode,status,created,reply,spoken,note,phrase,meaning,error FROM turns ORDER BY seq').all(),
    completed: db.prepare('SELECT lesson,at FROM completed ORDER BY lesson').all(),
    bookmarks: db.prepare('SELECT lesson,book,label FROM bookmarks ORDER BY lesson,book').all(),
    cards: db.prepare('SELECT phrase,meaning,lesson,stage,due,added FROM cards ORDER BY id').all(),
  };
}

const validTime = value => Number.isSafeInteger(value) && value >= 0 && value < 8640000000000000;
const string = (value, max) => typeof value === 'string' && value.length <= max;

export function mergeDiary(db, data) {
  const invalid = () => { throw problem(400, 'Файл не является исправной резервной копией учительской.'); };
  // english-teacher-room — копии отдельной «Учительской», которая жила вне портала 07.12.2026
  if (!['personal-portal/classroom', 'english-teacher-room'].includes(data?.format) || data.version !== 1 ||
      !Array.isArray(data.turns) || !Array.isArray(data.completed) || !Array.isArray(data.cards)) invalid();
  const bookmarks = data.bookmarks ?? [];
  if (!Array.isArray(bookmarks) || bookmarks.some(b => !b || !getLesson(b.lesson) || !Object.hasOwn(BOOKS,b.book) || !string(b.label,140) || !b.label.trim())) invalid();
  // Занятия открыты все и проходятся в любом порядке: пройденные не обязаны идти подряд
  if (new Set(data.completed.map(c => c?.lesson)).size !== data.completed.length) invalid();
  for (const turn of data.turns) {
    if (!turn || !string(turn.id,36) || !/^[0-9a-f-]{36}$/i.test(turn.id) || !Object.hasOwn(TEACHERS,turn.teacher) ||
        !getLesson(turn.lesson) || !string(turn.input,4000) || !turn.input.trim() || !validTime(turn.created) ||
        !['text','voice'].includes(turn.mode) || !['done','pending','failed'].includes(turn.status) ||
        !string(turn.reply,9000) || !string(turn.spoken,1500) || !string(turn.note,320) ||
        !string(turn.phrase,120) || !string(turn.meaning,200) || !string(turn.error,700)) invalid();
  }
  if (data.completed.some(c => !c || !getLesson(c.lesson) || !validTime(c.at))) invalid();
  if (data.cards.some(c => !c || !string(c.phrase,120) || !c.phrase.trim() || !string(c.meaning,200) ||
      !getLesson(c.lesson) || !Number.isInteger(c.stage) || c.stage<0 || c.stage>3 || !validTime(c.due) || !validTime(c.added))) invalid();
  db.exec('BEGIN IMMEDIATE');
  try {
    const insert = db.prepare('INSERT INTO turns(id,teacher,lesson,input,mode,status,created,reply,spoken,note,phrase,meaning,error) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING');
    for (const t of data.turns) insert.run(t.id,t.teacher,t.lesson,t.input,t.mode,t.status==='pending'?'failed':t.status,t.created,t.reply,t.spoken,t.note,t.phrase,t.meaning,t.status==='pending'?'Ответ был прерван. Можно повторить.':t.error);
    const completed = db.prepare('INSERT OR IGNORE INTO completed(lesson,at) VALUES(?,?)');
    for (const c of data.completed) completed.run(c.lesson,c.at);
    const card = db.prepare('INSERT INTO cards(phrase,meaning,lesson,stage,due,added) VALUES(?,?,?,?,?,?) ON CONFLICT(phrase) DO NOTHING');
    for (const c of data.cards) card.run(c.phrase,c.meaning,c.lesson,c.stage,c.due,c.added);
    const mark = db.prepare('INSERT OR IGNORE INTO bookmarks(lesson,book,label) VALUES(?,?,?)');
    for (const b of bookmarks) mark.run(b.lesson,b.book,b.label);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
