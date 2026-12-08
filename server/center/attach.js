// Материалы задачи для поручения команде: текст, который уйдёт в Claude вместе с поручением.
// Какие материалы можно отправлять, решает отметка «можно отправлять в Claude» (store.js);
// здесь только собирается текст уже разрешённого материала.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, resolve, sep } from 'node:path';
import { preview, storedDocuments } from './library.js';

/** Сколько знаков одного материала попадает в файл поручения. */
export const MATERIAL_TEXT_LIMIT = 400_000;
const FILE_LIMIT = 32 * 1024 * 1024;
const READABLE = new Set(['.txt', '.md', '.csv', '.tsv', '.json', '.docx', '.xlsx', '.pptx']);

/** Файл содержимого центра по адресу /tools/… — только из папки assets, как его отдаёт сервер. */
export function assetFile(assets, path) {
  if (!assets || typeof path !== 'string' || !path.startsWith('/tools/')) return null;
  const raw = path.slice('/tools/'.length).split(/[?#]/)[0];
  const candidates = [raw];
  try { candidates.push(decodeURIComponent(raw)); } catch { /* адрес без кодирования */ }
  const root = resolve(assets);
  for (const rel of candidates) {
    const parts = rel.split('/');
    if (!rel || parts.some((p) => ['', '.', '..'].includes(p)) || /[\\:\0]/.test(rel)) continue;
    const file = resolve(root, rel);
    if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile() && statSync(file).size <= FILE_LIMIT) return file;
  }
  return null;
}

/** Текст документа: готовая расшифровка рядом с файлом, иначе сам файл, если он текстовый или из Office. */
function documentText(assets, entry) {
  const ready = assetFile(assets, entry.preview);
  const file = ready || assetFile(assets, entry.path);
  if (!file || (!ready && !READABLE.has(extname(file).toLowerCase()))) return '';
  try { return preview(ready ? 'preview.txt' : basename(file), readFileSync(file)).trim(); }
  catch { return ''; }
}

/**
 * Текст материала для поручения: карточка каталога и текст его документов — файлов из папки
 * содержимого и импортированных в центр. Картинки, PDF и прочие файлы в текст не превращаются:
 * их названия перечислены, чтобы команда знала, чего у неё нет. Тренажёры не упоминаются.
 */
export function materialText({ material, assets, db }) {
  const parts = [`# ${material.title}`];
  if (material.summary) parts.push(String(material.summary));
  const docs = [];
  const missing = [];
  for (const entry of Array.isArray(material.library) ? material.library : []) {
    if (!entry || typeof entry !== 'object' || entry.kind === 'app') continue;
    const title = String(entry.title || entry.name || 'Файл').trim();
    const text = entry.kind === 'document' ? documentText(assets, entry) : '';
    if (text) docs.push(`## ${title}${entry.name && entry.name !== title ? ` (${entry.name})` : ''}\n\n${text}`);
    else missing.push(title);
  }
  for (const file of db ? storedDocuments(db, material.id) : []) {
    let text = '';
    try { text = preview(file.name, file.body).trim(); } catch { text = ''; }
    if (text) docs.push(`## ${file.name}\n\n${text}`);
    else missing.push(file.name);
  }
  if (missing.length) parts.push(`Без текста — не приложены: ${missing.join(', ')}.`);
  let text = [...parts, ...docs].join('\n\n');
  if (text.length > MATERIAL_TEXT_LIMIT) text = `${text.slice(0, MATERIAL_TEXT_LIMIT)}\n\n[…текст обрезан]`;
  return { id: material.id, title: String(material.title), text, documents: docs.length };
}
