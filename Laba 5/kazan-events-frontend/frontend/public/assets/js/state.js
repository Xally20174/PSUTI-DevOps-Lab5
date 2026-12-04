/**
 * Общее состояние приложения: справочники, метаданные набора и кеш событий.
 * Справочники загружаются один раз при старте и переиспользуются всеми экранами.
 */

import { api } from './api.js';

export const catalogs = {
  genres: new Map(),
  districts: new Map(),
  ages: [],
};

export const store = {
  meta: null,
  summary: null,
  referenceTime: new Date(),
  eventCache: new Map(),
};

const FALLBACK_GENRES = [
  ['concert', 'Концерт'],
  ['theatre', 'Театр'],
  ['standup', 'Стендап'],
  ['lecture', 'Лекция'],
  ['exhibition', 'Выставка'],
  ['festival', 'Фестиваль'],
  ['cinema', 'Кино'],
  ['workshop', 'Мастер-класс'],
  ['excursion', 'Экскурсия'],
];

const FALLBACK_DISTRICTS = [
  ['AVIA', 'Авиастроительный район'],
  ['VAH', 'Вахитовский район'],
  ['KIR', 'Кировский район'],
  ['MOS', 'Московский район'],
  ['NSAV', 'Ново-Савиновский район'],
  ['PRIV', 'Приволжский район'],
  ['SOV', 'Советский район'],
];

export async function loadReferenceData() {
  const [meta, genres, districts, ages] = await Promise.allSettled([
    api.meta(),
    api.genres(),
    api.districts(),
    api.ageRatings(),
  ]);

  if (meta.status === 'fulfilled') {
    store.meta = meta.value;
    store.referenceTime = meta.value.reference_time
      ? new Date(meta.value.reference_time)
      : new Date();
  }

  const genreRows =
    genres.status === 'fulfilled' && Array.isArray(genres.value?.data)
      ? genres.value.data.map((item) => [item.code, item.name])
      : FALLBACK_GENRES;

  const districtRows =
    districts.status === 'fulfilled' && Array.isArray(districts.value?.data)
      ? districts.value.data.map((item) => [item.code, item.name])
      : FALLBACK_DISTRICTS;

  catalogs.genres = new Map(genreRows);
  catalogs.districts = new Map(districtRows);
  catalogs.ages =
    ages.status === 'fulfilled' && Array.isArray(ages.value?.data)
      ? ages.value.data.map((item) => Number(item.code))
      : [0, 6, 12, 16, 18];

  return { meta: store.meta, failed: meta.status === 'rejected' };
}

/** Возвращает событие из кеша или загружает его (нужно для таблицы броней). */
export async function getEventCached(id) {
  if (store.eventCache.has(id)) return store.eventCache.get(id);
  const event = await api.event(id);
  store.eventCache.set(id, event);
  return event;
}

/** Полная инвалидация кеша — после изменений данных. */
export function invalidateCache() {
  store.eventCache.clear();
}
