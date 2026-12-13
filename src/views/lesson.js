import { findLesson } from '../data/curriculum.js';
import { getWord } from '../data/vocab.js';
import { loadState, update, addXp, touchStudyDay } from '../core/storage.js';
import { nextCurriculumStep } from '../core/curriculum-progress.js';
import {
  LESSON_COMPLETE_PERCENT,
  LESSON_MASTERY_PERCENT,
  isLessonMastered,
  lessonAttempt,
  lessonScore,
} from '../core/lesson-progress.js';
import { correctAnswer, isChoiceLike, repairTask, retryHint } from '../core/lesson-repair.js';
import { acceptedAnswers, matchesAnswer, practiceTask, wrongOptionFor } from '../core/lesson-production.js';
import { recallPlan } from '../core/theory-recall.js';
import { explanationFor, whyWrong } from '../data/explanations.js';
import { esc, speakBtn, shuffle, plural } from '../core/ui.js';
import { speak, speakSlow } from '../core/speech.js';
import { scoreAttempt, VERDICT } from '../core/compare.js';
import { extensionLessonLinks } from '../core/extensions.js';
import { teacherLessonFor } from '../core/teacher-progress.js';

/**
 * Экран урока: теория → упражнения → результат → работа над ошибками.
 * Состояние держим в модуле — урок проходится целиком за один заход.
 * Как устроен разбор ошибок и почему он не меняет оценку — в core/lesson-repair.js.
 */
let s = null;

export function startLesson(lessonId) {
  const lesson = findLesson(lessonId);
  if (!lesson) return;
  s = {
    lesson,
    phase: 'theory',
    theoryIdx: 0,
    vocabIdx: 0,
    theoryCheckShown: false,
    // Проверка памяти на шагах теории — по таблицам прошлых шагов, см. core/theory-recall.js
    recall: recallPlan(lesson, shuffle),
    mode: 'lesson', // lesson — оценка по первым попыткам; repair — разбор ошибок без оценки
    // Часть заданий с выбором урок задаёт на воспроизведение: см. core/lesson-production.js
    exercises: lesson.exercises.map(practiceTask),
    idx: 0,
    correct: 0, // верно с первой попытки
    mistakes: [], // исходные упражнения, где первая попытка была неверной
    completionXp: 0,
    tries: 0, // неудачных попыток на текущем задании: после первой — подсказка
    answered: false, // задание закрыто: ответ верный, исчерпаны попытки или ответ показан
    wasRight: false,
    verdict: null, // exact | close | wrong — только для свободного ввода
    picked: null, // последний ответ: вариант, набранный текст или собранная фраза
    attempts: [], // неверные ответы в этом задании, по порядку
    eliminated: [], // варианты, уже отвергнутые в этом задании
    chosen: [], // индексы выбранных слов в «собери предложение»
    typed: '',
  };
  // Порядок вариантов перемешиваем при каждом входе в урок и держим
  // в состоянии сессии, а не на объекте урока: иначе при повторном
  // прохождении ответ узнавался бы по позиции, а не по смыслу.
  s.shuffled = shuffledExercises(s.exercises);
}


export function exitLesson() {
  s = null;
}

/* ---------- Рендер теории ---------- */

function renderTheoryBlock(b) {
  switch (b.type) {
    case 'p':
      return `<p>${esc(b.text)}</p>`;
    case 'table':
      return `<table class="theory">
        <thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${b.rows
          .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody>
      </table>`;
    case 'tip':
      return `<div class="callout tip"><span class="callout-label">Совет</span>${esc(b.text)}</div>`;
    case 'warn':
      return `<div class="callout warn"><span class="callout-label">Внимание</span>${esc(b.text)}</div>`;
    case 'formula':
      return `<div class="formula">
        <div class="formula-main">${esc(b.text)}</div>
        ${b.note ? `<div class="formula-note">${esc(b.note)}</div>` : ''}
      </div>`;
    case 'dialog':
      return `<div class="card" style="padding:8px 16px">${b.lines
        .map(
          ([who, en, ru]) => `<div class="dialog-line">
            <span class="dialog-who">${esc(who)}</span>
            <div style="flex:1">
              <div class="dialog-en">${esc(en)} ${speakBtn(en)}</div>
              <div class="dialog-ru">${esc(ru)}</div>
            </div>
          </div>`,
        )
        .join('')}</div>`;
    default:
      return '';
  }
}

