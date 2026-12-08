import { PORTAL_ROUTES, appForRoute } from './apps.js';
import { extensionAlias, extensionSection, extensionSections } from './extensions.js';

export const NAV = [
  { id: 'dashboard', icon: '☀️', svg: 'today', label: 'Сегодня' },
  { id: 'roadmap', icon: '🗺️', svg: 'course', label: 'Курс' },
  { id: 'review', icon: '🔁', svg: 'practice', label: 'Практика' },
  { id: 'vocab', icon: '📖', svg: 'vocab', label: 'Словарь' },
  { id: 'progress', icon: '📈', svg: 'progress', label: 'Прогресс' },
];

export const EXAM_NAV = [
  { id: 'exam', icon: '◎', svg: 'today', label: 'Сегодня' },
  { id: 'exam-skills', icon: '◇', svg: 'skills', label: 'Навыки' },
  { id: 'exam-mocks', icon: '◷', svg: 'mocks', label: 'Пробники' },
  { id: 'exam-errors', icon: '!', svg: 'errors', label: 'Ошибки' },
  { id: 'exam-readiness', icon: '△', svg: 'readiness', label: 'Готовность' },
];

/**
 * Вкладки программы. В базе после «Курса» встают вкладки с этого компьютера
 * (учителя): их уроки идут по базовому курсу. На GitHub Pages и на телефоне
 * таких вкладок нет, и меню остаётся прежним.
 */
export function navigationForProgram(program) {
  if (program === 'exam') return EXAM_NAV;
  const extra = extensionSections()
    .filter((section) => section.parent === 'english')
    .map(({ id, icon, label }) => ({ id, icon, label }));
  if (!extra.length) return NAV;
  const at = NAV.findIndex((item) => item.id === 'roadmap') + 1;
  return [...NAV.slice(0, at), ...extra, ...NAV.slice(at)];
}

const SECTION_BY_ROUTE = {
  dashboard: 'dashboard',
  exam: 'exam',
  'exam-skills': 'exam-skills',
  'exam-mocks': 'exam-mocks',
  'exam-errors': 'exam-errors',
  'exam-readiness': 'exam-readiness',
  roadmap: 'roadmap',
  lesson: 'roadmap',
  milestone: 'roadmap',
  reading: 'roadmap',
  dialogue: 'roadmap',
  review: 'review',
  pronounce: 'review',
  listening: 'review',
  writing: 'review',
  'b2-reading': 'exam-skills',
  'b2-listening': 'exam-skills',
  'b2-writing': 'exam-skills',
  'b2-speaking': 'exam-skills',
  'b2-full-mock': 'exam-mocks',
  'b2-mock': 'exam-mocks',
  vocab: 'vocab',
  progress: 'progress',
  'level-check': 'progress',
};

// Экраны английского и портала. Адрес настроек короткий: #/settings
const ROUTE_NAMES = new Set([...Object.keys(SECTION_BY_ROUTE), ...PORTAL_ROUTES]);

/**
 * Занято ли имя встроенным экраном или разделом. Раздел с этого компьютера
 * не может назваться так же: иначе он подменил бы встроенный экран.
 */
export function isBuiltInRoute(name) {
  return ROUTE_NAMES.has(name) || name === 'english';
}

const isRoute = (name) => ROUTE_NAMES.has(name) || Boolean(extensionSection(name));

const PUBLIC_ROUTE = {
  dashboard: 'foundation/today',
  roadmap: 'foundation/course',
  lesson: 'foundation/lesson',
  milestone: 'foundation/milestone',
  reading: 'foundation/reading',
  dialogue: 'foundation/dialogue',
  review: 'foundation/practice',
  pronounce: 'foundation/pronunciation',
  listening: 'foundation/listening',
  writing: 'foundation/writing',
  vocab: 'foundation/vocab',
  progress: 'foundation/progress',
  'level-check': 'foundation/level-check',
  settings: 'settings',
  exam: 'exam/today',
  'exam-skills': 'exam/skills',
  'exam-mocks': 'exam/mocks',
  'exam-errors': 'exam/errors',
  'exam-readiness': 'exam/readiness',
  'b2-reading': 'exam/reading',
  'b2-listening': 'exam/listening',
  'b2-writing': 'exam/writing',
  'b2-speaking': 'exam/speaking',
  'b2-mock': 'exam/diagnostic',
  'b2-full-mock': 'exam/full-mock',
};

const INTERNAL_ROUTE = Object.fromEntries(Object.entries(PUBLIC_ROUTE).map(([internal, publicName]) => [publicName, internal]));

const SECTION_TABS = {
  roadmap: [
    { id: 'roadmap', label: 'Уроки' },
    { id: 'reading', label: 'Чтение' },
    { id: 'dialogue', label: 'Диалоги' },
  ],
  review: [
    { id: 'review', label: 'Карточки' },
    { id: 'pronounce', label: 'Произношение' },
    { id: 'listening', label: 'Аудирование' },
    { id: 'writing', label: 'Письмо' },
  ],
  progress: [
    { id: 'progress', label: 'Разбор' },
    { id: 'level-check', label: 'Проверка уровня' },
  ],
};

/** Основной раздел для вложенного режима — нужен для подсветки меню. Вкладка с компьютера — сама себе раздел. */
export function primarySection(routeName) {
  if (SECTION_BY_ROUTE[routeName]) return SECTION_BY_ROUTE[routeName];
  return extensionSection(routeName)?.parent === 'english' ? routeName : 'dashboard';
}

/**
 * Программа английского, к которой относится экран. Экраны портала
 * программу не меняют: открыв настройки посреди подготовки к экзамену,
 * человек должен вернуться к экзамену, а не к базе.
 */
export function programForRoute(routeName, fallback = 'foundation') {
  if (appForRoute(routeName) !== 'english') return fallback;
  return ['exam', 'exam-skills', 'exam-mocks', 'exam-errors', 'exam-readiness'].includes(primarySection(routeName))
    ? 'exam'
    : 'foundation';
}

/** Быстрые переходы между связанными способами учиться или повторять. */
export function sectionTabs(routeName) {
  return SECTION_TABS[primarySection(routeName)] || [];
}

export function parseRoute(target) {
  const [name, param] = String(target).split(':');
  return { name, param: param || null };
}

/**
 * Возвращает безопасный маршрут из hash. Неизвестные адреса — и старые
 * #/home и #/notes убранных разделов — ведут на обзор английского.
 * Старый адрес раздела с компьютера (#/center) ведёт туда, куда раздел его перенёс.
 */
export function routeFromHash(hash, fallback = 'dashboard') {
  const target = String(hash || '').replace(/^#\/?/, '');
  const route = parseRoute(target || fallback);
  route.name = INTERNAL_ROUTE[route.name] || route.name;
  const alias = extensionAlias(route.name);
  if (alias) return { name: alias.name, param: alias.param };
  return isRoute(route.name) ? route : parseRoute(fallback);
}

/** Собирает адрес GitHub Pages без зависимости от настройки сервера. */
export function routeHash(target) {
  const { name, param } = typeof target === 'string' ? parseRoute(target) : target;
  const publicName = PUBLIC_ROUTE[name] || name;
  return `#/${publicName}${param ? `:${param}` : ''}`;
}

export function routeTarget(route) {
  return `${route.name}${route.param ? `:${route.param}` : ''}`;
}
