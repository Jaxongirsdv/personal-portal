/**
 * Экран «Проверка уровня»: старт → задания → отчёт по навыкам.
 *
 * Пока идёт проверка, правильные ответы не показываются: это экзамен,
 * а не тренировка. Разбор ошибок — только в отчёте, после последнего вопроса.
 * Уход с экрана посреди проверки её отменяет: незаконченная попытка
 * не сохраняется и не запускает срок до пересдачи.
 */
import { loadState, update } from '../core/storage.js';
import { speak } from '../core/speech.js';
import { esc, progressBar } from '../core/ui.js';
import { skillName } from '../core/b2-readiness.js';
import {
  LEVEL_CHECKS,
  LEVEL_CHECK_PASS,
  LEVEL_CHECK_COOLDOWN_DAYS,
  LEVEL_CHECK_SKILLS,
  LISTENING_PLAYS,
  findLevelCheck,
} from '../data/level-check.js';
import {
  buildLevelCheck,
  lastLevelCheck,
  levelCheckAvailability,
  levelCheckHistory,
  levelCheckRecord,
  levelCheckSource,
  nextVariant,
  recommendedLevel,
  recordPercent,
  saveLevelCheck,
  scoreLevelCheck,
} from '../core/level-check.js';

let selected = null;
let session = null;
let report = null;

const dateText = (iso) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

