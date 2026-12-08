// Модель для «Учительской» на этом компьютере: письмо проверяет Анна, разговор ведёт Эмма — через
// сервер портала и подписку Claude, поэтому ключ в браузере не нужен. Портал зовёт ask() с тем же запросом,
// что и у своих моделей: инструкция, задание и форма ответа.

const START_HINT = 'Запустите его: npm start в папке портала.';

/** Ошибка с готовым текстом для ученика: портал покажет его как есть. */
function officeError(message, status = 0) {
  const err = new Error(message);
  err.status = status;
  err.userMessage = message;
  return err;
}

export const officeAiProvider = {
  id: 'office',
  label: 'Claude на этом компьютере',
  note: 'Анна и Эмма отвечают через сервер портала и вашу подписку Claude: ключ не нужен. Работает, пока портал запущен на этом компьютере.',
  async ask({ system, prompt, schema, required }) {
    let response;
    try {
      response = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ system, prompt, schema, required }),
      });
    } catch {
      throw officeError(`Сервер ИИ-офиса не отвечает. ${START_HINT}`);
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.answer) {
      throw officeError(data?.error || `Сервер ИИ-офиса ответил ошибкой ${response.status}. ${START_HINT}`, response.status);
    }
    return data.answer;
  },
};
