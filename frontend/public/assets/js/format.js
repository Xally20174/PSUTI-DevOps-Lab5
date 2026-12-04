/** Форматирование дат, цен и подписей предметной области. */

export const CITY_TIMEZONE = 'Europe/Moscow';

const dateShortFmt = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  timeZone: CITY_TIMEZONE,
});

const dateLongFmt = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: CITY_TIMEZONE,
});

const timeFmt = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: CITY_TIMEZONE,
});

const monthFmt = new Intl.DateTimeFormat('ru-RU', {
  month: 'short',
  timeZone: CITY_TIMEZONE,
});

const numberFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const decimalFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

const STATUS_LABELS = {
  published: 'Опубликовано',
  draft: 'Черновик',
  cancelled: 'Отменено',
  archived: 'В архиве',
  confirmed: 'Подтверждена',
};

export function formatDate(iso) {
  return iso ? dateLongFmt.format(new Date(iso)) : '—';
}

export function formatDateShort(iso) {
  return iso ? dateShortFmt.format(new Date(iso)) : '—';
}

export function formatTime(iso) {
  return iso ? timeFmt.format(new Date(iso)) : '—';
}

export function formatDateTime(iso) {
  return iso ? `${dateShortFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}` : '—';
}

export function formatDateTimeFull(iso) {
  return iso ? `${dateLongFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}` : '—';
}

export function formatMonth(iso) {
  return iso ? monthFmt.format(new Date(iso)).replace('.', '') : '—';
}

export function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return numberFmt.format(Number(value));
}

export function formatDecimal(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return decimalFmt.format(Number(value));
}

export function formatPrice(value) {
  if (value === null || value === undefined) return '—';
  const number = Number(value);
  if (number === 0) return 'Бесплатно';
  return `${numberFmt.format(number)} ₽`;
}

export function formatPercent(value) {
  if (value === null || value === undefined) return '—';
  return `${decimalFmt.format(Number(value))}%`;
}

export function formatDistance(meters) {
  if (meters === null || meters === undefined) return '—';
  const value = Number(meters);
  if (value < 1000) return `${Math.round(value)} м`;
  return `${decimalFmt.format(value / 1000)} км`;
}

export function formatWeekday(iso) {
  if (!iso) return '';
  const name = new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    timeZone: CITY_TIMEZONE,
  }).format(new Date(iso));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function formatHour(hour) {
  const value = Number(hour);
  if (Number.isNaN(value)) return String(hour);
  return `${String(value).padStart(2, '0')}:00`;
}

export function statusLabel(status) {
  return STATUS_LABELS[status] ?? status ?? '—';
}

export function genreLabel(code, catalogs) {
  return catalogs?.genres?.get(code) ?? code ?? '—';
}

export function districtLabel(code, catalogs) {
  return catalogs?.districts?.get(code) ?? code ?? '—';
}

export function ageLabel(age) {
  if (age === null || age === undefined) return '—';
  return Number(age) === 0 ? '0+' : `${age}+`;
}

export function plural(count, forms) {
  const value = Math.abs(Number(count)) % 100;
  const last = value % 10;
  if (value > 10 && value < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

export function truncate(value, limit = 160) {
  const text = String(value ?? '');
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

export function durationHours(startsAt, endsAt) {
  if (!startsAt || !endsAt) return '—';
  const hours = (new Date(endsAt) - new Date(startsAt)) / 36e5;
  if (hours < 1) return `${Math.round(hours * 60)} мин`;
  return `${formatDecimal(hours)} ч`;
}

/** Цвет жанра: используется в акцентах карточек и точках на карте. */
const GENRE_COLORS = {
  concert: '#7c3aed',
  theatre: '#db2777',
  standup: '#ea580c',
  lecture: '#0891b2',
  exhibition: '#0d9488',
  festival: '#ca8a04',
  cinema: '#2563eb',
  workshop: '#4f46e5',
  excursion: '#059669',
};

export function genreColor(code) {
  return GENRE_COLORS[code] ?? '#4f46e5';
}

export function daysUntil(iso, reference) {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - new Date(reference).getTime();
  return Math.round(diff / 864e5);
}

export function relativeDay(iso, reference) {
  const days = daysUntil(iso, reference);
  if (days === null || Number.isNaN(days)) return '';
  if (days === 0) return 'сегодня';
  if (days === 1) return 'завтра';
  if (days === -1) return 'вчера';
  if (days > 1) return `через ${days} ${plural(days, ['день', 'дня', 'дней'])}`;
  return `${Math.abs(days)} ${plural(Math.abs(days), ['день', 'дня', 'дней'])} назад`;
}

/** Дата в формате YYYY-MM-DD для input[type=date] и query-параметров. */
export function toDateInput(iso) {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: CITY_TIMEZONE,
  }).format(new Date(iso));
  return parts;
}

/** Локальная полночь выбранного дня в часовом поясе города, в ISO с offset. */
export function dateInputToIso(value, { endOfDay = false } = {}) {
  if (!value) return undefined;
  if (!endOfDay) return `${value}T00:00:00+03:00`;
  // Конец диапазона — начало следующего дня: сервер сравнивает starts_at < starts_to.
  const date = new Date(`${value}T00:00:00+03:00`);
  date.setUTCDate(date.getUTCDate() + 1);
  const next = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: CITY_TIMEZONE,
  }).format(date);
  return `${next}T00:00:00+03:00`;
}
