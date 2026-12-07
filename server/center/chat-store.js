// Разговоры личного ИИ-чата (модуль personal-ai). Формат базы assistant.db прежнего центра сохранён.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

export const NEW_TITLE = 'Новый чат';
// Так называла новые чаты прежняя версия — такие тоже получают заголовок по первому сообщению
const UNTITLED = [NEW_TITLE, 'New chat'];
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');

export class ChatStore {
  constructor(file) {
    this.db = new DatabaseSync(file, { timeout: 10000 });
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS messages_conversation_id_id ON messages(conversation_id, id);`);
  }

  close() { this.db.close(); }

  create(title = NEW_TITLE) {
    const id = randomUUID();
    const at = now();
    this.db.prepare('INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, title, at, at);
    return id;
  }

  list() {
    return this.db.prepare('SELECT id, title, created_at, updated_at FROM conversations ORDER BY updated_at DESC, rowid DESC').all()
      .map((r) => ({ ...r }));
  }

  has(id) { return Boolean(this.db.prepare('SELECT 1 FROM conversations WHERE id = ?').get(id)); }

  messages(id) {
    return this.db.prepare('SELECT role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY id').all(id)
      .map((r) => ({ ...r }));
  }

  /** Вопрос и ответ записываются вместе: в истории не остаётся вопроса без ответа. */
  addExchange(id, question, reply) {
    const at = now();
    let title = question.trim().replace(/[\r\n]/g, ' ');
    if (title.length > 48) title = `${title.slice(0, 45).trimEnd()}...`;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const insert = this.db.prepare('INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)');
      insert.run(id, 'user', question, at);
      insert.run(id, 'assistant', reply, at);
      this.db.prepare(`UPDATE conversations SET title = CASE WHEN title IN (${UNTITLED.map(() => '?').join(',')}) THEN ? ELSE title END,
        updated_at = ? WHERE id = ?`).run(...UNTITLED, title, at, id);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
}