function renderTheory() {
  const { lesson, theoryIdx } = s;
  const block = lesson.theory[theoryIdx];
  const check = s.recall[theoryIdx];
  const last = theoryIdx === lesson.theory.length - 1;
  return `
    ${renderLessonHeader('theory')}
    <main class="lesson-focus-card">
      <div class="row-between"><div class="dashboard-kicker">ТЕОРИЯ · ШАГ ${theoryIdx + 1} ИЗ ${lesson.theory.length}</div><span class="faint">${esc(lesson.levelCode)} · ${esc(lesson.unitTitle)}</span></div>
      <h1>${esc(lesson.title)}</h1>
      <div class="lesson-theory-content">${renderTheoryBlock(block)}</div>
      ${check ? `<div class="lesson-recall">
        <div class="dashboard-kicker">БЫСТРАЯ ПРОВЕРКА ПАМЯТИ</div>
        <strong>${esc(check.prompt)}</strong>
        ${s.theoryCheckShown
          ? `<div class="feedback ok">Ответ: <strong>${esc(check.answer)}</strong>${check.extra.map((line) => `<div class="lesson-answer-note">${esc(line)}</div>`).join('')}</div>`
          : `<span class="faint">Вспомни, не возвращаясь назад: это было в таблице на шаге ${check.fromStep + 1}.</span>
             <button class="btn btn-ghost" data-lesson-action="reveal-check">Показать ответ</button>`}
      </div>` : ''}
      <div class="lesson-focus-actions">
        ${theoryIdx > 0 ? '<button class="btn" data-lesson-action="prev-theory">← Назад</button>' : '<span></span>'}
        <button class="btn btn-primary btn-lg" data-lesson-action="${last ? (lesson.vocab.length ? 'to-vocab' : 'to-exercises') : 'next-theory'}">${last ? (lesson.vocab.length ? 'Перейти к словам' : 'Начать практику') : 'Следующий шаг'} →</button>
      </div>
    </main>
    ${renderTeacherLinks()}
  `;
}

function renderVocabulary() {
  const { lesson, vocabIdx } = s;
  const word = getWord(lesson.vocab[vocabIdx]);
  const last = vocabIdx === lesson.vocab.length - 1;
  if (!word) return '';
  return `${renderLessonHeader('vocab')}
    <main class="lesson-focus-card lesson-vocab-focus">
      <div class="row-between"><div class="dashboard-kicker">СЛОВА · ${vocabIdx + 1} ИЗ ${lesson.vocab.length}</div><span class="faint">Слушай и повторяй вслух</span></div>
      <div class="lesson-word-main">
        ${speakBtn(word.en)}
        <h1>${esc(word.en)}</h1>
        <div class="word-ipa">${esc(word.ipa)} · <span class="word-rus">${esc(word.rus)}</span></div>
        <div class="word-ru">${esc(word.ru)}</div>
      </div>
      <div class="lesson-word-example"><strong>${esc(word.example)}</strong><span>${esc(word.exampleRu)}</span>${speakBtn(word.example)}</div>
      <div class="lesson-focus-actions">
        ${vocabIdx > 0 ? '<button class="btn" data-lesson-action="prev-vocab">← Назад</button>' : '<span></span>'}
        <button class="btn btn-primary btn-lg" data-lesson-action="${last ? 'to-exercises' : 'next-vocab'}">${last ? 'Начать практику' : 'Следующее слово'} →</button>
      </div>
    </main>`;
}

