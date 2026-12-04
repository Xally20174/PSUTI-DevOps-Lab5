/** Точка входа: загрузка справочников, маршруты и оболочка приложения. */

import { api } from './api.js';
import { emptyState } from './components.js';
import { h } from './dom.js';
import { createRouter, parseLocation } from './router.js';
import { loadReferenceData, store } from './state.js';
import { analyticsView } from './views/analytics.js';
import { catalogView } from './views/catalog.js';
import { datasetView } from './views/dataset.js';
import { eventView } from './views/event.js';
import { mapView } from './views/map.js';
import { reservationsView } from './views/reservations.js';

const outlet = document.getElementById('view');
const pageTitle = document.getElementById('page-title');
const pageEyebrow = document.getElementById('page-eyebrow');
const referenceLabel = document.getElementById('reference-label');
const serviceState = document.getElementById('service-state');

const routes = [
  { path: '/', view: catalogView, eyebrow: 'Афиша', title: 'Каталог событий' },
  { path: '/events/:id', view: eventView, eyebrow: 'Событие', title: 'Событие' },
  { path: '/map', view: mapView, eyebrow: 'Геопоиск', title: 'Карта событий' },
  { path: '/reservations', view: reservationsView, eyebrow: 'Продажи', title: 'Бронирования' },
  { path: '/analytics', view: analyticsView, eyebrow: 'Отчёты', title: 'Аналитика' },
  { path: '/dataset', view: datasetView, eyebrow: 'Служебное', title: 'Данные' },
];

function navKeyFor(routePath) {
  if (routePath === '/') return 'catalog';
  if (routePath.startsWith('/events')) return 'catalog';
  return routePath.replace(/^\//, '');
}

function setActiveNav(key) {
  for (const link of document.querySelectorAll('.nav__link')) {
    const active = link.dataset.route === key;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function setServiceState(ok, text) {
  if (!serviceState) return;
  serviceState.querySelector('.dot').className = `dot ${ok ? 'dot--ok' : 'dot--fail'}`;
  serviceState.querySelector('.service-state__text').textContent = text;
}

function updateReferenceChip() {
  if (!referenceLabel) return;
  if (!store.meta?.reference_time) {
    referenceLabel.textContent = 'точка отсчёта —';
    return;
  }
  const formatted = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Moscow',
  }).format(new Date(store.meta.reference_time));
  referenceLabel.textContent = `точка отсчёта ${formatted}`;
  referenceLabel.parentElement.title =
    'Учебная точка отсчёта из GET /api/v1/meta: от неё отсчитываются демонстрационные даты.';
}

async function checkHealth() {
  try {
    await api.health();
    setServiceState(true, 'API и БД доступны');
  } catch {
    setServiceState(false, 'API недоступен');
  }
}

let lastPath = null;
let router = null;

function startRouter() {
  router = createRouter({
    routes,
    outlet,
    onRoute: ({ route, title, eyebrow }) => {
      const { path } = parseLocation();
      if (path !== lastPath) {
        lastPath = path;
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      setActiveNav(navKeyFor(route.path));
      pageTitle.textContent = title ?? route.title;
      pageEyebrow.textContent = eyebrow ?? route.eyebrow;
      document.title = `${title ?? route.title} — Казанские события`;
    },
    onNotFound: () => {
      setActiveNav(null);
      pageTitle.textContent = 'Страница не найдена';
      pageEyebrow.textContent = '404';
      document.title = 'Страница не найдена — Казанские события';
      outlet.replaceChildren(
        emptyState({
          title: 'Такой страницы нет',
          text: 'Проверьте адрес или вернитесь в каталог событий.',
          iconName: 'info',
          action: h('a', { class: 'btn btn--subtle btn--sm', href: '#/' }, 'Открыть каталог'),
        }),
      );
    },
  });
}

async function bootstrap() {
  await loadReferenceData();
  updateReferenceChip();
  if (!store.meta) setServiceState(false, 'API недоступен');
  startRouter();
  checkHealth();
  window.setInterval(checkHealth, 30000);
}

document.getElementById('refresh-button')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await loadReferenceData();
    updateReferenceChip();
    router?.render();
    await checkHealth();
  } finally {
    button.disabled = false;
  }
});

document.getElementById('footer-year').textContent = String(new Date().getFullYear());

bootstrap();
