// Ответ модели для раздела «Учительская»: проверка запроса, разбор ответа и тестовые ответы.
import test from 'node:test';
import assert from 'node:assert/strict';
import { askError, askSystem, parseAnswer, mockAnswer } from '../server/ask.js';

const REVIEW = {
  corrected: { type: 'string' },
  errors: {
    type: 'array',
    items: {
      type: 'object',
      properties: { original: { type: 'string' }, fixed: { type: 'string' } },
      required: ['original', 'fixed'],
    },
  },
  level: { type: 'string', enum: ['A1', 'A2'] },
};
const REQUIRED = ['corrected', 'errors', 'level'];
const request = (over = {}) => ({ system: 'Ты учитель', prompt: 'Проверь: I has a cat', schema: REVIEW, required: REQUIRED, ...over });

test('нормальный запрос портала принимается', () => {
  assert.equal(askError(request()), null);
});

test('неполный или странный запрос отклоняется с понятной причиной', () => {
  assert.match(askError(null), /JSON-объект/);
  assert.match(askError([]), /JSON-объект/);
  assert.match(askError(request({ system: '  ' })), /system/);
  assert.match(askError(request({ prompt: 42 })), /prompt/);
  assert.match(askError(request({ schema: {} })), /schema/);
  assert.match(askError(request({ schema: { a: { type: 'function' } }, required: [] })), /тип поля a/);
  assert.match(askError(request({ required: ['нет-такого'] })), /required/);
  assert.match(askError(request({ required: 'corrected' })), /required/);
  // Поле из прототипа объекта — не поле формы
  assert.match(askError(request({ required: ['constructor'] })), /required/);
});

test('инструкция модели: своя плюс форма ответа', () => {
  const system = askSystem('Ты учитель', REVIEW, REQUIRED);
  assert.ok(system.startsWith('Ты учитель'));
  assert.match(system, /один JSON-объект/);
  assert.ok(system.includes('"corrected"') && system.includes('"required"'));
});

test('JSON достаётся и из ``` и из фразы вокруг', () => {
  const answer = { corrected: 'I have a cat', errors: [{ original: 'has', fixed: 'have' }], level: 'A1' };
  assert.deepEqual(parseAnswer(JSON.stringify(answer), REVIEW, REQUIRED), answer);
  assert.deepEqual(parseAnswer('```json\n' + JSON.stringify(answer) + '\n```', REVIEW, REQUIRED), answer);
  assert.deepEqual(parseAnswer('Вот разбор:\n' + JSON.stringify(answer) + '\nУдачи!', REVIEW, REQUIRED), answer);
});

test('ответ не по форме — ошибка, а не пустой разбор', () => {
  assert.throws(() => parseAnswer('Не могу ответить', REVIEW, REQUIRED), /нет JSON-объекта/);
  assert.throws(() => parseAnswer('{ сломано', REVIEW, REQUIRED), /нет JSON-объекта/);
  assert.throws(() => parseAnswer('[1, 2]', REVIEW, REQUIRED), /нет JSON-объекта/);
  assert.throws(() => parseAnswer('{"corrected":"x","level":"A1"}', REVIEW, REQUIRED), /поля errors/);
  assert.throws(() => parseAnswer('{"corrected":5,"errors":[],"level":"A1"}', REVIEW, REQUIRED), /поля corrected/);
});

test('мусор в списке ошибок отбрасывается', () => {
  const raw = JSON.stringify({ corrected: 'x', errors: ['строка', null, { original: 'a', fixed: 'b' }, [1]], level: 'A1' });
  assert.deepEqual(parseAnswer(raw, REVIEW, REQUIRED).errors, [{ original: 'a', fixed: 'b' }]);
});

test('тестовый ответ повторяет форму: строки, варианты, списки и вложенные объекты', () => {
  const answer = mockAnswer({
    ...REVIEW,
    correction: { type: 'object', properties: { fixed: { type: 'string' }, ok: { type: 'boolean' } } },
    score: { type: 'integer' },
  });
  assert.equal(answer.corrected, 'Тест: corrected');
  assert.equal(answer.level, 'A1', 'из вариантов — первый');
  assert.deepEqual(answer.errors, [{ original: 'Тест: original', fixed: 'Тест: fixed' }]);
  assert.deepEqual(answer.correction, { fixed: 'Тест: fixed', ok: false });
  assert.equal(answer.score, 1);
  // Тестовый ответ проходит ту же проверку, что и настоящий
  assert.deepEqual(parseAnswer(JSON.stringify(answer), REVIEW, REQUIRED).errors, answer.errors);
});

test('глубоко вложенная форма не уводит тестовый ответ в бесконечность', () => {
  const deep = { type: 'array', items: { type: 'array', items: { type: 'array', items: { type: 'array', items: { type: 'string' } } } } };
  assert.deepEqual(mockAnswer({ deep }).deep, [[[[]]]]);
});
