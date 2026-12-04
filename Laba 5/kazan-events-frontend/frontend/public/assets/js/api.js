/**
 * Клиент REST API «Казанские события».
 * Все запросы идут по относительным адресам: в контейнере их проксирует nginx.
 */

const API_BASE = '/api/v1';
const DEFAULT_TIMEOUT = 20000;

export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Собирает query-строку, пропуская пустые значения. */
export function queryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) search.set(key, value.join(','));
      continue;
    }
    search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

async function request(path, { method = 'GET', body, headers = {}, signal, timeout = DEFAULT_TIMEOUT } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const response = await fetch(path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      const error = payload?.error ?? {};
      throw new ApiError(
        response.status,
        error.code ?? `HTTP_${response.status}`,
        error.message ?? `Запрос завершился с кодом ${response.status}`,
        error.details ?? {},
      );
    }

    if (response.status === 204) return null;
    return await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === 'AbortError') {
      throw timedOut
        ? new ApiError(0, 'TIMEOUT', 'Сервер не ответил за отведённое время')
        : new ApiError(0, 'ABORTED', 'Запрос отменён');
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Не удалось связаться с сервером');
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const get = (path, params, options) => request(`${path}${queryString(params)}`, options);

export const api = {
  health: () => request('/health/ready', { timeout: 5000 }),
  live: () => request('/health/live', { timeout: 5000 }),

  meta: () => get(`${API_BASE}/meta`),
  summary: () => get(`${API_BASE}/dataset/summary`),
  genres: () => get(`${API_BASE}/meta/genres`),
  districts: () => get(`${API_BASE}/meta/districts`),
  ageRatings: () => get(`${API_BASE}/meta/age-ratings`),

  events: (params, options) => get(`${API_BASE}/events`, params, options),
  event: (id, options) => get(`${API_BASE}/events/${encodeURIComponent(id)}`, { include: 'venue,artist' }, options),
  nearby: (params, options) => get(`${API_BASE}/events/nearby`, params, options),
  eventsGeo: (params, options) => get(`${API_BASE}/events/geojson`, params, options),
  venuesGeo: (params, options) => get(`${API_BASE}/venues/geojson`, params, options),

  artists: (params) => get(`${API_BASE}/artists`, params),
  venues: (params) => get(`${API_BASE}/venues`, params),
  series: (params) => get(`${API_BASE}/series`, params),

  analyticsEvents: (params, options) => get(`${API_BASE}/analytics/events`, params, options),
  analyticsReservations: (params, options) =>
    get(`${API_BASE}/analytics/reservations`, params, options),

  reservations: (params, options) => get(`${API_BASE}/reservations`, params, options),
  reservation: (id) => get(`${API_BASE}/reservations/${encodeURIComponent(id)}`),

  /** Создание брони: сервер требует заголовок Idempotency-Key. */
  book: (payload, idempotencyKey) =>
    request(`${API_BASE}/reservations`, {
      method: 'POST',
      body: payload,
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  cancelReservation: (id) =>
    request(`${API_BASE}/reservations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { status: 'cancelled' },
    }),
};

/** Запрос отменён навигацией — такие ошибки не нужно показывать пользователю. */
export function isAbort(error) {
  return Boolean(error) && error.code === 'ABORTED';
}

/** Человекочитаемое описание ошибки API для уведомлений. */
export function describeError(error) {
  if (!(error instanceof ApiError)) return 'Неожиданная ошибка приложения';
  if (error.code === 'NETWORK_ERROR') {
    return 'Сервер недоступен. Проверьте, что контейнеры запущены (docker compose up -d).';
  }
  if (error.code === 'NOT_READY') {
    return 'База данных ещё инициализируется. Повторите попытку через несколько секунд.';
  }
  if (error.code === 'INSUFFICIENT_TICKETS') {
    const available = error.details?.available;
    return `Недостаточно билетов${available !== undefined ? `: свободно ${available}` : ''}.`;
  }
  if (error.code === 'EVENT_NOT_BOOKABLE') return 'Событие не опубликовано, бронирование недоступно.';
  if (error.code === 'IDEMPOTENCY_KEY_REQUIRED') return 'Не передан ключ идемпотентности.';
  return error.message || 'Запрос не выполнен';
}
