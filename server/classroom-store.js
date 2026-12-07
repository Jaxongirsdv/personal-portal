import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { BOOKS, getLesson, LESSONS, TEACHERS } from '../src/classroom/course.js';

export function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

const afterDays = (time, days) => {
  const date = new Date(time);
  date.setDate(date.getDate() + days);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};
const fields = 'id,teacher,lesson,input,mode,status,reply,spoken,note,phrase,meaning,error,created';
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export class ClassroomStore {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS turns (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
        teacher TEXT NOT NULL, lesson INTEGER NOT NULL, input TEXT NOT NULL, mode TEXT NOT NULL,
        status TEXT NOT NULL, lease TEXT, expires INTEGER, created INTEGER NOT NULL,
        reply TEXT DEFAULT '', spoken TEXT DEFAULT '', note TEXT DEFAULT '',
        phrase TEXT DEFAULT '', meaning TEXT DEFAULT '', error TEXT DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS thread ON turns(teacher,lesson,seq);
      CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON turns(teacher) WHERE status='pending';
      CREATE TABLE IF NOT EXISTS completed (lesson INTEGER PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS bookmarks (lesson INTEGER NOT NULL, book TEXT NOT NULL, label TEXT NOT NULL,
        PRIMARY KEY(lesson,book));
      CREATE TABLE IF NOT EXISTS cards (id INTEGER PRIMARY KEY, phrase TEXT COLLATE NOCASE UNIQUE NOT NULL,
        meaning TEXT NOT NULL, lesson INTEGER NOT NULL, stage INTEGER NOT NULL DEFAULT 0,
        due INTEGER NOT NULL, added INTEGER NOT NULL);
    `);
  }

  progress() {
    const completed = this.db.prepare('SELECT lesson FROM completed ORDER BY lesson').all().map(row => row.lesson);
    const next = LESSONS.find(lesson => !completed.includes(lesson.id));
    return { current: next?.id ?? LESSONS.length, finished: !next, completed };
  }

  expire(now = Date.now()) {
    this.db.prepare("UPDATE turns SET status='failed',error=?,lease=NULL WHERE status='pending' AND expires<?")
      .run('Ответ прервался. Можно повторить эту же реплику.', now);
  }

  snapshot(teacher, lesson) {
    this.expire();
    const progress = this.progress();
    if (!Object.hasOwn(TEACHERS, teacher) || !getLesson(lesson)) throw problem(400, 'Неизвестный учитель или урок.');
    const turns = this.db.prepare(`SELECT ${fields} FROM turns WHERE teacher=? AND lesson=? ORDER BY seq`).all(teacher, lesson);
    const journal = this.db.prepare("SELECT teacher,lesson,note FROM turns WHERE status='done' AND note<>'' ORDER BY seq DESC LIMIT 12").all();
    const cards = this.db.prepare('SELECT * FROM cards ORDER BY due,id').all();
    const canComplete = !!this.db.prepare("SELECT 1 FROM turns WHERE lesson=? AND teacher<>'curator' AND status='done'").get(lesson)
      && !this.db.prepare("SELECT 1 FROM turns WHERE lesson=? AND status='pending'").get(lesson);
    const bookmarks = Object.fromEntries(this.db.prepare('SELECT book,label FROM bookmarks WHERE lesson=?').all(lesson).map(row => [row.book,row.label]));
    return { ...progress, teacher, lesson, turns, journal, cards, canComplete, bookmarks };
  }

  begin({ id, teacher, lesson, input, mode = 'text' }, now = Date.now()) {
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id) || !Object.hasOwn(TEACHERS, teacher) || !getLesson(lesson) ||
        typeof input !== 'string' || !input.trim() || input.length > 4000 || !['text', 'voice'].includes(mode)) {
      throw problem(400, 'Проверь номер урока, преподавателя и текст реплики (до 4000 символов).');
    }
    const text = input.trim();
    return transaction(this.db, () => {
      this.expire(now);
      const old = this.db.prepare('SELECT * FROM turns WHERE id=?').get(id);
      if (old && (old.teacher !== teacher || old.lesson !== lesson || old.input !== text || old.mode !== mode)) throw problem(409, 'Идентификатор занят другой репликой.');
      if (old && old.status !== 'failed') return { cached: true, status: old.status };
      if (lesson > this.progress().current) throw problem(409, 'Сначала заверши текущий урок.');
      if (this.db.prepare("SELECT 1 FROM turns WHERE teacher=? AND status='pending'").get(teacher)) throw problem(409, 'Этот учитель ещё отвечает.');
      const lease = randomUUID();
      const expires = now + 155000;
      if (old) this.db.prepare("UPDATE turns SET status='pending',error='',lease=?,expires=? WHERE id=?").run(lease, expires, id);
      else this.db.prepare("INSERT INTO turns(id,teacher,lesson,input,mode,status,lease,expires,created) VALUES(?,?,?,?,?,'pending',?,?,?)")
        .run(id, teacher, lesson, text, mode, lease, expires, now);
      return { cached: false, lease };
    });
  }

  history(teacher, id) {
    // Контекст диалога включает прежние занятия именно с этим преподавателем.
    return this.db.prepare("SELECT lesson,input,reply FROM turns WHERE teacher=? AND id<>? AND status='done' ORDER BY seq DESC LIMIT 12")
      .all(teacher, id).reverse().map(r => ({ lesson:r.lesson, input:clean(r.input, 900), reply:clean(r.reply, 1400) }));
  }

  finish(id, lease, answer) {
    const reply = clean(answer.reply, 9000);
    if (!reply) throw problem(502, 'Учитель прислал пустой ответ. Повтори реплику.');
    this.db.prepare("UPDATE turns SET status='done',reply=?,spoken=?,note=?,phrase=?,meaning=?,error='',lease=NULL,expires=NULL WHERE id=? AND lease=?")
      .run(reply, clean(answer.spoken, 1500), clean(answer.note, 320), clean(answer.phrase, 120), clean(answer.meaning, 200), id, lease);
  }

  fail(id, lease, message) {
    this.db.prepare("UPDATE turns SET status='failed',error=?,lease=NULL,expires=NULL WHERE id=? AND lease=?").run(clean(message, 700), id, lease);
  }

  complete(lesson) {
    if (!getLesson(lesson)) throw problem(400, 'Такого урока нет.');
    return transaction(this.db, () => {
      this.expire();
      const progress = this.progress();
      if (progress.completed.includes(lesson)) return progress;
      if (lesson !== progress.current) throw problem(409, 'Можно завершить текущий урок.');
      if (this.db.prepare("SELECT 1 FROM turns WHERE lesson=? AND status='pending'").get(lesson)) throw problem(409, 'Дождись ответа преподавателя.');
      if (!this.db.prepare("SELECT 1 FROM turns WHERE lesson=? AND teacher<>'curator' AND status='done'").get(lesson)) throw problem(409, 'Сначала выполни хотя бы одно задание с преподавателем.');
      this.db.prepare('INSERT INTO completed(lesson,at) VALUES(?,?)').run(lesson, Date.now());
      return this.progress();
    });
  }

  setBookmark(lesson, book, label) {
    if (!getLesson(lesson) || !Object.hasOwn(BOOKS,book) || typeof label !== 'string' || label.length > 140)
      throw problem(400, 'Выбери книгу и укажи место в уроке (до 140 символов).');
    if (lesson > this.progress().current) throw problem(409, 'Закладка появится, когда откроется этот урок.');
    const text = label.trim();
    if (!text) this.db.prepare('DELETE FROM bookmarks WHERE lesson=? AND book=?').run(lesson,book);
    else this.db.prepare('INSERT INTO bookmarks(lesson,book,label) VALUES(?,?,?) ON CONFLICT(lesson,book) DO UPDATE SET label=excluded.label')
      .run(lesson,book,text);
  }

  addCard(id, now = Date.now()) {
    if (typeof id !== 'string') throw problem(400, 'Выбери фразу преподавателя.');
    const t = this.db.prepare("SELECT lesson,phrase,meaning FROM turns WHERE id=? AND status='done'").get(id);
    if (!t?.phrase || !t.meaning) throw problem(400, 'В ответе нет фразы для повторения.');
    this.db.prepare('INSERT INTO cards(phrase,meaning,lesson,due,added) VALUES(?,?,?,?,?) ON CONFLICT(phrase) DO NOTHING')
      .run(t.phrase,t.meaning,t.lesson,afterDays(now,1),now);
  }

  review(id, remembered, now = Date.now()) {
    if (!Number.isSafeInteger(id) || typeof remembered !== 'boolean') throw problem(400, 'Неверная карточка или результат.');
    return transaction(this.db, () => {
      const card = this.db.prepare('SELECT * FROM cards WHERE id=?').get(id);
      if (!card) throw problem(404, 'Карточка не найдена.');
      if (card.due > now || card.stage >= 3) return;
      const stage = remembered ? card.stage + 1 : 0;
      const due = afterDays(now, [1, 6, 23, 0][stage]);
      this.db.prepare('UPDATE cards SET stage=?,due=? WHERE id=?').run(stage,due,id);
    });
  }
  close() { this.db.close(); }
}
