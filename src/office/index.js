// ИИ-офис в портале: раздел и модель для письма и разговора, а рядом — «Учительская» и «Рабочий центр».
//
// Портал загружает этот модуль отдельным куском сборки и только на этом компьютере (localhost).
// Работает офис, когда портал открыт с его сервера (npm start, http://localhost:3300):
// при разработке (npm run dev) и в сохранённой копии без сервера раздела нет.
import './section.css';
import { createOfficeSection } from './section.js';
import { officeAiProvider } from './english.js';
import { createClassroomSection } from '../classroom/section.js';
import { createCenterSection } from '../center/section.js';

export default async function register(portal) {
  const section = await createOfficeSection(portal);
  if (!section) return;
  // Модель — первой: если раздел не подключится, английскому он не нужен
  portal.registerAiProvider(officeAiProvider);
  portal.registerSection(section);
  portal.registerSection(createClassroomSection());
  const center = await createCenterSection();
  if (center) portal.registerSection(center);
}