function renderLessonHeader(active) {
  // Шаг «Слова» показываем, только если в уроке есть слова
  const stages = [['theory', 'Теория'], ['vocab', 'Слова'], ['exercises', 'Практика'], ['done', 'Результат']]
    .filter(([id]) => id !== 'vocab' || s.lesson.vocab.length);
  const activeIndex = stages.findIndex(([id]) => id === active);
  return `<div class="lesson-topbar"><button class="btn btn-ghost" data-lesson-action="exit">← Выйти</button><div class="lesson-stagebar">${stages.map(([id, label], index) => `<span class="${index < activeIndex ? 'done' : index === activeIndex ? 'current' : ''}"><i>${index < activeIndex ? '✓' : index + 1}</i>${label}</span>`).join('')}</div></div>`;
}

/**
 * Занятие с учителем на ту же тему: урок «Past Simple» ведёт к Эмме одним щелчком.
 * Учителя есть только на компьютере, поэтому на сайте и на телефоне кнопок нет.
 * Пройденное занятие засчитано в курс: отметка о нём приходит с прогрессом и видна везде.
 */
function renderTeacherLinks() {
  const links = extensionLessonLinks(s.lesson.id);
  const done = teacherLessonFor(s.lesson.id);
  if (!links.length && !done) return '';
  const date = done ? new Date(done.at).toLocaleDateString('ru-RU') : '';
  return `<aside class="lesson-teacher${done ? ' lesson-teacher--done' : ''}" aria-label="Занятие с учителем">
    <div><div class="dashboard-kicker">ЗАНЯТИЕ С УЧИТЕЛЕМ</div>
      <strong>${esc(links[0]?.note || done?.title || 'Та же тема в разговоре')}</strong>
      ${done ? `<span class="lesson-teacher__done">✓ Пройдено ${esc(date)} — засчитано в курс</span>` : ''}</div>
    ${links.length ? `<div class="lesson-teacher__actions">${links.map((link, index) => `<button class="btn${index ? ' btn-ghost' : ''}" data-nav="${esc(link.route)}">${index ? '' : `<span aria-hidden="true">${esc(link.icon)}</span> `}${esc(link.label)}</button>`).join('')}</div>` : ''}
  </aside>`;
}

function shuffledExercises(exercises) {
  return exercises.map((ex) => {
    if (ex.type === 'choice' || ex.type === 'listen') return shuffle(ex.options);
    if (ex.type === 'order') return shuffle(ex.words);
    return null;
  });
}

/* ---------- Рендер упражнений ---------- */

/**
 * Разбор ответа. Опечатка выделена отдельно от ошибки: смысл усвоен,
 * промахнулась рука. Считать её провалом значило бы занижать оценку
 * урока — а по этой оценке разбор прогресса потом советует, к чему
 * вернуться, и советовал бы неверно.
 */
function feedbackBlock(ex) {
  const correct = correctAnswer(ex);
  const note = answerExplanation(ex);
  // В уроке ошибка не пропадает: она вернётся в разборе — обычно другим заданием.
  // Форму слова и там пишут сами, поэтому «в другой форме» обещаем не всегда
  const otherForm = repairTask(ex).type !== ex.type ? ' — уже в другой форме' : '';
  const comesBack = s.mode === 'lesson'
    ? `<div class="lesson-answer-note">Это задание вернётся в работе над ошибками${otherForm}.</div>`
    : '';

  if (s.wasRight && s.tries === 0) {
    if (s.verdict === VERDICT.CLOSE) {
      return `<div class="feedback ok" style="border-color:var(--amber);background:var(--amber-soft)">
        <strong>Почти — опечатка.</strong>
        Правильно пишется <strong>${esc(correct)}</strong>.
      </div>`;
    }
    // Верно с первой попытки — объяснение не нужно: оно для тех, кто ошибся
    return '<div class="feedback ok"><strong>Верно! 🎉</strong></div>';
  }
  if (s.wasRight) {
    const spelling = s.verdict === VERDICT.CLOSE ? ` Правильно пишется <strong>${esc(correct)}</strong>.` : '';
    return `<div class="feedback ok"><strong>Верно со второй попытки.</strong>${spelling}${note}${comesBack}</div>`;
  }
  return `<div class="feedback no">
      <strong>Не совсем.</strong> Правильный ответ: <strong>${esc(correct)}</strong>
      ${note}${comesBack}
    </div>`;
}

