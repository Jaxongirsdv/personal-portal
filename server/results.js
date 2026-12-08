// Итог в карточку: отчёт и файлы команды становятся результатом задачи, а директор
// предлагает следующий шаг — ученик (заказчик) подтверждает его в карточке.
//
// Полный отчёт остаётся в поручении (server/projects/<id>.json) вместе с файлами. В карточку
// задачи попадает то, что нужно увидеть и через неделю: короткий итог, на чём он основан
// (источники, приложенные материалы, файлы) и что дальше.

import { titleFromProject } from './assignments.js';

/** Пределы записи в карточке: короткий итог, а не копия отчёта. */
export const TEAM_LIMITS = { brief: 3000, next: 1000, files: 40, materials: 12, material: 240 };
export const NEXT_STEP_HEADING = 'Следующий шаг';

// «## Следующий шаг» — можно с двоеточием и значком перед словами
const NEXT_HEADING = /^(#{1,4})\s+(?:[^\p{L}\p{N}\s]+\s+)?следующий шаг\s*[:.]?\s*$/iu;
const ANY_HEADING = /^(#{1,6})\s/;

function clip(text, limit) {
  const clean = text.trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1).trimEnd()}…` : clean;
}

/** Предложенный следующий шаг: текст раздела «## Следующий шаг» без разметки, или ''. */
export function nextStepOf(text) {
  if (typeof text !== 'string') return '';
  const lines = text.split(/\r?\n/);
  let start = -1;
  let level = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = NEXT_HEADING.exec(lines[i].trim());
    if (m) { start = i; level = m[1].length; break; }
  }
  if (start < 0) return '';
  const body = [];
  for (let i = start + 1; i < lines.length; i++) {
    const h = ANY_HEADING.exec(lines[i].trim());
    if (h && h[1].length <= level) break;
    body.push(lines[i]);
  }
  const step = body.join('\n')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\n{2,}/g, '\n');
  return clip(step, TEAM_LIMITS.next);
}

/**
 * Короткий итог для карточки: резюме между заголовком и первым разделом.
 * Если разделов нет (быстрый режим), — начало ответа.
 */
export function briefOf(text) {
  if (typeof text !== 'string' || !text.trim()) return '';
  const lines = text.split(/\r?\n/);
  const out = [];
  let started = false;
  for (const line of lines) {
    const t = line.trim();
    if (!started && /^#\s+\S/.test(t)) { started = true; continue; }
    if (ANY_HEADING.test(t) && !/^#\s/.test(t)) {
      if (out.join('').trim()) break;
      continue;
    }
    started = true;
    out.push(line);
  }
  const brief = out.join('\n').replace(/\n{3,}/g, '\n\n');
  // Нет текста кроме заголовков — показываем их как обычный текст, без решёток
  return clip(brief.trim() ? brief : text.replace(/^\s*#{1,6}\s+/gm, ''), TEAM_LIMITS.brief);
}

/** Сколько разных ссылок в отчёте: на столько источников опирается итог. */
export function sourcesOf(text) {
  if (typeof text !== 'string') return 0;
  const links = (text.match(/https?:\/\/[^\s)\]>"'«»]+/g) || []).map((url) => url.replace(/[.,;:!?]+$/, ''));
  return new Set(links).size;
}

/**
 * Запись для карточки задачи из готового поручения. files — список файлов папки поручения;
 * приложенные материалы (materials/) — это вход, а не результат, поэтому в файлы не попадают.
 */
export function teamResult(project, files = []) {
  const text = typeof project?.result === 'string' ? project.result : '';
  const step = nextStepOf(text);
  return {
    id: project.id,
    tool: 'team',
    project: project.id,
    // Как у задачи: заголовок итога без разметки, иначе первая фраза поручения
    title: titleFromProject({ result: text, task: project.task }),
    text: briefOf(text),
    mode: typeof project.mode === 'string' ? project.mode : 'standard',
    files: files.map((f) => f.name).filter((name) => !name.startsWith('materials/') && name.length <= 300).slice(0, TEAM_LIMITS.files),
    materials: (project.materials || []).map((m) => clip(String(m.title || ''), TEAM_LIMITS.material)).filter(Boolean).slice(0, TEAM_LIMITS.materials),
    sources: sourcesOf(text),
    next: step ? { text: step, state: 'proposed' } : null,
  };
}
