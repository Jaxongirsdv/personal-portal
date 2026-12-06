// Разделы, которые сервер ИИ-офиса добавляет в «Личный портал».
//
// Портал загружает этот файл, только когда открыт с этого компьютера, и передаёт
// в register() свои функции: подключить раздел, перейти по адресу, создать заметку, подключить модель.
// Сервер отдаёт этот файл как /extensions.js, а остальную папку portal/ — по адресам /office/…
import { createOfficeSection } from './office/section.js';
import { officeAiProvider } from './office/english.js';

export default async function register(portal) {
  // Модель — первой: раздел офиса может не подключиться, а английскому он не нужен
  portal.registerAiProvider?.(officeAiProvider);
  portal.registerSection(await createOfficeSection(portal));
}
