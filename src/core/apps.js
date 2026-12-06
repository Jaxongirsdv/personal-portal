/**
 * Разделы личного портала — его главное меню.
 *
 * Раздел попадает сюда, только когда он уже работает: пустой экран
 * «скоро будет» в меню только мешает. Задачи и ИИ-офис появятся здесь,
 * когда переедут.
 *
 * «Сегодня» — общий экран, который собирает главное из всех разделов.
 * Настройки к разделам не относятся и стоят в меню отдельно.
 *
 * Всё, что не принадлежит порталу, считается английским. Так старые
 * адреса и закладки английского открывают ровно то, что открывали раньше.
 */

export const APPS = [
  { id: 'home', icon: '☀️', label: 'Сегодня' },
  { id: 'english', icon: '🎓', label: 'Английский' },
  { id: 'notes', icon: '🧠', label: 'Заметки' },
];

export const SETTINGS = { id: 'settings', icon: '⚙️', label: 'Настройки' };

/** Экраны портала. Остальные адреса принадлежат английскому. */
export const PORTAL_ROUTES = ['home', 'notes', 'settings'];

export function appForRoute(routeName) {
  return PORTAL_ROUTES.includes(routeName) ? routeName : 'english';
}

export function appById(id) {
  return [...APPS, SETTINGS].find((app) => app.id === id) || APPS[0];
}

/**
 * Куда ведёт пункт меню. Английский открывается в той программе,
 * в которой человек занимался последним.
 */
export function appHome(appId, activeProgram = 'foundation') {
  if (appId === 'english') return activeProgram === 'exam' ? 'exam' : 'dashboard';
  return appById(appId).id;
}