export function exitLevelCheck() {
  session = null;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

export function openLevelCheck() {
  exitLevelCheck();
  report = null;
}

export function selectLevelCheck(code) {
  if (!findLevelCheck(code) || session) return false;
  selected = code;
  report = null;
  return true;
}

export function startLevelCheck() {
  const state = loadState();
  const code = selected || recommendedLevel(state);
  if (!levelCheckAvailability(state, code).canStart) return false;
  const attempt = buildLevelCheck(code, nextVariant(state, code));
  session = { attempt, index: 0, answers: [], picked: null, plays: {}, startedAt: new Date().toISOString() };
  report = null;
  return true;
}

export function pickLevelCheckAnswer(value) {
  const question = session?.attempt.questions[session.index];
  if (!question || !question.options.includes(value)) return false;
  if (question.skill === 'Listening' && !session.plays[question.sourceId]) return false;
  session.picked = value;
  return true;
}

export function playLevelCheckAudio() {
  const question = session?.attempt.questions[session.index];
  if (!question || question.skill !== 'Listening') return false;
  const played = session.plays[question.sourceId] || 0;
  if (played >= LISTENING_PLAYS) return false;
  const source = levelCheckSource(session.attempt.level, session.attempt.variant, question.sourceId);
  session.plays[question.sourceId] = played + 1;
  // Реплики «Man:/Woman:» не читаем вслух — голос один, а пометки только мешают
  speak(source.script.replace(/^(Man|Woman|Presenter|Laura):\s*/gm, ''));
  return true;
}

export function nextLevelCheckQuestion() {
  if (!session || session.picked === null) return false;
  session.answers[session.index] = session.picked;
  session.picked = null;
  session.index += 1;
  if (session.index < session.attempt.questions.length) return true;
  finish();
  return true;
}

function finish() {
  const result = scoreLevelCheck(session.attempt, session.answers);
  const record = levelCheckRecord(session.attempt, result, { startedAt: session.startedAt });
  update((state) => saveLevelCheck(state, record));
  report = { record, attempt: session.attempt, answers: session.answers };
  exitLevelCheck();
}

/* ---------- Отрисовка ---------- */

function renderStart() {
  const state = loadState();
  const code = selected || recommendedLevel(state);
  const check = findLevelCheck(code);
  const { canStart, nextAt } = levelCheckAvailability(state, code);
  const last = lastLevelCheck(state, code);
  const questions = (skill) => nextVariant(state, code)[skill].reduce((sum, item) => sum + item.questions.length, 0);

  return `<section class="level-check-start">
    <div><span class="eyebrow">Проверка уровня</span><h1>Подтверди свой уровень</h1>
    <p class="subtitle">Незнакомые тексты и записи, которых нет в уроках. Подсказок нет, ответы откроются только в отчёте. Уровень считается по каждому навыку отдельно.</p></div>

    <div class="level-check-levels" role="group" aria-label="Уровень проверки">
      ${LEVEL_CHECKS.map((item) => `<button class="level-check-level${item.code === code ? ' active' : ''}" data-lc-level="${item.code}" aria-pressed="${item.code === code}">
        <strong>${item.code}</strong><span>${item.code === recommendedLevel(state) ? 'рекомендуем' : esc(item.title)}</span>
      </button>`).join('')}
    </div>

    <div class="card level-check-plan">
      <div class="dashboard-kicker">${esc(check.title)} · что входит</div>
      ${LEVEL_CHECK_SKILLS.map((skill) => `<div class="level-check-plan__row"><span>${skillName(skill)}</span><small>${questions(skill)} вопросов · ~${check.minutes[skill]} мин${skill === 'Listening' ? ` · запись не больше ${LISTENING_PLAYS} раз` : ''}</small></div>`).join('')}
      <div class="level-check-plan__row level-check-plan__row--soon"><span>Письмо</span><small>скоро — проверка по рубрике CEFR</small></div>
      <div class="level-check-plan__row level-check-plan__row--soon"><span>Говорение и диалог</span><small>скоро — запись и оценка по рубрике</small></div>
      <p class="faint">Навык подтверждён от ${LEVEL_CHECK_PASS}% верных ответов. Пересдать тот же уровень можно через ${LEVEL_CHECK_COOLDOWN_DAYS} дней${check.variants.length > 1 ? ', на других заданиях' : ''}. Если уйти с экрана, попытка не засчитается.</p>
      ${canStart
        ? '<button class="btn btn-primary btn-lg" data-lc-start>Начать проверку</button>'
        : `<div class="feedback">Следующая попытка ${esc(code)} — с ${dateText(nextAt)}. До этого полезнее потренировать слабый навык.</div>`}
    </div>

    ${last ? renderReportCard(last) : ''}
    ${renderHistory(state)}
  </section>`;
}

function renderQuestion() {
  const { attempt, index, picked } = session;
  const question = attempt.questions[index];
  const source = levelCheckSource(attempt.level, attempt.variant, question.sourceId);
  const total = attempt.questions.length;
  const inSkill = attempt.questions.filter((q) => q.skill === question.skill);
  const position = inSkill.indexOf(question) + 1;
  const plays = session.plays[question.sourceId] || 0;
  const listening = question.skill === 'Listening';

  const material = listening
    ? `<div class="level-check-audio">
        <button class="btn${plays ? '' : ' btn-primary'}" data-lc-play ${plays >= LISTENING_PLAYS ? 'disabled' : ''}>▶ ${plays ? 'Прослушать ещё раз' : 'Прослушать запись'}</button>
        <span>${esc(source.title)} · прослушано ${plays} из ${LISTENING_PLAYS}</span>
      </div>`
    : `<article class="level-check-text"><h3>${esc(source.title)}</h3>${source.text.split(/\n\s*\n/).map((p) => `<p lang="en">${esc(p).replace(/\n/g, '<br />')}</p>`).join('')}</article>`;

  return `<section class="level-check-run">
    <header class="level-check-run__head">
      <div><span class="eyebrow">${esc(attempt.level)} · ${skillName(question.skill)}</span><strong>Вопрос ${position} из ${inSkill.length}</strong></div>
      <span class="faint">${index + 1} / ${total}</span>
    </header>
    ${progressBar((index / total) * 100)}
    <div class="level-check-run__body${listening ? ' level-check-run__body--audio' : ''}">
      ${material}
      <div class="card level-check-question">
        <p class="level-check-question__prompt" lang="en">${esc(question.prompt)}</p>
        ${listening && !plays ? '<p class="faint">Сначала прослушай запись.</p>' : ''}
        <div class="level-check-options">${question.options.map((option) => `<button class="option${picked === option ? ' selected' : ''}" data-lc-pick="${esc(option)}" lang="en" ${listening && !plays ? 'disabled' : ''}>${esc(option)}</button>`).join('')}</div>
        <button class="btn btn-primary mt-4" data-lc-next ${picked === null ? 'disabled' : ''}>${index + 1 === total ? 'Завершить проверку' : 'Ответить'}</button>
      </div>
    </div>
  </section>`;
}

function levelFor(percent, code) {
  if (percent >= LEVEL_CHECK_PASS) return code;
  return code === 'B2' ? 'B1' : 'ниже B1';
}

/** Куда вести тренироваться после проверки: обычная практика того же навыка, не задания проверки. */
const TRAINING_ROUTE = { Reading: 'reading', Listening: 'listening' };
function weakestRoute(record) {
  const [skill] = [...LEVEL_CHECK_SKILLS].sort((a, b) => recordPercent(record, a) - recordPercent(record, b));
  return TRAINING_ROUTE[skill] || 'review';
}

function renderReportCard(record) {
  const skills = LEVEL_CHECK_SKILLS.map((skill) => ({ skill, percent: recordPercent(record, skill), ...record.skills[skill] }));
  const weakest = [...skills].sort((a, b) => a.percent - b.percent)[0];
  const strongest = [...skills].sort((a, b) => b.percent - a.percent)[0];
  return `<section class="card skill-report level-check-report">
    <div class="skill-report__head"><div>
      <div class="dashboard-kicker">РЕЗУЛЬТАТ ПРОВЕРКИ · ${esc(record.level)} · ${dateText(record.at)}</div>
      <h2>${record.passed ? `${esc(record.level)} подтверждён по чтению и аудированию` : `${esc(record.level)} пока не подтверждён`}</h2>
      <p>${record.passed ? 'Оба навыка набрали порог.'
        : strongest.percent === weakest.percent ? 'Оба навыка пока ниже порога — тренируй их поровну.'
          : `Сильная сторона — ${skillName(strongest.skill).toLowerCase()}. Следующий шаг — ${skillName(weakest.skill).toLowerCase()}.`}</p>
    </div></div>
    <div class="skill-report__rows">${skills.map((item) => `<div class="skill-report__row">
      <span class="skill-report__name">${skillName(item.skill)}</span>
      <span class="skill-report__bar">${progressBar(item.percent, item.percent >= LEVEL_CHECK_PASS)}</span>
      <span class="skill-report__meta">${item.correct} из ${item.total} · ${item.percent}%</span>
      <strong class="skill-report__level skill-report__level--${item.percent >= LEVEL_CHECK_PASS ? 'ok' : 'low'}">${levelFor(item.percent, record.level)}</strong>
    </div>`).join('')}</div>
    <p class="faint skill-report__disclaimer">Внутренняя оценка портала (тест v${record.version || 1}, вариант ${esc(record.variant || '—')}), не официальный сертификат. Письмо и говорение в эту проверку пока не входят.</p>
  </section>`;
}

/** Разбор ответов — только сразу после попытки, пока задания на экране. */
function renderReview() {
  const { attempt, answers } = report;
  const wrong = attempt.questions.map((q, i) => ({ q, given: answers[i] })).filter(({ q, given }) => given !== q.answer);
  if (!wrong.length) return '<div class="feedback ok mt-4">Ни одной ошибки.</div>';
  return `<details class="card level-check-mistakes mt-4"><summary><strong>Разбор ошибок · ${wrong.length}</strong></summary>
    ${wrong.map(({ q, given }) => `<div class="level-check-mistake"><small>${skillName(q.skill)}</small><p lang="en">${esc(q.prompt)}</p>
      <p><span class="level-check-mistake__wrong" lang="en">${esc(given || '—')}</span> → <span class="level-check-mistake__right" lang="en">${esc(q.answer)}</span></p></div>`).join('')}
  </details>`;
}

function renderHistory(state) {
  const history = levelCheckHistory(state);
  if (history.length < 2) return '';
  return `<section class="level-check-history mt-6"><div class="dashboard-kicker">ИСТОРИЯ ПОПЫТОК</div>
    ${history.map((item) => `<div class="level-check-history__row"><span>${dateText(item.at)}</span><strong>${esc(item.level)}</strong>
      <span>${LEVEL_CHECK_SKILLS.map((skill) => `${skillName(skill)} ${recordPercent(item, skill)}%`).join(' · ')}</span>
      <span class="level-status level-status--${item.passed ? 'passed' : 'current'}">${item.passed ? 'подтверждён' : 'не подтверждён'}</span></div>`).join('')}
  </section>`;
}

export function renderLevelCheck() {
  if (session) return renderQuestion();
  if (report) {
    return `<section class="level-check-done">
      ${renderReportCard(report.record)}
      ${renderReview()}
      <div class="row mt-4"><button class="btn btn-primary" data-nav="${weakestRoute(report.record)}">Тренировать слабый навык</button><button class="btn" data-lc-back>К проверке уровня</button></div>
    </section>`;
  }
  return renderStart();
}
