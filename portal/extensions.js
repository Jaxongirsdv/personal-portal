// Разделы, которые сервер ИИ-офиса добавляет в «Личный портал».
//
// Портал загружает этот файл, только когда открыт с этого компьютера, и передаёт
// в register() свои функции: подключить раздел, перейти по адресу, создать заметку.
// Сервер отдаёт этот файл как /extensions.js, а остальную папку portal/ — по адресам /office/…
import { createOfficeSection } from './office/section.js';

export default async function register(portal) {
  portal.registerSection(await createOfficeSection(portal));
}
