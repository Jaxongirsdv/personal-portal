import { loadState } from '../core/storage.js';
import { CURRICULUM } from '../data/curriculum.js';
import { TEXTS } from '../data/reading.js';
import { SCENARIOS } from '../core/dialogue.js';
import { examProfile } from '../core/b2-readiness.js';
import { findLevelCheck } from '../data/level-check.js';
import { lastLevelCheck, recordPercent } from '../core/level-check.js';
import { isPracticeDone, needsPractice, PRACTICE_PASS } from '../core/lesson-practice.js';
import { reviewDebt } from '../core/analytics.js';
import {
  isLessonUnlocked,
  isLevelUnlocked,
  isMilestoneUnlocked,
  LEVEL_STATUS_LABEL,
  levelProgress,
  levelStatus,
  nextCurriculumStep,
} from '../core/curriculum-progress.js';
import { esc, progressBar, plural } from '../core/ui.js';
import { lessonStage } from '../core/lesson-progress.js';
import { listTeacherLessons } from '../core/teacher-progress.js';

/** С какого отставания предупреждение перестаёт быть придиркой. */
const DEBT_THRESHOLD = 15;

/**
 * Предупреждение о невыученном — ровно там, где выбирают следующий урок.
 *
 * Разбор прогресса про этот долг уже говорит, но он в другом разделе,
 * а решение «пройти ещё урок» принимается здесь. Каждый новый урок
 * добавляет слов в очередь, и если очередь и так не разбирается, урок
 * не приближает к цели — он просто увеличивает то, что забудется.
 *
 * Предупреждение не запрещает: человек вправе идти дальше, просто
 * теперь он видит цену.
 */
function debtCallout(state) {
  const { waiting } = reviewDebt(state);
  if (waiting < DEBT_THRESHOLD) return '';

  return `
    <div class="roadmap-debt mb-4">
      <div><span class="callout-label">Перед новым уроком</span><strong>${waiting} слов ждут первого повторения</strong></div>
      <p>Закрепи хотя бы короткую сессию, чтобы новый материал не вытеснил старый.</p>
      <button class="btn btn-primary" data-nav="review">Выбрать сессию</button>
    </div>`;
}

/**
 * Чтение и диалоги уровня — шаги в конце блока, после уроков.
 * Скрытые уровни (A0, C1) свои тексты отдают ближайшему открытому:
 * материалы A0 встают в A1, C1 — в B2. Шаги не запирают проверку уровня.
 */
function practiceFor(level) {
  const codes = CURRICULUM.map((item) => item.code);
  const home = (code) => {
    if (codes.includes(code)) return code;
    return code < codes[0] ? codes[0] : codes[codes.length - 1];
  };
  return {
    texts: TEXTS.filter((text) => home(text.level) === level.code),
    scenarios: SCENARIOS.filter((scenario) => home(scenario.from) === level.code),
  };
}

function practiceRows(state, level) {
  const { texts, scenarios } = practiceFor(level);
  if (!texts.length && !scenarios.length) return '';
  const read = state.reading || {};
  const talked = new Set(state.dialogue?.completedScenarios || []);
  const row = (route, done, label, title, meta) => `
    <button class="lesson-row lesson-row--practice" data-nav="${esc(route)}">
      <span class="lesson-check${done ? ' done' : ''}">${done ? '✓' : '→'}</span>
      <span style="flex:1"><span class="faint">${label}:</span> ${esc(title)}</span>
      <span class="faint">${esc(meta)}</span>
    </button>`;
  const done = texts.filter((text) => read[text.id]).length + scenarios.filter((sc) => talked.has(sc.id)).length;
  const total = texts.length + scenarios.length;
  return `
    <div class="unit">
      <div class="unit-icon">💬</div>
      <div style="flex:1">
        <div class="unit-title">Чтение и разговор</div>
        <div class="unit-meta">${done} из ${total} пройдено · закрепляют уровень</div>
      </div>
      <button class="btn btn-ghost" data-toggle-unit="practice-${esc(level.id)}">Шаги</button>
    </div>
    <div data-unit-body="practice-${esc(level.id)}" hidden style="padding-left:46px">
      ${texts.map((text) => row(`reading:${text.id}`, !!read[text.id], 'Чтение', text.title, read[text.id]?.score != null ? `${read[text.id].score}%` : 'текст + вопросы')).join('')}
      ${scenarios.map((sc) => row(`dialogue:${sc.id}`, talked.has(sc.id), 'Диалог', sc.title, 'разговор')).join('')}
    </div>`;
}

