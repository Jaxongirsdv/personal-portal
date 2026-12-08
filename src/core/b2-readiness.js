import { B2_OBJECTIVE_PARTS } from '../data/b2-multilevel.js';
import { B2_WRITING_PARTS } from '../data/b2-writing.js';

export const EXAM_SKILLS = {
  Reading: { parts: B2_OBJECTIVE_PARTS.Reading, route: 'b2-reading' },
  Listening: { parts: B2_OBJECTIVE_PARTS.Listening, route: 'b2-listening' },
  Writing: { parts: B2_WRITING_PARTS, route: 'b2-writing' },
  Speaking: { parts: [{ id: 'recording' }], route: 'b2-speaking' },
};

/** Названия навыков для интерфейса. Ключи (Reading…) остаются внутренними: на них держится сохранённый прогресс. */
export const SKILL_RU = { Reading: 'Чтение', Listening: 'Аудирование', Writing: 'Письмо', Speaking: 'Говорение' };
export const skillName = (skill) => SKILL_RU[skill] || skill;

export function examReadiness(state, since = null) {
  const skills = {};
  for (const [skill, config] of Object.entries(EXAM_SKILLS)) {
    const stored = state?.b2Training?.[skill] || {};
    const completed = config.parts.filter((part) => {
      const result = stored[part.id];
      return result && (!since || (result.at || '') >= since);
    });
    const scores = completed.map((part) => stored[part.id].lastScore ?? stored[part.id].score ?? 0);
    skills[skill] = {
      completed: completed.length,
      total: config.parts.length,
      score: scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : 0,
      route: config.route,
    };
  }
  const firstIncomplete = Object.entries(skills).find(([, value]) => value.completed < value.total);
  const weakest = Object.entries(skills).sort((a, b) => a[1].score - b[1].score)[0];
  const ready = !firstIncomplete;
  const focus = firstIncomplete || weakest;
  const overall = Math.round(Object.values(skills).reduce((sum, value) => sum + value.score, 0) / Object.keys(skills).length);
  return { skills, ready, overall, focus: { skill: focus[0], ...focus[1] } };
}

/**
 * Один осмысленный шаг для сегодняшней экзаменационной тренировки.
 *
 * Полный план по датам полезен как ориентир, но не должен заставлять
 * повторять Reading, когда реальная проблема — уже пройденный Listening.
 * Сначала возвращаем к части ниже 70%, затем закрываем пробелы формата,
 * и только после полного покрытия работаем с самым слабым средним навыком.
 */
export function b2DailyFocus(state) {
  const readiness = examReadiness(state);
  const weakParts = [];

  for (const [skill, config] of Object.entries(EXAM_SKILLS)) {
    const stored = state?.b2Training?.[skill] || {};
    for (const part of config.parts) {
      const result = stored[part.id];
      if (!result) continue;
      const score = result.lastScore ?? result.score ?? 0;
      if (score < 70) weakParts.push({ skill, part, score, route: config.route });
    }
  }

  weakParts.sort((a, b) => a.score - b.score);
  if (weakParts.length) {
    const item = weakParts[0];
    return {
      kind: 'repair', skill: item.skill, route: item.route,
      title: `Исправить: ${skillName(item.skill)} — ${item.part.title || 'слабую часть'}`,
      text: `Последний результат — ${item.score}%. Повтори эту часть до перехода дальше.`,
      action: `Повторить: ${skillName(item.skill)}`,
    };
  }

  const incomplete = Object.entries(readiness.skills)
    .filter(([, item]) => item.completed < item.total)
    .sort((a, b) => (a[1].completed / a[1].total) - (b[1].completed / b[1].total))[0];
  if (incomplete) {
    const [skill, item] = incomplete;
    return {
      kind: 'coverage', skill, route: item.route,
      title: `${skillName(skill)}: часть ${item.completed + 1} из ${item.total}`,
      text: `Пройдено ${item.completed} из ${item.total} частей. Результат появится в карте готовности.`,
      action: `Тренировать: ${skillName(skill)}`,
    };
  }

  const item = readiness.focus;
  return {
    kind: 'strengthen', skill: item.skill, route: item.route,
    title: `Укрепить: ${skillName(item.skill)}`,
    text: `Все части пройдены. Самый низкий текущий средний результат — ${item.score}%.`,
    action: `Тренировать: ${skillName(item.skill)}`,
  };
}

/** Порог, с которого навык считается подтверждённым на B2. Совпадает с порогом «слабой части». */
export const B2_SKILL_PASS = 70;
/** Ниже B2, но уже уверенный B1. */
export const B1_SKILL_PASS = 50;

/**
 * Профиль по навыкам вместо одного среднего.
 *
 * Среднее прятало слабый навык за сильным: отличное чтение «вытягивало»
 * говорение. Здесь B2 подтверждается, только если каждый навык прошёл
 * все части и набрал порог. Это внутренняя оценка портала, а не сертификат.
 */
export function examProfile(state) {
  const { skills } = examReadiness(state);
  const profile = Object.entries(skills).map(([skill, item]) => {
    const covered = item.completed === item.total;
    let level = null;
    if (item.completed) level = covered && item.score >= B2_SKILL_PASS ? 'B2' : item.score >= B1_SKILL_PASS ? 'B1' : 'ниже B1';
    return { skill, name: skillName(skill), level, score: item.score, completed: item.completed, total: item.total, covered, route: item.route };
  });
  const confirmed = profile.filter((item) => item.level === 'B2');
  const measured = profile.filter((item) => item.level);
  const weakest = [...profile].sort((a, b) => (a.level ? a.score : -1) - (b.level ? b.score : -1))[0];
  const strongest = [...measured].sort((a, b) => b.score - a.score)[0] || null;
  return {
    skills: profile,
    confirmed: confirmed.length,
    total: profile.length,
    passed: confirmed.length === profile.length,
    measured: measured.length,
    weakest,
    strongest,
  };
}
