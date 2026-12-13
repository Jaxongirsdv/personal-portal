/**
 * «Быстрая проверка памяти» в теории урока.
 *
 * Раньше шаг теории N спрашивал N-й вопрос практики, не глядя, о чём шаг:
 * название буквы W — до таблицы алфавита, звук /θ/ — до таблицы звуков.
 * Больше половины вопросов (110 из 209) приходили раньше материала,
 * ещё 26 — на том же экране, где ответ виден. А потом практика задавала
 * те же вопросы дословно, и оценка урока отчасти мерила память на ответ,
 * показанный пару минут назад.
 *
 * Теперь проверка строится из таблиц теории — из того, что ученик уже
 * прочитал, — и только из таблиц прошлых шагов: таблица ушла с экрана,
 * ответ надо вспомнить, а не прочитать. Вопросы практики здесь не
 * используются, поэтому практика их не повторяет.
 *
 *   таблица «Окончание глагола | Что делаем | Пример»
 *   → Окончание глагола «согласная + y» — что делаем?
 *     Ответ: y → ied · Пример: study → studied
 */

/**
 * Таблицы-противопоставления: колонки — две категории, строки — примеры
 * каждой. Пара «подсказка → ответ» здесь бессмысленна: «always, usually»
 * ничего не говорит о «now». Зато можно спросить, к какой категории
 * относится пример: «I saw him yesterday.» — Past Simple или Present Perfect?
 * Значение — номера колонок-категорий.
 */
const CONTRAST = {
  'Present Simple | Present Continuous': [0, 1],
  'Маркеры Simple | Маркеры Continuous': [0, 1],
  'Past Simple | Present Perfect': [0, 1],
  'Только Past Simple | Только Present Perfect': [0, 1],
  'Хорошо | Плохо': [0, 1],
  'Правильно | Неправильно': [0, 1],
  'Present Perfect | Present Perfect Continuous': [0, 1],
  // Первая колонка — описание, категории — типы
  'Реальность | 1-й тип | 2-й тип': [1, 2],
};

/**
 * Таблицы, из которых честного вопроса не выходит: в ячейке уже есть
 * ответ («make a decision» — make или do?) или обе колонки — готовые пары.
 */
const SKIP = new Set([
  'for (сколько) | since (с какого момента)',
  'make (создавать) | do (выполнять)',
  'Что было раньше | Что было потом',
  'Было | Стало',
]);

/** Таблицы, где подсказка и ответ — не первые две колонки. */
const COLUMNS = {
  'Время | Актив | Пассив': { cue: 1, answer: 2 },
  'Русский | Дословно (неверно) | Правильно': { cue: 0, answer: 2 },
  'Правильно | Неправильно | По-русски': { cue: 2, answer: 0 },
};

const EMPTY = /^\s*(?:—|-)?\s*$/;

/** «Хорошо» → «хорошо», но «Present Simple» остаётся как есть. */
function inSentence(title) {
  return /^[А-ЯЁ][а-яё]/.test(title) ? title[0].toLowerCase() + title.slice(1) : title;
}

/** ««I saw him yesterday.» — Past Simple или Present Perfect?» */
function contrastCards(block, classes) {
  return block.rows.flatMap((row, i) => {
    // Из строки — один пример: второй ученик увидит в ответе как пару,
    // и вопрос о нём был бы уже решён. Категории чередуем по строкам
    const filled = classes.filter((col) => !EMPTY.test(row[col] || ''));
    if (!filled.length) return [];
    const col = filled.includes(classes[i % classes.length]) ? classes[i % classes.length] : filled[0];
    return [{
      prompt: `«${row[col]}» — ${classes.map((c) => inSentence(block.head[c])).join(' или ')}?`,
      answer: block.head[col],
      // В ответе — пара из соседней категории: противопоставление и есть урок
      extra: filled.filter((c) => c !== col).map((c) => `${block.head[c]}: ${row[c]}`),
    }];
  });
}

/**
 * Вопросы из одной таблицы: по одному на строку, в противопоставлении —
 * по одному на пример. Таблица из двух пар колонок
 * («Буква | Название | Буква | Название») читается как две таблицы.
 */
export function tableCards(block) {
  const key = block.head.join(' | ');
  if (SKIP.has(key)) return [];
  if (CONTRAST[key]) return contrastCards(block, CONTRAST[key]);
  const [h0, h1, h2, h3] = block.head;
  const paired = block.head.length === 4 && h0 === h2 && h1 === h3;
  const rows = paired
    ? block.rows.flatMap((row) => [row.slice(0, 2), row.slice(2, 4)])
    : block.rows;
  const head = paired ? block.head.slice(0, 2) : block.head;
  const { cue, answer } = COLUMNS[key] || { cue: 0, answer: 1 };

  // Строки с одинаковой подсказкой («Тип 0» — и закон природы, и привычка)
  // дают один вопрос со всеми ответами: иначе верный ответ был бы «не тот»
  const byCue = new Map();
  for (const row of rows) {
    if (EMPTY.test(row[cue] || '') || EMPTY.test(row[answer] || '')) continue;
    if (!byCue.has(row[cue])) byCue.set(row[cue], []);
    byCue.get(row[cue]).push(row);
  }
  const cueHead = head[cue].trim();
  return [...byCue].map(([value, group]) => ({
    prompt: `${cueHead ? `${cueHead} ` : ''}«${value}» — ${head[answer].trim().toLowerCase()}?`,
    answer: group.map((row) => row[answer]).join(' / '),
    extra: group.flatMap((row) => head
      .map((title, i) => (i !== cue && i !== answer && !EMPTY.test(row[i] || '') ? `${title}: ${row[i]}` : null))
      .filter(Boolean)),
  }));
}

/**
 * План проверок на урок: для каждого шага теории — вопрос или null.
 * На шаге i спрашиваем по самой свежей таблице с шагов до i, пока в ней
 * есть неспрошенные строки; потом по более ранним. Порядок строк задаёт
 * shuffle — на каждый заход свой, но внутри захода план не меняется:
 * вернувшись на шаг назад, ученик видит тот же вопрос.
 */
export function recallPlan(lesson, shuffle = (list) => list) {
  const pools = lesson.theory.map((block) => (block.type === 'table' ? shuffle(tableCards(block)) : []));
  return lesson.theory.map((_, step) => {
    for (let t = step - 1; t >= 0; t--) {
      if (pools[t].length) return { ...pools[t].shift(), fromStep: t };
    }
    return null;
  });
}
