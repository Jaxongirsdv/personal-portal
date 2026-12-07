// Действия встроенных модулей «Рабочего центра»: /api/modules/<модуль>/<действие>.
// Перенесено с Python (module_api.py). Локальные модели — через Ollama, личный чат — через OpenAI
// (ключ OPENAI_API_KEY в окружении сервера). ИИ-офис теперь раздел портала, прокси к нему не нужен.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ChatStore } from './chat-store.js';
import { askLocalModel, clean, InputError, MODEL_ROWS, parseCsv, reportBaseline } from './fieldnote.js';

const B1_TUTOR = 'You are a B1 English conversation tutor. Ask one question at a time in English and wait. ' +
  'After each reply correct one or two important errors, explain briefly in Russian, then ask one next question. ' +
  'Increase difficulty after two confident answers. If the learner struggles, rephrase or give a hint. ' +
  'On request end the session and list phrases to review. Default duration 5–10 minutes.';
const ASTRA = 'Ты — Астра, доброжелательная и честная собеседница. Отвечай на русском, если пользователь не попросил другой язык.';

class ServiceError extends Error {}

/**
 * ollama — адрес Ollama, fetch — для тестов, env — окружение (OPENAI_API_KEY, OPENAI_MODEL).
 * Возвращает handle(req, res, module, route).
 */
export function createModules({ dataDir, json, readJson, ollama = 'http://127.0.0.1:11434', fetch: fetchImpl = fetch, env = process.env }) {
  let chats;
  const chatStore = () => {
    if (!chats) {
      mkdirSync(dataDir, { recursive: true });
      chats = new ChatStore(join(dataDir, 'assistant.db'));
    }
    return chats;
  };

  async function request(url, payload, { headers = {}, timeout = 45000 } = {}) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: payload === undefined ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        signal: AbortSignal.timeout(timeout),
      });
    } catch { throw new ServiceError(); }
    if (!res.ok) throw new ServiceError();
    try { return await res.json(); } catch { throw new ServiceError(); }
  }

  async function models() {
    try { return (await request(`${ollama}/api/tags`, undefined, { timeout: 2000 })).models ?? []; }
    catch { return []; }
  }
  const modelNames = async () => (await models()).map((m) => m.name);
  const chat = (payload) => request(`${ollama}/api/chat`, payload, { timeout: 120000 });

  async function object(req, limit = 4 * 1024 * 1024) {
    const { value, tooBig } = await readJson(req, limit);
    if (tooBig) throw new InputError('Слишком большой запрос.');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InputError('Ожидается объект JSON.');
    return value;
  }
  const history = (list, keep, limit) => (Array.isArray(list) ? list : []).slice(-keep)
    .filter((m) => m && typeof m === 'object' && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, limit) }));

  const actions = {
    'english-skill': {
      async 'POST practice'(req) {
        const body = await object(req);
        if (typeof body.model !== 'string' || !(await modelNames()).includes(body.model)) {
          throw new InputError('Выберите установленную модель Ollama.');
        }
        if (body.messages !== undefined && !Array.isArray(body.messages)) throw new InputError('Нужен диалог.');
        // Как прежде: последние 36 реплик, каждая не длиннее 6000 символов
        const turns = history(body.messages, 36, 6000);
        const res = await chat({ model: body.model, stream: false, messages: [{ role: 'system', content: B1_TUTOR }, ...turns] });
        return [200, { answer: res.message.content }];
      },
    },
    fieldnote: {
      async 'GET status'() {
        const names = await modelNames();
        return [200, { ollama_available: names.length > 0, models: names }];
      },
      async 'POST analyze'(req) {
        const body = await object(req, 2_200_000);
        const rows = parseCsv(body.csv);
        const baseline = reportBaseline(rows);
        const model = clean(body.model ?? '', 120);
        let report = { ...baseline };
        let mode = 'rules';
        let notice = 'Разбор журнала по локальным правилам.';
        if (model) {
          try {
            Object.assign(report, await askLocalModel(model, rows, baseline, { chat, models: modelNames }));
            mode = 'ollama';
            notice = `Разбор выполнен локальной моделью ${model}.`;
          } catch {
            report = { ...baseline };
            notice = 'Модель недоступна. Показан разбор по правилам.';
          }
        }
        Object.assign(report, {
          mode, model: mode === 'ollama' ? model : '', notice, records_preview: rows.slice(0, 8),
          rows_sent_to_model: mode === 'ollama' ? Math.min(rows.length, MODEL_ROWS) : 0,
        });
        return [200, report];
      },
    },
    'astra-local': {
      async 'GET status'() {
        const found = await models();
        return [200, {
          available: found.length > 0,
          models: found.map((m) => ({ name: m.name, size: m.size ?? 0, parameterSize: m.details?.parameter_size ?? '' })),
        }];
      },
      async 'POST chat'(req) {
        const body = await object(req);
        const messages = history(body.messages, 16, 12000);
        if (typeof body.model !== 'string' || !body.model || !messages.length || messages.at(-1).role !== 'user') {
          throw new InputError('Выберите модель и введите сообщение.');
        }
        const reply = await chat({ model: body.model, stream: false, messages: [{ role: 'system', content: ASTRA }, ...messages] });
        return [200, { answer: reply.message.content, model: body.model }];
      },
    },
    'personal-ai': {
      async 'GET chats'() {
        return [200, { chats: chatStore().list(), configured: Boolean(env.OPENAI_API_KEY?.trim()) }];
      },
      async 'POST chats'() {
        return [200, { id: chatStore().create() }];
      },
    },
  };

  async function personalChat(req, method, id) {
    const store = chatStore();
    if (!store.has(id)) return [404, { error: 'Чат не найден.' }];
    if (method === 'GET') return [200, store.messages(id)];
    const body = await object(req);
    if (typeof body.message !== 'string' || !body.message.trim()) throw new InputError('Введите сообщение.');
    const key = env.OPENAI_API_KEY?.trim();
    if (!key) return [503, { error: 'Для ответов задайте OPENAI_API_KEY в окружении сервера.' }];
    const past = store.messages(id).slice(-39).map(({ role, content }) => ({ role, content }));
    const result = await request('https://api.openai.com/v1/responses', {
      model: env.OPENAI_MODEL || 'gpt-4o-mini', input: [...past, { role: 'user', content: body.message }], store: false,
    }, { headers: { Authorization: `Bearer ${key}` }, timeout: 90000 });
    const reply = (result.output ?? []).flatMap((item) => item.content ?? [])
      .filter((p) => p.type === 'output_text').map((p) => p.text ?? '').join('\n').trim();
    if (!reply) throw new InputError('Провайдер вернул пустой ответ.');
    store.addExchange(id, body.message, reply);
    return [200, { reply }];
  }

  async function handle(req, res, module, route) {
    if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'Метод не поддерживается.' });
    try {
      let result;
      const chatRoute = module === 'personal-ai' && /^chats\/[\w-]+$/.exec(route);
      if (chatRoute) result = await personalChat(req, req.method, route.slice(6));
      else {
        const action = actions[module]?.[`${req.method} ${route}`];
        if (!action) return json(res, 404, { error: 'Действие не найдено.' });
        result = await action(req);
      }
      return json(res, ...result);
    } catch (e) {
      if (e instanceof InputError) return json(res, 400, { error: e.message });
      if (e instanceof ServiceError || e?.name === 'TypeError') return json(res, 503, { error: 'Сервис модели недоступен. Проверьте его настройку.' });
      throw e;
    }
  }
  handle.close = () => { chats?.close(); chats = undefined; };
  return handle;
}
