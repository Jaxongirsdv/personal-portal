// Задача — главное: каждое поручение команды принадлежит задаче офиса.
//
// Поручение (server/projects/<id>.json) хранит номер своей задачи в поле taskId. Поручение,
// данное из карточки задачи, получает её номер; данное во вкладке «Команда» — новую задачу.
// Прежние поручения, у которых задачи ещё нет, становятся задачами один раз при запуске
// сервера: повтор упавшего поручения с тем же текстом — та же задача, отчёт остаётся в поручении.

const TITLE_MAX = 120;
const NOTE_MAX = 20000; // предел текстового поля задачи

/** Обрезает по границе слова, чтобы название не обрывалось посреди слова. */
function clip(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:—-]+$/, '')}…`;
}

/** Строка без разметки Markdown, которая мешала бы в названии. */
const plain = (line) => line.replace(/^#+\s*/, '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();

/** Цитата, начатая в первой строке и не закрытая в ней, в название не идёт: «…тон: «Добрый день!» → «…тон». */
function withoutOpenQuote(text) {
  const open = text.lastIndexOf('«');
  if (open < 0 || text.indexOf('»', open) > 0) return text;
  const before = text.slice(0, open).replace(/[\s,;:—-]+$/, '');
  return before.length >= 12 ? before : text;
}

/** Название задачи из текста поручения: первая фраза первой строки. */
export function titleFromBrief(brief) {
  const line = String(brief || '').split(/\r?\n/).map(plain).find(Boolean) || 'Поручение команды';
  const sentence = /^(.{12,}?[.!?])(\s|$)/.exec(line);
  return clip(withoutOpenQuote(sentence ? sentence[1] : line), TITLE_MAX);
}

/** Название задачи готового поручения: заголовок итога директора, иначе — из текста поручения. */
export function titleFromProject(project) {
  const heading = String(project.result || '').split(/\r?\n/).find((line) => /^#\s+\S/.test(line));
  return heading ? clip(plain(heading), TITLE_MAX) : titleFromBrief(project.task);
}

/** Новая задача для поручения, данного без карточки: команда уже работает. */
export function taskFromBrief(brief) {
  return { title: titleFromBrief(brief), status: 'В работе', question: String(brief).slice(0, NOTE_MAX) };
}

/** Когда поручение работало последний раз (мс): для готового — когда команда закончила. */
export function lastActivity(project) {
  const times = (project.messages || []).map((m) => m.endedAt || m.startedAt || 0);
  return Math.max(project.createdAt || 0, ...times);
}

/**
 * Задачи для поручений без задачи: [{ task, projects }]. Поручения с одинаковым текстом —
 * одна задача (упавшее и его повтор). Задача выполнена, если хотя бы одно поручение готово.
 * Номер задачи — по первому поручению, поэтому повторный запуск находит ту же задачу.
 */
export function planAdoption(projects) {
  const groups = new Map();
  for (const project of projects) {
    if (!project || project.taskId) continue;
    const key = String(project.task || '').trim();
    groups.set(key, [...(groups.get(key) || []), project]);
  }
  return [...groups.values()].map((group) => {
    group.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const done = group.filter((p) => p.status === 'done');
    const main = done.at(-1) || group.at(-1);
    return {
      projects: group,
      task: {
        id: `office-${group[0].id}`,
        title: titleFromProject(main),
        status: done.length ? 'Готово' : 'Открыта',
        question: String(main.task || '').trim().slice(0, NOTE_MAX),
        updated_at: new Date(Math.max(...group.map(lastActivity))).toISOString(),
      },
    };
  });
}
