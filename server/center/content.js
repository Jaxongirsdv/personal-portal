// Содержимое «Рабочего центра» — материалы, каталог и настройки. Оно личное и хранится
// вне портала (в частном репозитории), поэтому портал только читает его с диска.
//
//   projects.json — материалы: [{ id, title, area, summary, status, url, library, needed }]
//   catalog.json  — проекты: [{ id, title?, summary?, sections?: { "Раздел": [id материалов] } }]
//   center.json   — необязательные настройки:
//     sample        — задача-пример, пока её не сохранят;
//     linked        — материалы карточки по умолчанию: { проект: [материалы] };
//     presets       — готовые карточки проекта: { проект: [{ label, title, next_step, materials }] };
//     legacy_links  — старые внешние ссылки на материалы: { url: материал };
//     portal_links  — материалы, ставшие разделами портала: { материал: "#/адрес" }.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const readJsonFile = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));

export const hasContent = (dir) => Boolean(dir) && existsSync(join(dir, 'projects.json')) && existsSync(join(dir, 'catalog.json'));

export function loadConfig(dir) {
  const file = join(dir, 'center.json');
  const config = existsSync(file) ? readJsonFile(file) : {};
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('center.json: ожидается объект');
  const map = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  return {
    sample: config.sample && typeof config.sample === 'object' ? config.sample : null,
    linked: map(config.linked), presets: map(config.presets),
    legacy: map(config.legacy_links), portal: map(config.portal_links),
  };
}

export const loadMaterials = (dir) => readJsonFile(join(dir, 'projects.json'));

/** Проекты с разделами. Каждый материал должен быть ровно в одном разделе. */
export function loadCatalog(dir, config = loadConfig(dir)) {
  const materials = new Map(loadMaterials(dir).map((m) => [m.id, m]));
  const groups = readJsonFile(join(dir, 'catalog.json'));
  const used = new Set();
  const projects = groups.map((group) => {
    const primary = materials.get(group.id);
    if (!primary) throw new Error(`Invalid catalog project: ${group.id}`);
    const sections = Object.entries(group.sections ?? { Материалы: [primary.id] }).map(([title, ids]) => {
      for (const key of ids) {
        if (used.has(key) || !materials.has(key)) throw new Error(`Invalid catalog membership: ${key}`);
        used.add(key);
      }
      return {
        title,
        materials: ids.map((key) => {
          const m = materials.get(key);
          const portal = config.portal[key];
          return typeof portal === 'string' && /^#\/[\w/-]*$/.test(portal) ? { ...m, portal } : m;
        }),
      };
    });
    const presets = Array.isArray(config.presets[primary.id]) ? config.presets[primary.id] : [];
    return {
      id: primary.id, area: primary.area, title: group.title ?? primary.title,
      summary: group.summary ?? primary.summary, sections, presets,
    };
  });
  if (used.size !== materials.size) throw new Error('Catalog has unassigned materials');
  return projects;
}
