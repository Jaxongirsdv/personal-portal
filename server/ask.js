// Ответ модели для раздела «Учительская» в «Личном портале»: разбор письма и реплики в разговоре.
//
// Портал присылает инструкцию (system), задание (prompt) и форму ответа: schema — поля JSON-объекта,
// required — обязательные из них. Офис спрашивает Claude так же, как своих агентов (подписка Claude Code
// или ключ API из .env), но без инструментов, и возвращает готовый объект. Ключ в браузере не нужен.

export const ASK_MODEL = 'claude-sonnet-5-5';
export const ASK_MAX_BYTES = 256 * 1024;

const TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object']);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Проверяет запрос портала. Возвращает текст ошибки или null, если всё в порядке. */
export function askError(req) {
  if (!isObject(req)) return 'Нужен JSON-объект с полями system, prompt, schema и required';
  const { system, prompt, schema, required } = req;
  if (typeof system !== 'string' || !system.trim()) return 'Нет инструкции для модели (system)';
  if (typeof prompt !== 'string' || !prompt.trim()) return 'Нет задания для модели (prompt)';
  if (!isObject(schema) || !Object.keys(schema).length) return 'Нет формы ответа (schema)';
  for (const [key, field] of Object.entries(schema)) {
    if (!isObject(field) || !TYPES.has(field.type)) return `Неизвестный тип поля ${key} в форме ответа`;
  }
  if (!Array.isArray(required) || !required.every((k) => typeof k === 'string' && Object.hasOwn(schema, k))) {
    return 'Обязательные поля (required) должны быть из формы ответа';
  }
  return null;
}

/** Инструкция для модели: её собственная плюс требование ответить одним JSON-объектом по схеме. */
export function askSystem(system, schema, required) {
  const shape = JSON.stringify({ type: 'object', properties: schema, required }, null, 1);
  return `${system}

Формат ответа: один JSON-объект по этой JSON-схеме. Без пояснений до и после него и без блока \`\`\`.
${shape}`;
}

/**
 * Достаёт объект из ответа модели и сверяет обязательные поля с формой.
 * Модель иногда оборачивает JSON в ``` или пишет фразу перед ним — это не ошибка.
 */
export function parseAnswer(raw, schema, required) {
  const text = String(raw ?? '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  let value = null;
  if (start >= 0 && end > start) {
    try { value = JSON.parse(text.slice(start, end + 1)); } catch { value = null; }
  }
  if (!isObject(value)) throw new Error('Модель ответила не по форме: в ответе нет JSON-объекта. Попробуйте ещё раз.');
  for (const key of required) {
    if (!fits(value[key], schema[key])) throw new Error(`Модель ответила не по форме: нет поля ${key}. Попробуйте ещё раз.`);
  }
  // Список объектов (например, ошибки в письме): строки и прочий мусор вместо объектов портал не покажет
  for (const [key, field] of Object.entries(schema)) {
    if (field.type === 'array' && field.items?.type === 'object' && Array.isArray(value[key])) {
      value[key] = value[key].filter(isObject);
    }
  }
  return value;
}

function fits(value, field) {
  switch (field?.type) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return Number.isInteger(value);
    case 'boolean': return typeof value === 'boolean';
    case 'array': return Array.isArray(value);
    case 'object': return isObject(value);
    default: return value !== undefined;
  }
}

/** Ответ тестового режима (AI_OFFICE_MOCK): объект нужной формы из заглушек, без обращения к Claude. */
export function mockAnswer(schema) {
  return Object.fromEntries(Object.entries(schema).map(([key, field]) => [key, mockValue(field, key, 0)]));
}

function mockValue(field, key, depth) {
  if (Array.isArray(field?.enum) && field.enum.length) return field.enum[0];
  switch (field?.type) {
    case 'string': return `Тест: ${key}`;
    case 'number':
    case 'integer': return 1;
    case 'boolean': return false;
    case 'array': return depth < 3 && field.items ? [mockValue(field.items, key, depth + 1)] : [];
    case 'object':
      return Object.fromEntries(
        Object.entries(depth < 3 ? field.properties || {} : {}).map(([k, f]) => [k, mockValue(f, k, depth + 1)]),
      );
    default: return null;
  }
}