/**
 * Объяснение после ошибки: почему ответ такой (правило) и, если вторая
 * попытка тоже мимо, чем плох этот вариант. Чем плох первый — уже было
 * в подсказке, повторять его незачем. Объяснения — в data/explanations*.js.
 */
function answerExplanation(ex) {
  const info = explanationFor(ex);
  const notes = [];
  if (!s.wasRight && s.attempts.length > 1) {
    const last = s.attempts.at(-1);
    const why = whyWrong(ex, last);
    if (why && last !== s.attempts[0]) notes.push(`«${esc(last)}» — ${esc(why)}`);
  }
  if (info?.explain) notes.push(`<strong>Почему так:</strong> ${esc(info.explain)}`);
  if (ex.type === 'listen' || ex.type === 'dictation') {
    notes.push(`Прослушай ещё раз и повтори вслух. ${speakBtn(correctAnswer(ex))}`);
  }
  return notes.map((note) => `<div class="lesson-answer-note">${note}</div>`).join('');
}

/**
 * Подсказка перед второй попыткой. Если ответ совпал с одним из неверных
 * вариантов — выбран, набран или собран, — объясняем, чем он плох: это
 * наводит на ответ, но его не называет.
 */
function hintText(ex) {
  const last = s.attempts.at(-1);
  const why = last ? whyWrong(ex, last) : null;
  if (!why) return retryHint(ex);
  // «Попробуй ещё раз» уже стоит в заголовке подсказки
  return `«${last}» — ${why}${isChoiceLike(ex) ? ' Выбери из оставшихся.' : ''}`;
}

function renderOptions(options, correct) {
  return options
    .map((o) => {
      const eliminated = s.eliminated.includes(o);
      let cls = '';
      if (s.answered && o === correct) cls = ' correct';
      else if (eliminated || (s.answered && o === s.picked)) cls = ' wrong';
      return `<button class="option${cls}" data-answer="${esc(o)}" ${s.answered || eliminated ? 'disabled' : ''}>${esc(o)}</button>`;
    })
    .join('');
}

function listenButtons(text) {
  return `<div class="mb-4">
      <button class="btn btn-lg" data-speak="${esc(text)}">🔊 Прослушать</button>
      <button class="btn btn-ghost" data-speak-slow="${esc(text)}">🐢 Медленно</button>
    </div>`;
}

function typedInput(placeholder) {
  return `<input class="text-input" data-typed placeholder="${placeholder}"
             value="${esc(s.typed)}" ${s.answered ? 'disabled' : ''} autocomplete="off" autocapitalize="off" spellcheck="false" lang="en" />`;
}

function exerciseBody(ex) {
  const { idx, answered } = s;
  const correct = correctAnswer(ex);

  if (ex.type === 'choice') {
    return `<div class="ex-prompt">${esc(ex.prompt)}</div>${renderOptions(s.shuffled[idx], correct)}`;
  }
  if (ex.type === 'listen') {
    return `<div class="ex-prompt">Прослушай и выбери слово</div>${listenButtons(ex.word)}${renderOptions(s.shuffled[idx], correct)}`;
  }
  if (ex.type === 'order') {
    // chosen хранит индексы банка, а не слова — иначе повторяющиеся
    // слова в предложении убирали бы друг друга.
    const bank = s.shuffled[idx];
    const used = s.chosen;
    return `
      <div class="ex-prompt">${esc(ex.prompt)}</div>
      <div class="answer-zone">
        ${used
          .map((bankIdx, pos) => `<button class="chip" data-unchoose="${pos}" ${answered ? 'disabled' : ''}>${esc(bank[bankIdx])}</button>`)
          .join('') || '<span class="faint">Нажимай на слова ниже…</span>'}
      </div>
      <div class="word-bank">
        ${bank
          .map((w, i) => (used.includes(i) ? '' : `<button class="chip" data-choose="${i}" ${answered ? 'disabled' : ''}>${esc(w)}</button>`))
          .join('')}
      </div>`;
  }
  if (ex.type === 'dictation') {
    return `<div class="ex-prompt">Прослушай и напиши, что услышал</div>${listenButtons(ex.word)}${typedInput('Напиши по-английски…')}`;
  }
  // translate и type: свободный ввод
  const placeholder = ex.exact
    ? 'Напиши форму — здесь важна каждая буква…'
    : ex.type === 'type' ? 'Напиши ответ по-английски…' : 'Напиши по-английски…';
  return `<div class="ex-prompt">${esc(ex.prompt)}</div>${typedInput(placeholder)}`;
}

