// Импортированные файлы «Рабочего центра»: копия лежит в SQLite вместе с метаданными.
// Перенесено из library-хранилища прежнего центра на Python (libstore.py).
import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { readZip } from './zip.js';

export const MAX_FILE = 64 * 1024 * 1024;
const PREVIEW_LIMIT = 1024 * 1024;
const XML_LIMIT = 12 * 1024 * 1024;

export function initLibrary(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS library_files (
    material TEXT NOT NULL, digest TEXT NOT NULL, name TEXT NOT NULL, body BLOB NOT NULL,
    PRIMARY KEY(material, digest, name))`);
}

export const sha256 = (body) => createHash('sha256').update(body).digest('hex');

export function validName(name) {
  return typeof name === 'string' && name.trim() !== '' && name.length <= 240 &&
    !/[\\/\x00-\x1f\x7f]/.test(name) && name !== '.' && name !== '..';
}

/** Добавляет файл; 1 — добавлен, 0 — такой уже есть. */
export function putFile(db, material, name, body) {
  if (!validName(name)) throw new Error('Недопустимое имя файла.');
  if (!body?.length || body.length > MAX_FILE) throw new Error('Выберите непустой файл до 64 МБ.');
  const r = db.prepare('INSERT OR IGNORE INTO library_files VALUES (?,?,?,?)').run(material, sha256(body), name, body);
  return Number(r.changes);
}

export const filePath = (material, digest, name) => `/api/library/${material}/${digest}/${encodeURIComponent(name)}`;

export function kind(name) {
  const ext = extname(name).toLowerCase();
  if (['.txt', '.md', '.csv', '.json', '.xlsx', '.docx', '.pptx'].includes(ext)) return 'document';
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.wav', '.mp3'].includes(ext)) return 'media';
  return 'file';
}

export function entries(db, material) {
  return db.prepare('SELECT name, digest, length(body) AS size FROM library_files WHERE material=? ORDER BY name, digest')
    .all(material)
    .map((r) => ({ title: r.name, size: r.size, path: filePath(material, r.digest, r.name), kind: kind(r.name) }));
}

/** Импортированные документы материала вместе с содержимым — для текста поручения команде. */
export function storedDocuments(db, material) {
  return db.prepare('SELECT name, body FROM library_files WHERE material=? ORDER BY name, digest').all(material)
    .filter((r) => kind(r.name) === 'document')
    .map((r) => ({ name: r.name, body: Buffer.from(r.body) }));
}

export function getFile(db, material, digest, name) {
  const row = db.prepare('SELECT body FROM library_files WHERE material=? AND digest=? AND name=?').get(material, digest, name);
  return row ? Buffer.from(row.body) : null;
}

export function exportFiles(db) {
  return db.prepare('SELECT material, name, digest, body FROM library_files ORDER BY material, name, digest').all()
    .map((r) => ({ material: r.material, name: r.name, sha256: r.digest, data: Buffer.from(r.body).toString('base64') }));
}

export function restoreFiles(db, files, validIds) {
  if (!Array.isArray(files)) throw new Error('В копии отсутствует список файлов.');
  let count = 0;
  for (const f of files) {
    if (!f || typeof f !== 'object' || typeof f.material !== 'string' || !validIds.has(f.material)) {
      throw new Error('Неизвестный материал в резервной копии.');
    }
    if (typeof f.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.data)) {
      throw new Error('Не удалось прочитать файл из резервной копии.');
    }
    const body = Buffer.from(f.data, 'base64');
    if (sha256(body) !== f.sha256) throw new Error('Контрольная сумма файла не совпадает.');
    count += putFile(db, f.material, f.name, body);
  }
  return count;
}

const decodeXml = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  const named = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e.toLowerCase()];
  if (named) return named;
  const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return Number.isFinite(code) ? String.fromCodePoint(code) : m;
});
// Текст всех <*:t>…</*:t> внутри фрагмента — так Word, Excel и PowerPoint хранят строки
const texts = (xml) => [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => decodeXml(m[1])).join('');
const blocks = (xml, tag) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:\\w+:)?${tag}>`, 'g'))].map((m) => m[0]);

/** Текст документа для предпросмотра. Оригинал всегда можно скачать как есть. */
export function preview(name, body) {
  const ext = extname(name).toLowerCase();
  if (!['.docx', '.xlsx', '.pptx'].includes(ext)) {
    const head = body.subarray(0, PREVIEW_LIMIT);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(head).replace(/^﻿/, ''); }
    catch { /* не UTF-8 */ }
    try { return new TextDecoder('windows-1251', { fatal: true }).decode(head); }
    catch { return 'Оригинал можно скачать.'; }
  }
  const zip = readZip(body);
  const xml = (path) => {
    if (zip.size(path) > XML_LIMIT) throw new Error('Для этого документа доступна загрузка оригинала.');
    return zip.read(path).toString('utf8');
  };
  let rows = [];
  if (ext === '.docx') {
    rows = blocks(xml('word/document.xml'), 'p').map(texts);
  } else if (ext === '.pptx') {
    const slides = zip.names().filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => Number(a.match(/(\d+)\.xml/)[1]) - Number(b.match(/(\d+)\.xml/)[1]));
    slides.forEach((p, i) => {
      rows.push(`\nСлайд ${i + 1}`);
      rows.push(...blocks(xml(p), 'p').map(texts));
    });
  } else {
    const shared = zip.has('xl/sharedStrings.xml') ? blocks(xml('xl/sharedStrings.xml'), 'si').map(texts) : [];
    const rels = new Map([...xml('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
      const id = m[0].match(/\bId="([^"]*)"/)?.[1];
      const target = m[0].match(/\bTarget="([^"]*)"/)?.[1] || '';
      return [id, target];
    }));
    for (const sheet of xml('xl/workbook.xml').matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
      const rid = sheet[0].match(/\br:id="([^"]*)"/)?.[1] || sheet[0].match(/\b\w+:id="([^"]*)"/)?.[1] || '';
      const target = rels.get(rid) || '';
      const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
      if (!zip.has(path)) continue;
      rows.push(`\n${decodeXml(sheet[0].match(/\bname="([^"]*)"/)?.[1] || 'Лист')}`);
      for (const row of blocks(xml(path), 'row')) {
        const fields = [];
        for (const cell of row.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
          const type = cell[1].match(/\bt="([^"]*)"/)?.[1];
          const inner = cell[2] || '';
          let val = decodeXml(inner.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] || '');
          if (type === 's' && /^\d+$/.test(val) && Number(val) < shared.length) val = shared[Number(val)];
          else if (type === 'inlineStr') val = texts(inner);
          if (val) fields.push(val);
        }
        if (fields.length) rows.push(fields.join('  |  '));
      }
    }
  }
  return rows.filter(Boolean).join('\n').replace(/^\n+/, '').slice(0, PREVIEW_LIMIT);
}