/** Независимая проверка уровня (чтение и аудирование) — в карточке своего уровня. */
function levelCheckRow(state, level) {
  if (!findLevelCheck(level.code)) return '';
  const last = lastLevelCheck(state, level.code);
  return `
    <button class="lesson-row lesson-row--practice lesson-row--check" data-nav="level-check:${esc(level.code)}">
      <span class="lesson-check${last?.passed ? ' done' : ''}">${last?.passed ? '✓' : '→'}</span>
      <span style="flex:1"><span class="faint">Проверка уровня:</span> ${esc(level.code)} — чтение и аудирование</span>
      <span class="faint">${last ? `${last.passed ? 'подтверждён' : 'не подтверждён'} · чтение ${recordPercent(last, 'Reading')}%, аудирование ${recordPercent(last, 'Listening')}%` : 'без подсказок, с отчётом'}</span>
    </button>`;
}

/** Финальный блок курса: экзамен B2. Открывается после проверки уровня B2. */
function examBlock(state) {
  const last = CURRICULUM[CURRICULUM.length - 1];
  const open = !!state.milestones?.[last.id]?.passed;
  const profile = examProfile(state);
  const steps = [
    ['exam', 'План на сегодня', 'фокус дня и срок экзамена'],
    ['b2-reading', 'Чтение B2', 'тексты формата экзамена'],
    ['b2-listening', 'Аудирование B2', 'записи формата экзамена'],
    ['b2-writing', 'Письмо B2', 'эссе с проверкой'],
    ['b2-speaking', 'Говорение B2', 'ответы вслух'],
    ['b2-mock', 'Диагностика', 'короткий пробник'],
    ['b2-full-mock', 'Полный пробник', 'все части экзамена'],
    ['exam-errors', 'Ошибки', 'разбор ошибок экзамена'],
    ['exam-readiness', 'Отчёт готовности', 'навыки на уровне B2'],
  ];
  return `
    <div id="level-exam" class="level-card level-card--exam${open ? ' level-card--current' : ' level-card--locked'}">
      <div class="level-head">
        <span class="level-code">Экз</span>
        <strong style="font-size:17px">Экзамен</strong>
        <span class="level-status level-status--${open ? 'current' : 'locked'}">${open ? 'Финальный блок' : 'Закрыт'}</span>
        <span class="faint" style="margin-left:auto">${profile.confirmed} / ${profile.total} навыков</span>
      </div>
      <div class="faint" style="margin-bottom:12px">Последний этап курса: экзаменационные задания по четырём навыкам, пробники и отчёт.</div>
      ${open
        ? steps.map(([route, title, meta]) => `
          <button class="lesson-row" data-nav="${route}">
            <span class="lesson-check">→</span>
            <span style="flex:1">${title}</span>
            <span class="faint">${meta}</span>
          </button>`).join('')
        : `<div class="curriculum-lock"><strong>Откроется после проверки уровня ${esc(last.code)}</strong><span>Сначала пройди уроки ${esc(last.code)} и сдай проверку уровня.</span></div>`}
    </div>`;
}

/** Номер темы, на которой сейчас идёт работа: первая, где не все уроки закреплены. */
function focusFrom(state, level) {
  const at = level.units.findIndex((unit) => unit.lessons.some((l) => lessonStage(state.lessons[l.id]) !== 'mastered'));
  return at === -1 ? Math.max(0, level.units.length - 1) : at;
}