/** Кнопки под заданием до окончательного ответа. */
function exerciseActions(ex) {
  if (s.answered) return '';
  const check = isChoiceLike(ex)
    ? ''
    : `<button class="btn btn-primary" data-lesson-action="check" ${ex.type === 'order' && !s.chosen.length ? 'disabled' : ''}>Проверить</button>`;
  // «Показать ответ» — только после первой попытки: сначала надо попробовать
  const reveal = s.tries > 0 ? '<button class="btn btn-ghost" data-lesson-action="reveal">Показать ответ</button>' : '';
  return check || reveal ? `<div class="lesson-ex-actions">${check}${reveal}</div>` : '';
}

function renderExercise() {
  const { lesson, exercises, idx, answered } = s;
  const ex = exercises[idx];

  const dots = exercises
    .map((_, i) => `<div class="ex-dot ${i < idx ? 'done' : i === idx ? 'current' : ''}"></div>`)
    .join('');

  const retry = !answered && s.tries > 0
    ? `<div class="feedback retry" role="status"><strong>Не совсем — попробуй ещё раз.</strong> ${esc(hintText(ex))}</div>`
    : '';

  const kicker = s.mode === 'repair' ? 'РАБОТА НАД ОШИБКАМИ' : 'ПРАКТИКА';
  return `
    ${renderLessonHeader('exercises')}
    <main class="lesson-practice-shell">
      <div class="row-between"><div><div class="dashboard-kicker">${kicker} · ${idx + 1} ИЗ ${exercises.length}</div><h2>${esc(lesson.title)}</h2></div><strong class="lesson-live-score">${s.correct} верно</strong></div>
      <div class="ex-progress mt-2">${dots}</div>
      <div class="exercise">
      ${exerciseBody(ex)}
      ${retry}
      ${exerciseActions(ex)}
      ${
        answered
          ? `${feedbackBlock(ex)}
            <button class="btn btn-primary btn-lg mt-4" data-lesson-action="next">
              ${idx + 1 < exercises.length ? 'Дальше →' : s.mode === 'repair' ? 'Завершить разбор' : 'Завершить урок'}
            </button>`
          : ''
      }
      </div>
    </main>
  `;
}

/* ---------- Итог ---------- */

function nextStepButton(primary) {
  const next = nextCurriculumStep(loadState());
  if (!next) return '';
  const label = next.type === 'practice'
    ? 'Практика урока'
    : next.type === 'exam'
      ? 'Экзамен'
      : next.type === 'milestone'
        ? `Проверка уровня ${esc(next.level.code)}`
        : 'Следующий урок';
  return `<button class="btn${primary ? ' btn-primary' : ''} btn-lg" data-nav="${esc(next.route)}">${label} →</button>`;
}

