/**
 * Разделы с этого компьютера.
 *
 * Некоторым разделам нужен сервер на самом компьютере: ИИ-офису, например,
 * чтобы запускать агентов. Его код — отдельный кусок сборки (src/office),
 * и портал загружает его, только когда открыт с этого компьютера (localhost).
 * На GitHub Pages и на телефоне таких разделов нет, и в меню они не
 * появляются: пустых разделов портал не показывает.
 *
 * Модуль ничего не импортирует, поэтому им могут пользоваться и меню,
 * и маршруты, не замыкаясь друг на друга.
 */

const ID = /^[a-z][a-z0-9-]{1,23}$/;
const PARAM = /^[\w-]{0,64}$/;
const LESSON = /^[a-z0-9]{1,8}(-[a-z0-9]{1,8}){1,4}$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOAD_TIMEOUT = 3000;

const sections = new Map();
const aliases = new Map(); // старый адрес → { name, param } раздела

/** Открыт ли портал с этого компьютера. */
export function isLocalHost(hostname) {
  return LOCAL_HOSTS.has(String(hostname || '').toLowerCase());
}

/**
 * Подключает раздел. reserved(id) отвечает, занято ли имя встроенным экраном:
 * встроенные разделы раздел с компьютера подменить не может.
 *
 * Что описывает раздел:
 * - id, icon, label — пункт меню и адрес #/<id>;
 * - parent — встроенный раздел, внутри которого он живёт вкладкой, а не
 *   пунктом главного меню: учителя — вкладка «Учительской». Какие разделы
 *   принимают вкладки, говорит parents;
 * - aliases — старые адреса, которые ведут в раздел: { center: 'tasks' }
 *   открывает по #/center экран #/<id>:tasks;
 * - lessons — занятия раздела к урокам курса: [{ lesson, param, label, note }].
 *   Урок lesson показывает кнопку label, она открывает #/<id>:<param>;
 *   note — о чём занятие. Так урок «Past Simple» ведёт к учителю на ту же тему;
 * - render(param) — разметка экрана строкой;
 * - mount(root, param) — оживить экран после отрисовки, root — его контейнер;
 * - unmount() — портал уходит с раздела.
 */
export function registerSection(section, { reserved = () => false, parents = [] } = {}) {
  const id = String(section?.id ?? '');
  const taken = (name) => !ID.test(name) || reserved(name) || sections.has(name) || aliases.has(name);
  if (taken(id)) {
    throw new Error(`Раздел «${id}» не подключить: имя недопустимо или уже занято`);
  }
  if (typeof section.render !== 'function') {
    throw new Error(`Раздел «${id}» не подключить: у него нет render()`);
  }
  const parent = section.parent ? String(section.parent) : null;
  if (parent !== null && !parents.includes(parent)) {
    throw new Error(`Раздел «${id}» не подключить: вкладкой в «${parent}» его не поставить`);
  }
  const own = Object.entries(section.aliases && typeof section.aliases === 'object' ? section.aliases : {});
  for (const [name, param] of own) {
    if (taken(name) || name === id || !PARAM.test(String(param ?? ''))) {
      throw new Error(`Раздел «${id}» не подключить: старый адрес «${name}» недопустим или уже занят`);
    }
  }
  const lessons = (Array.isArray(section.lessons) ? section.lessons : []).map((link) => {
    const text = (value, max) => (typeof value === 'string' && value.trim().length <= max ? value.trim() : null);
    const entry = {
      lesson: String(link?.lesson ?? ''), param: String(link?.param ?? ''),
      label: text(link?.label, 60), note: text(link?.note ?? '', 120),
    };
    if (!LESSON.test(entry.lesson) || !PARAM.test(entry.param) || !entry.label || entry.note === null) {
      throw new Error(`Раздел «${id}» не подключить: занятие к уроку «${entry.lesson}» описано неверно`);
    }
    return Object.freeze(entry);
  });
  for (const [name, param] of own) aliases.set(name, Object.freeze({ name: id, param: param ? String(param) : null }));
  const optional = (name) => (typeof section[name] === 'function' ? section[name] : null);
  sections.set(id, Object.freeze({
    id,
    icon: String(section.icon || '🧩'),
    label: String(section.label || id),
    parent,
    lessons: Object.freeze(lessons),
    render: section.render,
    mount: optional('mount'),
    unmount: optional('unmount'),
  }));
}

export function extensionSections() {
  return [...sections.values()];
}

export function extensionSection(id) {
  return sections.get(id) || null;
}

/** Куда ведёт старый адрес раздела: { name, param } или null. */
export function extensionAlias(name) {
  return aliases.get(name) || null;
}

/** Занятия разделов к уроку курса: [{ route, label, note, icon }] — route для data-nav. */
export function extensionLessonLinks(lessonId) {
  return [...sections.values()].flatMap((section) => section.lessons
    .filter((link) => link.lesson === lessonId)
    .map((link) => ({
      route: link.param ? `${section.id}:${link.param}` : section.id,
      label: link.label, note: link.note, icon: section.icon,
    })));
}

/** Только для тестов: начать с пустого списка. */
export function resetExtensions() {
  sections.clear();
  aliases.clear();
}

/**
 * Загружает разделы с этого компьютера и отвечает, подключились ли они.
 *
 * load() возвращает модуль с функцией register(api) по умолчанию. Модуль
 * сам решает, подключаться ли: без сервера офиса он ничего не регистрирует.
 * Не загрузился — портал остаётся обычным. Сломанный раздел тоже не должен
 * ронять портал: ошибка уходит в консоль, остальное работает.
 */
export async function loadExtensions({ hostname, api, load, timeout = LOAD_TIMEOUT }) {
  if (!isLocalHost(hostname)) return false;

  let timer;
  const expire = new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeout); });
  try {
    let module;
    try {
      // Завис сервер — портал всё равно открывается, просто без его разделов
      module = await Promise.race([load(), expire]);
    } catch {
      return false;
    }
    if (typeof module?.default !== 'function') return false;
    try {
      await module.default(api);
      return true;
    } catch (err) {
      console.error('Раздел с этого компьютера не подключился:', err);
      return false;
    }
  } finally {
    clearTimeout(timer);
  }
}