export function renderRoadmap() {
  const state = loadState();
  // Уроки курса, по которым пройдено занятие с учителем: оно засчитано в курс
  const teacherDone = new Set(listTeacherLessons(state).flatMap((record) => record.course || []));
  const next = nextCurriculumStep(state);

  return `
    <div class="roadmap-head">
      <div><span class="eyebrow">Твой маршрут</span><h1>Дорожная карта</h1><p class="subtitle">От A1 до экзамена. Каждый уровень заканчивается чтением, диалогами и проверкой.</p></div>
      ${next ? `<div class="roadmap-next">
        <span>Следующий шаг · ${esc(next.level.code)}</span>
        <strong>${next.type === 'lesson' ? esc(next.lesson.title) : next.type === 'practice' ? `Практика: ${esc(next.lesson.title)}` : next.type === 'exam' ? 'Экзамен — финальный блок' : `Проверка уровня ${esc(next.level.code)}`}</strong>
        <button class="btn btn-primary" data-nav="${esc(next.route)}">${next.type === 'exam' ? 'Открыть экзамен' : `Продолжить ${esc(next.level.code)}`} →</button>
      </div>` : '<div class="roadmap-next roadmap-next--done"><span>Маршрут завершён</span><strong>Все уровни пройдены</strong></div>'}
    </div>

    ${debtCallout(state)}

    <nav class="level-ribbon" aria-label="Уровни курса">
      ${CURRICULUM.map((level) => {
        const status = levelStatus(state, level);
        const { done, total } = levelProgress(state, level);
        return `<button class="level-ribbon__item level-ribbon__item--${status}" data-roadmap-jump="${esc(level.id)}"${status === 'current' ? ' aria-current="step"' : ''}>
          <strong>${esc(level.code)}</strong>
          <span>${LEVEL_STATUS_LABEL[status]}</span>
          <small>${status === 'locked' ? '—' : `${done}/${total}`}</small>
        </button>`;
      }).join('')}
      <button class="level-ribbon__item level-ribbon__item--${state.milestones?.[CURRICULUM[CURRICULUM.length - 1].id]?.passed ? 'current' : 'locked'}" data-roadmap-jump="exam">
        <strong>Экз.</strong><span>Экзамен</span><small>финал</small>
      </button>
    </nav>

    ${CURRICULUM.some((level) => levelStatus(state, level) === 'passed') ? '<div class="roadmap-level-label"><span>Уровни курса</span><small>Пройденные уровни свёрнуты — нажми «Показать»</small></div>' : ''}

    ${CURRICULUM.map((level) => {
      const { total, done, complete } = levelProgress(state, level);
      const levelUnlocked = isLevelUnlocked(state, level);
      const milestone = state.milestones?.[level.id];
      const milestoneUnlocked = isMilestoneUnlocked(state, level.id);
      const status = levelStatus(state, level);
      const collapsed = status === 'passed';
      const current = status === 'current' || status === 'exam';

      return `
        <div id="level-${esc(level.id)}" class="level-card${levelUnlocked ? '' : ' level-card--locked'}${collapsed ? ' level-card--complete' : ''}${current ? ' level-card--current' : ''}">
          <div class="level-head">
            <span class="level-code${milestone?.passed ? ' done' : ''}">${esc(level.code)}</span>
            <strong style="font-size:17px">${esc(level.title)}</strong>
            ${current ? '' : `<span class="level-status level-status--${status}">${LEVEL_STATUS_LABEL[status]}</span>`}
            <span class="faint" style="margin-left:auto">${levelUnlocked ? `${done} / ${total}` : ''}</span>
            ${collapsed ? `<button class="btn btn-ghost level-expand" data-toggle-level="${esc(level.id)}" aria-expanded="false">Показать</button>` : ''}
          </div>
          ${!collapsed ? `<div class="faint"${levelUnlocked ? ' style="margin-bottom:12px"' : ''}>${esc(level.goal)}</div>` : ''}
          ${levelUnlocked && !collapsed ? progressBar((done / total) * 100, milestone?.passed) : ''}

          <div data-level-body="${esc(level.id)}" ${collapsed ? 'hidden' : ''}>
          ${levelUnlocked ? level.units
            .map((unit, index) => {
              const uDone = unit.lessons.filter((l) => lessonStage(state.lessons[l.id]) === 'mastered').length;
              const planned = unit.planned || unit.lessons.length === 0;
              // В текущем уровне на виду только текущая тема и следующая, остальные — по кнопке «Все темы»
              const extra = current && (index < focusFrom(state, level) || index > focusFrom(state, level) + 1);
              const open = current && index === focusFrom(state, level);
              return `${extra ? `<div data-unit-extra="${esc(level.id)}" hidden>` : ''}
                <div class="unit${planned ? ' unit-planned' : ''}">
                  <div class="unit-icon">${esc(unit.icon || '📘')}</div>
                  <div style="flex:1">
                    <div class="unit-title">${esc(unit.title)}</div>
                    <div class="unit-meta">${
                      planned
                        ? 'в разработке'
                        : `${uDone} из ${plural(unit.lessons.length, 'урока', 'уроков', 'уроков')} пройдено`
                    }</div>
                  </div>
                  ${
                    planned
                      ? ''
                      : `<button class="btn btn-ghost" data-toggle-unit="${esc(unit.id)}" aria-expanded="${open}">Уроки</button>`
                  }
                </div>
                <div data-unit-body="${esc(unit.id)}" ${open ? '' : 'hidden '}style="padding-left:46px">
                  ${unit.lessons
                    .map((lesson) => {
                      const stage = lessonStage(state.lessons[lesson.id]);
                      const isDone = stage === 'mastered';
                      const needsWork = stage === 'attempted' || stage === 'completed';
                      const unlocked = isLessonUnlocked(state, lesson.id);
                      return `
                        <button class="lesson-row${unlocked ? '' : ' lesson-row--locked'}" ${unlocked ? `data-nav="lesson:${esc(lesson.id)}"` : 'disabled'}>
                          <span class="lesson-check${isDone ? ' done' : needsWork ? ' needs-work' : ''}">${isDone ? '✓' : needsWork ? '!' : unlocked ? '→' : '×'}</span>
                          <span style="flex:1">${esc(lesson.title)}${teacherDone.has(lesson.id) ? ' <span class="lesson-row__teacher" title="Занятие с учителем по этой теме пройдено и засчитано в курс">🧑‍🏫</span>' : ''}</span>
                          <span class="faint">${needsWork ? `${state.lessons[lesson.id].score || 0}% · закрепить` : unlocked ? `${lesson.duration} мин` : 'сначала урок и практика'}</span>
                        </button>
                        ${isDone && needsPractice(lesson.id) ? (() => {
                          const practice = state.lessonPractice?.[lesson.id];
                          const passed = isPracticeDone(state, lesson.id);
                          return `<button class="lesson-row lesson-row--practice lesson-row--sub" data-nav="practice:${esc(lesson.id)}">
                            <span class="lesson-check${passed ? ' done' : ' needs-work'}">${passed ? '✓' : '!'}</span>
                            <span style="flex:1">Практика урока</span>
                            <span class="faint">${passed ? `${practice.score}%` : practice ? `${practice.score}% · нужно ${PRACTICE_PASS}%` : 'обязательно'}</span>
                          </button>`;
                        })() : ''}`;
                    })
                    .join('')}
                </div>${extra ? '</div>' : ''}`;
            })
            .join('') : ''}
          ${current && levelUnlocked && level.units.length > 2 ? `<button class="btn btn-ghost unit-all" data-units-all="${esc(level.id)}" data-count="${level.units.length}" aria-expanded="false">Все темы уровня · ${level.units.length}</button>` : ''}
          ${levelUnlocked ? practiceRows(state, level) : ''}
          ${levelCheckRow(state, level)}

          ${levelUnlocked ? `<div class="milestone-row${milestoneUnlocked ? ' milestone-row--open' : ''}${milestone?.passed ? ' milestone-row--done' : ''}">
            <div class="milestone-row__icon">${milestone?.passed ? '✓' : milestoneUnlocked ? 'M' : '×'}</div>
            <div><strong>Проверка уровня ${esc(level.code)}</strong><div class="faint">${milestone?.passed ? `Пройдено · лучший результат ${milestone.bestScore}%` : milestoneUnlocked ? '12 заданий · язык, Reading, Listening · нужно 80%' : `Откроется после ${total - done} оставшихся уроков`}</div></div>
            ${milestoneUnlocked && !milestone?.passed ? `<button class="btn btn-primary" data-nav="milestone:${esc(level.id)}">Пройти</button>` : ''}
          </div>` : ''}
          </div>
        </div>`;
    }).join('')}

    ${examBlock(state)}
  `;
}
