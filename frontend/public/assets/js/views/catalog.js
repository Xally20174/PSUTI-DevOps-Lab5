/** Каталог событий: фильтры, сортировка, пагинация и карточки. */

import { api, isAbort } from '../api.js';
import { eventCard } from '../cards.js';
import { emptyState, errorBox, pagination, skeletonGrid } from '../components.js';
import { h, icon } from '../dom.js';
import {
  dateInputToIso,
  formatNumber,
  formatPercent,
  formatPrice,
  plural,
  statusLabel,
} from '../format.js';
import { replaceQuery } from '../router.js';
import { catalogs, store } from '../state.js';

const PAGE_SIZE = 12;

const SORT_OPTIONS = [
  ['starts_at', 'Сначала ближайшие'],
  ['-starts_at', 'Сначала поздние'],
  ['price_rub', 'Сначала дешевле'],
  ['-price_rub', 'Сначала дороже'],
  ['title', 'По названию А–Я'],
  ['-title', 'По названию Я–А'],
];

function readState(query) {
  const page = Number(query.get('page'));
  return {
    q: query.get('q') ?? '',
    genre: query.get('genre') ?? '',
    district: query.get('district') ?? '',
    status: query.get('status') ?? 'published',
    from: query.get('from') ?? '',
    to: query.get('to') ?? '',
    priceMin: query.get('price_min') ?? '',
    priceMax: query.get('price_max') ?? '',
    ageMax: query.get('age') ?? '',
    sort: query.get('sort') ?? 'starts_at',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

function options(rows, placeholder) {
  return [h('option', { value: '' }, placeholder), ...rows.map(([value, label]) => h('option', { value }, label))];
}

function field(label, control, { wide = false } = {}) {
  return h('label', { class: `field${wide ? ' field--wide' : ''}` }, h('span', { class: 'field__label' }, label), control);
}

function syncUrl(state) {
  const params = {
    q: state.q,
    genre: state.genre,
    district: state.district,
    from: state.from,
    to: state.to,
    price_min: state.priceMin,
    price_max: state.priceMax,
    age: state.ageMax,
    sort: state.sort !== 'starts_at' ? state.sort : '',
    page: state.page > 1 ? state.page : '',
    status: state.status !== 'published' ? state.status : '',
  };
  replaceQuery(params);
}

function buildQuery(state) {
  const params = {
    page: state.page,
    page_size: PAGE_SIZE,
    sort: state.sort,
    include: 'venue,artist',
  };
  if (state.q.trim()) params.q = state.q.trim();
  if (state.genre) params.genre_code = state.genre;
  if (state.district) params.district_code = state.district;
  if (state.status !== 'all') params.status = state.status;
  if (state.from) params.starts_from = dateInputToIso(state.from);
  if (state.to) params.starts_to = dateInputToIso(state.to, { endOfDay: true });
  if (state.priceMin) params.price_min = state.priceMin;
  if (state.priceMax) params.price_max = state.priceMax;
  if (state.ageMax) params.age_max = state.ageMax;
  return params;
}

export async function catalogView({ outlet, query, signal }) {
  const state = readState(query);
  outlet.replaceChildren();

  const statsHost = h('div', { class: 'hero__stats' });
  const results = h('div', { class: 'event-grid', 'aria-live': 'polite' });
  const resultsHead = h('div', { class: 'results-head' });
  const paginationHost = h('div', null);

  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Название, описание…',
    value: state.q,
    'aria-label': 'Поиск событий',
    maxlength: '250',
  });

  const genreSelect = h('select', { class: 'select', 'aria-label': 'Жанр' }, options([...catalogs.genres], 'Все жанры'));
  genreSelect.value = state.genre;

  const districtSelect = h('select', { class: 'select', 'aria-label': 'Район' }, options([...catalogs.districts], 'Все районы'));
  districtSelect.value = state.district;

  const statusSelect = h(
    'select',
    { class: 'select', 'aria-label': 'Статус' },
    ['all', 'published', 'draft', 'cancelled', 'archived'].map((status) =>
      h('option', { value: status }, status === 'all' ? 'Все статусы' : statusLabel(status)),
    ),
  );
  statusSelect.value = state.status;

  const fromInput = h('input', { class: 'input', type: 'date', value: state.from, 'aria-label': 'Дата с' });
  const toInput = h('input', { class: 'input', type: 'date', value: state.to, 'aria-label': 'Дата по' });
  const priceMinInput = h('input', { class: 'input', type: 'number', min: '0', placeholder: 'от', value: state.priceMin, 'aria-label': 'Цена от' });
  const priceMaxInput = h('input', { class: 'input', type: 'number', min: '0', placeholder: 'до', value: state.priceMax, 'aria-label': 'Цена до' });
  const ageSelect = h(
    'select',
    { class: 'select', 'aria-label': 'Возрастной рейтинг' },
    options(catalogs.ages.map((age) => [String(age), `${age}+`]), 'Любой возраст'),
  );
  ageSelect.value = state.ageMax;

  const sortSelect = h('select', { class: 'select', 'aria-label': 'Сортировка' }, options(SORT_OPTIONS, 'Сортировка'));
  sortSelect.value = state.sort;

  const resetButton = h(
    'button',
    { class: 'btn btn--ghost btn--sm', type: 'button' },
    icon('refresh', 'icon icon--xs'),
    'Сбросить фильтры',
  );

  const filters = h(
    'section',
    { class: 'filters', 'aria-label': 'Фильтры каталога' },
    h(
      'div',
      { class: 'filters__head' },
      h('span', null, 'Фильтры'),
      h('span', { class: 'muted', style: { fontWeight: '400' } }, 'Данные обновляются на сервере'),
    ),
    h(
      'div',
      { class: 'filters__body' },
      field(
        'Поиск',
        h('div', { class: 'input-with-icon' }, icon('search'), searchInput),
        { wide: true },
      ),
      field('Жанр', genreSelect),
      field('Район', districtSelect),
      field('Статус', statusSelect),
      field('Сортировка', sortSelect),
      field('Дата с', fromInput),
      field('Дата по', toInput),
      field('Цена от, ₽', priceMinInput),
      field('Цена до, ₽', priceMaxInput),
      field('Возраст до', ageSelect),
    ),
    h('div', { class: 'filters__foot' }, resetButton, h('span', { class: 'filters__spacer' })),
  );

  const heroStats = [
    ['events', 'Событий в афише'],
    ['price', 'Средняя цена'],
    ['sold', 'Билетов продано'],
    ['occupancy', 'Заполняемость'],
  ].map(([key, label]) => {
    const value = h('div', { class: 'hero-stat__value' }, '—');
    statsHost.appendChild(h('div', { class: 'hero-stat' }, value, h('div', { class: 'hero-stat__label' }, label)));
    return { key, value };
  });

  const hero = h(
    'section',
    { class: 'hero' },
    h(
      'div',
      { class: 'hero__content' },
      h('span', { class: 'hero__eyebrow' }, `Казань · сезон ${new Intl.DateTimeFormat('ru-RU', { year: 'numeric', timeZone: 'Europe/Moscow' }).format(store.referenceTime)}`),
      h('h2', { class: 'hero__title' }, 'Афиша городских событий'),
      h(
        'p',
        { class: 'hero__text' },
        'Концерты, театр, лекции и выставки Казани в одном каталоге. Выберите событие, забронируйте билеты и посмотрите аналитику продаж.',
      ),
      h(
        'div',
        { class: 'hero__actions' },
        h(
          'button',
          {
            class: 'btn btn--ghost',
            type: 'button',
            onclick: () => filters.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          },
          'К фильтрам',
        ),
        h('a', { class: 'btn btn--ghost', href: '#/map' }, icon('map', 'icon icon--xs'), 'На карте'),
        h('a', { class: 'btn btn--ghost', href: '#/analytics' }, icon('chart', 'icon icon--xs'), 'Аналитика'),
      ),
    ),
    statsHost,
  );

  outlet.append(hero, filters, resultsHead, results, paginationHost);

  let controller = null;
  let requestSeq = 0;

  // При уходе со страницы отменяем все незавершённые запросы.
  const pending = new Set();
  signal.addEventListener(
    'abort',
    () => {
      for (const item of pending) item.abort();
      pending.clear();
    },
    { once: true },
  );

  async function load({ resetPage = false } = {}) {
    if (resetPage) state.page = 1;
    syncUrl(state);

    controller?.abort();
    controller = new AbortController();
    pending.add(controller);
    const seq = ++requestSeq;

    results.className = 'event-grid';
    results.replaceChildren(...skeletonGrid(8).children);
    resultsHead.replaceChildren();
    paginationHost.replaceChildren();

    try {
      const page = await api.events(buildQuery(state), { signal: controller.signal });
      if (seq !== requestSeq) return;

      const { data, meta } = page;
      const total = meta?.total ?? 0;

      resultsHead.replaceChildren(
        h(
          'p',
          { class: 'results-head__count' },
          'Найдено ',
          h('strong', null, formatNumber(total)),
          ` ${plural(total, ['событие', 'события', 'событий'])}`,
        ),
        h('span', { class: 'pagination__info' }, `Страница ${meta?.page ?? 1} из ${Math.max(1, Math.ceil(total / (meta?.page_size ?? PAGE_SIZE)))}`),
      );

      if (!data?.length) {
        results.className = '';
        results.replaceChildren(
          emptyState({
            title: 'Ничего не найдено',
            text: 'Попробуйте изменить фильтры: расширить диапазон дат, цены или выбрать другой жанр.',
            action: h(
              'button',
              { class: 'btn btn--subtle btn--sm', type: 'button', onclick: () => resetFilters() },
              'Сбросить фильтры',
            ),
          }),
        );
        return;
      }

      results.className = 'event-grid';
      results.replaceChildren(...data.map((event) => eventCard(event)));
      paginationHost.replaceChildren(
        pagination(meta, (pageNumber) => {
          state.page = pageNumber;
          load();
          results.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }),
      );
    } catch (error) {
      if (isAbort(error)) return;
      if (seq !== requestSeq) return;
      results.replaceChildren();
      resultsHead.replaceChildren();
      results.className = '';
      results.appendChild(errorBox(error, () => load()));
    }
  }

  function resetFilters() {
    Object.assign(state, {
      q: '',
      genre: '',
      district: '',
      status: 'published',
      from: '',
      to: '',
      priceMin: '',
      priceMax: '',
      ageMax: '',
      sort: 'starts_at',
      page: 1,
    });
    searchInput.value = '';
    genreSelect.value = '';
    districtSelect.value = '';
    statusSelect.value = 'published';
    fromInput.value = '';
    toInput.value = '';
    priceMinInput.value = '';
    priceMaxInput.value = '';
    ageSelect.value = '';
    sortSelect.value = 'starts_at';
    load({ resetPage: true });
  }

  resetButton.addEventListener('click', resetFilters);

  searchInput.addEventListener(
    'input',
    (() => {
      let timer = null;
      return () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          state.q = searchInput.value;
          load({ resetPage: true });
        }, 320);
      };
    })(),
  );

  fromInput.addEventListener('change', () => {
    state.from = fromInput.value;
    load({ resetPage: true });
  });

  toInput.addEventListener('change', () => {
    state.to = toInput.value;
    load({ resetPage: true });
  });

  priceMinInput.addEventListener('change', () => {
    state.priceMin = priceMinInput.value;
    load({ resetPage: true });
  });

  priceMaxInput.addEventListener('change', () => {
    state.priceMax = priceMaxInput.value;
    load({ resetPage: true });
  });

  for (const [control, key] of [
    [genreSelect, 'genre'],
    [districtSelect, 'district'],
    [statusSelect, 'status'],
    [ageSelect, 'ageMax'],
    [sortSelect, 'sort'],
  ]) {
    control.addEventListener('change', () => {
      state[key] = control.value;
      load({ resetPage: true });
    });
  }

  load();

  api
    .analyticsEvents(
      {
        status: 'published',
        group_by: 'none',
        metrics: 'event_count,avg_price_rub,sold_tickets,occupancy_percent',
      },
      { signal },
    )
    .then((analytics) => {
      const row = analytics?.data?.[0];
      if (!row) return;
      const values = {
        events: formatNumber(row.event_count ?? 0),
        price:
          row.avg_price_rub === null || row.avg_price_rub === undefined
            ? '—'
            : formatPrice(Math.round(row.avg_price_rub)),
        sold: formatNumber(row.sold_tickets ?? 0),
        occupancy: formatPercent(row.occupancy_percent ?? 0),
      };
      for (const stat of heroStats) {
        stat.value.textContent = values[stat.key] ?? '—';
      }
    })
    .catch(() => {
      for (const stat of heroStats) stat.value.textContent = '—';
    });
}