function renderLessonDone() {
  const { lesson, exercises, correct, mistakes } = s;
  const total = exercises.length;
  const pct = Math.round((correct / total) * 100);
  const mastered = pct >= LESSON_MASTERY_PERCENT;
  const completed = pct >= LESSON_COMPLETE_PERCENT;
  // Следующий урок открывает лучшая попытка, а не только эта
  const unlocked = isLessonMastered(loadState().lessons[lesson.id]);
  const words = lesson.vocab.length;
  const repairBtn = (primary) => (mistakes.length
    ? `<button class="btn${primary ? ' btn-primary' : ''} btn-lg" data-lesson-action="repair-mistakes">Работа над ошибками · ${mistakes.length}</button>`
    : '');

  return `
    ${renderLessonHeader('done')}
    <div class="lesson-complete">
      <div class="lesson-complete__mark">${mastered ? '🎉' : completed ? '↻' : '!'}</div>
      <div class="dashboard-kicker">${mastered ? 'УРОК ОСВОЕН' : completed ? 'ПРАКТИКА ЗАВЕРШЕНА' : 'ПОПЫТКА ЗАВЕРШЕНА'}</div>
      <h1>${mastered ? 'Материал усвоен' : completed ? `Закрепи результат до ${LESSON_MASTERY_PERCENT}%` : 'Сначала повтори объяснение'}</h1>
      <p class="subtitle">${correct} из ${total} с первой попытки · ${pct}% результата</p>
      <div class="lesson-complete__stats">
        <div><strong>${correct}/${total}</strong><span>с первой попытки</span></div>
        <div><strong>${mistakes.length}</strong><span>в работу над ошибками</span></div>
        ${s.completionXp ? `<div><strong>+${s.completionXp}</strong><span>бонус за освоение</span></div>` : ''}
      </div>
      ${
        words
          ? `<p class="subtitle">Открыто ${plural(words, 'новое слово', 'новых слова', 'новых слов')} —
             теперь они в очереди повторений.</p>`
          : ''
      }
      ${unlocked
        ? '<div class="callout tip"><span class="callout-label">Освоено</span>Следующий урок открыт. Новые слова уже добавлены в повторение.</div>'
        : `<div class="callout warn"><span class="callout-label">Следующий урок пока закрыт</span>${completed
          ? `Разбери ошибки, а потом пройди практику заново: засчитываются только ответы с первой попытки, нужно ${LESSON_MASTERY_PERCENT}%.`
          : `Вернись к теории, затем пройди практику заново. Для освоения нужно ${LESSON_MASTERY_PERCENT}% с первой попытки.`}</div>`}
      <div class="row lesson-complete__actions" style="justify-content:center">
        ${unlocked
          ? `${nextStepButton(true)}${repairBtn(false)}`
          : completed
            ? `${repairBtn(true)}<button class="btn btn-lg${mistakes.length ? '' : ' btn-primary'}" data-lesson-action="retake">Пройти практику заново</button>`
            : `<button class="btn btn-primary btn-lg" data-lesson-action="restart">Повторить теорию</button>${repairBtn(false)}`}
        <button class="btn btn-lg" data-nav="review">Повторить слова</button>
        <button class="btn btn-lg" data-nav="roadmap">К списку уроков</button>
      </div>
    </div>
    ${renderTeacherLinks()}`;
}

function renderRepairDone() {
  const { lesson, exercises, correct, mistakes } = s;
  const total = exercises.length;
  const record = loadState().lessons[lesson.id];
  const unlocked = isLessonMastered(record);
  const allFixed = correct === total;
  return `
    ${renderLessonHeader('done')}
    <div class="lesson-complete">
      <div class="lesson-complete__mark">${allFixed ? '✓' : '↻'}</div>
      <div class="dashboard-kicker">РАБОТА НАД ОШИБКАМИ</div>
      <h1>${allFixed ? 'Ошибки исправлены' : 'Часть ошибок осталась'}</h1>
      <p class="subtitle">${correct} из ${total} — с первой попытки${exercises.every((task) => task.type !== practiceTask(task.source || task).type) ? ', в новой форме' : ''}</p>
      ${unlocked
        ? '<div class="callout tip"><span class="callout-label">Урок освоен</span>Разбор только закрепил материал. Следующий урок открыт.</div>'
        : `<div class="callout warn"><span class="callout-label">Оценка урока не изменилась</span>Она считается по первым попыткам в самой практике: сейчас ${lessonScore(record)}%, нужно ${LESSON_MASTERY_PERCENT}%. Пройди практику заново — лучше не сразу, а через несколько часов.</div>`}
      <div class="row lesson-complete__actions" style="justify-content:center">
        ${mistakes.length ? `<button class="btn btn-primary btn-lg" data-lesson-action="repair-mistakes">Ещё раз разобрать · ${mistakes.length}</button>` : ''}
        ${unlocked ? nextStepButton(!mistakes.length) : `<button class="btn btn-lg${mistakes.length ? '' : ' btn-primary'}" data-lesson-action="retake">Пройти практику заново</button>`}
        <button class="btn btn-lg" data-nav="roadmap">К списку уроков</button>
      </div>
    </div>`;
}

