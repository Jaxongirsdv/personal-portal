import { renderDashboard } from '../views/dashboard.js';
import { renderRoadmap } from '../views/roadmap.js';
import { renderVocab } from '../views/vocab.js';
import { renderProgress } from '../views/progress.js';
import { renderSettings } from '../views/settings.js';
import * as Lesson from '../views/lesson.js';
import * as Review from '../views/review.js';
import * as Pronounce from '../views/pronounce.js';
import * as Listening from '../views/listening.js';
import * as Writing from '../views/writing.js';
import * as Dialogue from '../views/dialogue.js';
import * as Reading from '../views/reading.js';
import { renderB2Speaking } from '../views/b2-speaking.js';
import { renderB2Mock } from '../views/b2-mock.js';
import { renderMilestone } from '../views/milestone.js';
import { renderLessonPractice } from '../views/lesson-practice.js';
import { renderLevelCheck } from '../views/level-check.js';
import { renderExam, renderExamErrors, renderExamMocks, renderExamReadiness, renderExamSkills } from '../views/exam.js';
import { renderB2Objective } from '../views/b2-objective.js';
import { renderB2Writing } from '../views/b2-writing.js';
import { renderFullMock } from '../views/b2-full-mock.js';
import { extensionSection } from './extensions.js';

const SCREEN_RENDERERS = {
  dashboard: () => renderDashboard(),
  exam: () => renderExam(),
  'exam-skills': () => renderExamSkills(),
  'exam-mocks': () => renderExamMocks(),
  'exam-errors': () => renderExamErrors(),
  'exam-readiness': () => renderExamReadiness(),
  roadmap: () => renderRoadmap(),
  lesson: () => Lesson.renderLesson(),
  milestone: () => renderMilestone(),
  practice: () => renderLessonPractice(),
  'level-check': () => renderLevelCheck(),
  review: () => Review.renderReview(),
  pronounce: () => Pronounce.renderPronounce(),
  listening: () => Listening.renderListening(),
  writing: () => Writing.renderWriting(),
  'b2-reading': () => renderB2Objective('Reading'),
  'b2-listening': () => renderB2Objective('Listening'),
  'b2-writing': () => renderB2Writing(),
  'b2-full-mock': () => renderFullMock(),
  'b2-speaking': () => renderB2Speaking(),
  'b2-mock': () => renderB2Mock(),
  dialogue: () => Dialogue.renderDialogue(),
  reading: () => Reading.renderReading(),
  vocab: () => renderVocab(),
  progress: () => renderProgress(),
  settings: () => renderSettings(),
};

/**
 * Раздел с этого компьютера получает свой контейнер: после отрисовки
 * портал отдаёт его разделу в mount(), и тот оживляет экран сам.
 */
function renderExtension(section, route) {
  let html = '';
  try {
    html = section.render(route.param) ?? '';
  } catch (err) {
    console.error(`Раздел «${section.id}» не отрисовался:`, err);
    return '<div class="empty">Раздел не открылся. Подробности — в консоли браузера.</div>';
  }
  return `<div class="ext-section" data-ext-root="${section.id}">${html}</div>`;
}

export function renderRoute(route) {
  const screen = SCREEN_RENDERERS[route.name];
  if (screen) return screen(route);
  const section = extensionSection(route.name);
  if (section) return renderExtension(section, route);
  return '<div class="empty">Страница не найдена</div>';
}
