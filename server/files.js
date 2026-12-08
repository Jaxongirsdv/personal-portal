// Файлы проекта: то, что агенты сохранили в папку projects/<id>/.

import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';

/** Все файлы папки (с подпапками), пути через «/». */
export function listFiles(dir, base = '') {
  let out = [];
  let entries;
  try { entries = readdirSync(join(dir, base), { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name === '__pycache__') continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out = out.concat(listFiles(dir, rel));
    else if (e.isFile()) out.push({ name: rel, size: statSync(join(dir, rel)).size });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

const TEXT = new Set(['.csv', '.tsv', '.txt', '.md', '.py', '.json']);
const size = (n) => (n < 1024 ? `${n} Б` : `${(n / 1024).toFixed(1).replace('.', ',')} КБ`);

/**
 * Список файлов с началом текстовых файлов — чтобы агенты видели расчёты коллег.
 * Материалы клиента (materials/) сюда не входят: их текст идёт в задание отдельно.
 */
export function filesDigest(dir, maxTotal = 12000) {
  let out = '';
  let budget = maxTotal;
  for (const f of listFiles(dir)) {
    if (f.name.startsWith('materials/')) continue;
    out += `- ${f.name} (${size(f.size)})\n`;
    if (!TEXT.has(extname(f.name).toLowerCase()) || budget <= 0) continue;
    let lines;
    try { lines = readFileSync(join(dir, f.name), 'utf8').replace(/^﻿/, '').split(/\r?\n/); } catch { continue; }
    const head = lines.slice(0, 40).join('\n').slice(0, Math.min(3000, budget));
    budget -= head.length;
    out += '```\n' + head + (lines.length > 40 ? '\n…' : '') + '\n```\n';
  }
  return out;
}