export function renderLesson() {
  if (!s) return '<div class="empty">Урок не найден</div>';
  if (s.phase === 'theory') return renderTheory();
  if (s.phase === 'vocab') return renderVocabulary();
  if (s.phase === 'done') return s.mode === 'repair' ? renderRepairDone() : renderLessonDone();
  return renderExercise();
}

/* ---------- Обработка действий ---------- */

/** Что ученик ответил: выбранный вариант, собранная фраза или набранный текст. */
function attemptText(ex, value) {
  if (isChoiceLike(ex)) return value;
  if (ex.type === 'order') return s.chosen.map((i) => s.shuffled[s.idx][i]).join(' ');
  return s.typed;
}

function evaluate(ex, attempt) {
  if (isChoiceLike(ex)) return { right: attempt === correctAnswer(ex), verdict: null };
  // В сборке слова берутся из банка: «почти» там означало бы неверный выбор
  if (ex.type === 'order') return { right: matchesAnswer(ex, attempt), verdict: null };
  if (matchesAnswer(ex, attempt)) return { right: true, verdict: VERDICT.EXACT };
  // Набран один из неверных вариантов — это ошибка, а не промах пальцем:
  // goed и childs отличаются от ответа на пару букв, но учат не тому
  if (wrongOptionFor(ex, attempt)) return { right: false, verdict: VERDICT.WRONG };
  // Форму слова пишут точно: правописание здесь и есть навык
  if (ex.exact) return { right: false, verdict: VERDICT.WRONG };
  // Только при свободном вводе возможна опечатка — сверяем со всеми верными ответами
  const verdicts = acceptedAnswers(ex).map((answer) => scoreAttempt(answer, [attempt]).verdict);
  const verdict = verdicts.includes(VERDICT.EXACT)
    ? VERDICT.EXACT
    : verdicts.includes(VERDICT.CLOSE) ? VERDICT.CLOSE : VERDICT.WRONG;
  return { right: verdict !== VERDICT.WRONG, verdict };
}

/** Ошибка первой попытки уходит в разбор — исходным упражнением урока. */
function rememberMistake(ex) {
  const source = ex.source || ex;
  if (!s.mistakes.includes(source)) s.mistakes.push(source);
}

function settle(ex, right) {
  s.answered = true;
  s.wasRight = right;
  // Озвучиваем правильный вариант — связка «звук ↔ смысл» закрепляется лучше.
  if (ex.type === 'listen' || ex.type === 'dictation') speak(correctAnswer(ex));
}

/**
 * Первая попытка решает оценку, вторая — только исход задания.
 * Очки: в уроке 10 за верный ответ, 7 за опечатку, 3 за попытку;
 * в разборе ошибок меньше, но и без вычетов — разбор не наказывают.
 */
function checkAnswer(value) {
  const ex = s.exercises[s.idx];
  if (isChoiceLike(ex) && s.eliminated.includes(value)) return false;

  const attempt = attemptText(ex, value);
  const { right, verdict } = evaluate(ex, attempt);
  s.verdict = verdict;
  s.picked = attempt;
  if (!right) s.attempts.push(attempt);
  const repair = s.mode === 'repair';

  if (s.tries === 0) {
    if (right) {
      s.correct += 1;
      settle(ex, true);
      addXp(repair ? 5 : verdict === VERDICT.CLOSE ? 7 : 10);
    } else {
      rememberMistake(ex);
      s.tries = 1;
      if (isChoiceLike(ex)) s.eliminated.push(value);
      if (ex.type === 'order') s.chosen = [];
      if (ex.type === 'listen' || ex.type === 'dictation') speakSlow(correctAnswer(ex));
      if (!repair) addXp(3);
    }
  } else {
    s.tries += 1;
    settle(ex, right);
    if (right) addXp(2);
  }

  touchStudyDay();
  return true;
}

