/**
 * Хеш-маршрутизатор: #/ , #/events/:id , #/map , #/reservations ,
 * #/analytics , #/dataset. Хеш выбран, чтобы статику можно было отдавать
 * любым веб-сервером без настройки fallback на стороне сервера.
 */

import { isAbort } from './api.js';
import { errorBox } from './components.js';

export function parseLocation() {
  const raw = (window.location.hash || '').replace(/^#/, '');
  const [pathPart, queryPart] = raw.split('?');
  return {
    path: pathPart && pathPart.startsWith('/') ? pathPart : `/${pathPart || ''}`,
    query: new URLSearchParams(queryPart || ''),
  };
}

export function buildHash(path, params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return `#${path}${query ? `?${query}` : ''}`;
}

export function navigate(path, params = {}) {
  window.location.hash = buildHash(path, params);
}

/** Обновляет query-параметры текущего маршрута без создания записи в истории. */
export function replaceQuery(params = {}) {
  const { path } = parseLocation();
  const next = buildHash(path, params);
  if (window.location.hash !== next) {
    window.history.replaceState(null, '', next);
  }
}

function matchRoute(routes, path) {
  const segments = path.split('/').filter(Boolean);
  for (const route of routes) {
    const routeSegments = route.path.split('/').filter(Boolean);
    if (routeSegments.length !== segments.length) continue;
    const params = {};
    let matched = true;
    for (let index = 0; index < routeSegments.length; index += 1) {
      const expected = routeSegments[index];
      const actual = segments[index];
      if (expected.startsWith(':')) {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } else if (expected !== actual) {
        matched = false;
        break;
      }
    }
    if (matched) return { route, params };
  }
  return null;
}

export function createRouter({ routes, outlet, onRoute, onNotFound }) {  let controller = null;
  let token = 0;

  async function render() {
    const current = ++token;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;

    const { path, query } = parseLocation();
    const match = matchRoute(routes, path);

    if (!match) {
      onNotFound?.();
      return;
    }

    onRoute?.({ route: match.route, params: match.params });
    outlet.setAttribute('aria-busy', 'true');

    try {
      await match.route.view({
        outlet,
        params: match.params,
        query,
        signal,
        setPage: (page) => {
          if (current === token) onRoute?.({ route: match.route, params: match.params, ...page });
        },
      });
    } catch (error) {
      if (isAbort(error) || current !== token) return;
      outlet.replaceChildren();
      outlet.appendChild(errorBox(error, () => render()));
    } finally {
      if (current === token) outlet.setAttribute('aria-busy', 'false');
    }
  }

  window.addEventListener('hashchange', render);
  render();
  return { render };
}