function startRound(mode, exercises) {
  s.mode = mode;
  s.exercises = exercises;
  s.shuffled = shuffledExercises(exercises);
  s.mistakes = [];
  s.correct = 0;
  s.completionXp = 0;
  resetExercise();
  s.phase = 'exercises';
}

function finishRound() {
  s.phase = 'done';
  // Разбор ошибок оценку урока не трогает: она — по первым попыткам в практике
  if (s.mode === 'repair') return;

  const score = Math.round((s.correct / s.exercises.length) * 100);
  let firstMastery = false;
  update((st) => {
    const previous = st.lessons[s.lesson.id];
    firstMastery = score >= LESSON_MASTERY_PERCENT && !isLessonMastered(previous);
    st.lessons[s.lesson.id] = lessonAttempt(previous, score);
  });
  s.completionXp = firstMastery ? 25 : 0;
  if (firstMastery) addXp(25);
}

/** Возвращает true, если действие обработано и нужен ре-рендер. */
export function handleLessonAction(action, el) {
  if (!s) return false;

  switch (action) {
    case 'reveal-check':
      s.theoryCheckShown = true;
      return true;

    case 'prev-theory':
      s.theoryIdx = Math.max(0, s.theoryIdx - 1);
      s.theoryCheckShown = false;
      return true;

    case 'next-theory':
      s.theoryIdx = Math.min(s.lesson.theory.length - 1, s.theoryIdx + 1);
      s.theoryCheckShown = false;
      return true;

    case 'to-vocab':
      s.phase = 'vocab';
      s.vocabIdx = 0;
      return true;

    case 'prev-vocab':
      s.vocabIdx = Math.max(0, s.vocabIdx - 1);
      return true;

    case 'next-vocab':
      s.vocabIdx = Math.min(s.lesson.vocab.length - 1, s.vocabIdx + 1);
      return true;

    case 'to-exercises':
      s.phase = 'exercises';
      return true;

    case 'repair-mistakes':
      if (!s.mistakes.length) return false;
      startRound('repair', s.mistakes.map(repairTask));
      return true;

    case 'retake':
      // Новый порядок вариантов: ответ должен узнаваться по смыслу, а не по месту
      startRound('lesson', s.lesson.exercises.map(practiceTask));
      return true;

    case 'restart':
      startLesson(s.lesson.id);
      return true;

    case 'exit':
      exitLesson();
      return 'roadmap';

    case 'check': {
      const ex = s.exercises[s.idx];
      if (s.phase !== 'exercises' || s.answered || isChoiceLike(ex)) return false;
      return checkAnswer(null);
    }

    case 'reveal': {
      if (s.phase !== 'exercises' || s.answered) return false;
      const ex = s.exercises[s.idx];
      if (s.tries === 0) rememberMistake(ex);
      s.verdict = null;
      settle(ex, false);
      return true;
    }

    case 'next':
      if (s.phase !== 'exercises' || !s.answered) return false;
      if (s.idx + 1 < s.exercises.length) {
        s.idx += 1;
        resetExercise(false);
      } else {
        finishRound();
      }
      return true;
  }
  return false;
}

function resetExercise(resetIndex = true) {
  if (resetIndex) s.idx = 0;
  s.answered = false;
  s.wasRight = false;
  s.tries = 0;
  s.verdict = null;
  s.picked = null;
  s.attempts = [];
  s.eliminated = [];
  s.chosen = [];
  s.typed = '';
}

export function handleAnswerClick(value) {
  if (!s || s.phase !== 'exercises' || s.answered) return false;
  if (!isChoiceLike(s.exercises[s.idx])) return false;
  return checkAnswer(value);
}

export function handleChoose(bankIndex) {
  if (!s || s.answered) return false;
  s.chosen.push(Number(bankIndex));
  return true;
}

export function handleUnchoose(index) {
  if (!s || s.answered) return false;
  s.chosen.splice(Number(index), 1);
  return true;
}

export function syncTyped(value) {
  if (s) s.typed = value;
}
