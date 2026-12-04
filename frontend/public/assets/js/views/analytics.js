/** Аналитика: агрегаты по событиям и бронированиям с группировкой и метриками. */

import { api, isAbort } from '../api.js';
import { emptyState, errorBox, loadingBlock } from '../components.js';
import { h, icon } from '../dom.js';
import {
  dateInputToIso,
  formatDateShort,
  formatHour,
  formatNumber,
  formatPercent,
  formatPrice,
  formatWeekday,
} from '../format.js';
import { replaceQuery } from '../router.js';
import { catalogs } from '../state.js';

const METRICS = {
  event_count: { label: 'Событий', kind: 'count' },
  avg_price_rub: { label: 'Средняя цена', kind: 'money' },
  median_price_rub: { label: 'Медианная цена', kind: 'money' },
  min_price_rub: { label: 'Мин. цена', kind: 'money' },
  max_price_rub: { label: 'Макс. цена', kind: 'money' },
  ticket_quota: { label: 'Квота билетов', kind: 'count' },
  sold_tickets: { label: 'Продано билетов', kind: 'count' },
  occupancy_percent: { label: 'Заполняемость', kind: 'percent' },
  reservation_count: { label: 'Броней', kind: 'count' },
  revenue_rub: { label: 'Выручка', kind: 'money' },
  cancelled_count: { label: 'Отменено', kind: 'count' },
};

const GROUPS = {
  events: [
    ['none', 'Без группировки'],
    ['genre', 'По жанру'],
    ['district', 'По району'],
    ['venue', 'По площадке'],
    ['artist', 'По артисту'],
    ['age_rating', 'По возрасту'],
    ['month', 'По месяцам'],
    ['weekday', 'По дням недели'],
    ['hour', 'По часам'],
  ],
  reservations: [
    ['none', 'Без группировки'],
    ['genre', 'По жанру'],
    ['venue', 'По площадке'],
    ['artist', 'По артисту'],
    ['district', 'По району'],
    ['month', 'По месяцам'],
    ['week', 'По неделям'],
    ['day', 'По дням'],
  ],
};

const DEFAULT_METRICS = {
  events: ['event_count', 'avg_price_rub', 'sold_tickets'],
  reservations: ['reservation_count', 'revenue_rub', 'sold_tickets'],
};

const AVAILABLE_METRICS = {
  events: [
    'event_count',
    'avg_price_rub',
    'median_price_rub',
    'min_price_rub',
    'max_price_rub',
    'ticket_quota',
    'sold_tickets',
    'occupancy_percent',
  ],
  reservations: ['reservation_count', 'sold_tickets', 'revenue_rub', 'cancelled_count'],
};

const TIME_GROUPS = new Set(['day', 'week', 'month']);

function metricValue(metric, value) {
  if (value === null || value === undefined) return '—';
  switch (METRICS[metric]?.kind) {
    case 'money':
      return formatPrice(Math.round(Number(value)));
    case 'percent':
      return formatPercent(value);
    default:
      return formatNumber(value);
  }
}

function groupLabel(groupBy, key, label) {
  if (groupBy === 'weekday') {
    return formatWeekday(`2027-03-0${Math.min(7, Math.max(1, Number(key)))}T12:00:00+03:00`);
  }
  if (groupBy === 'hour') return formatHour(key);
  if (TIME_GROUPS.has(groupBy)) {
    const month = groupBy === 'month';
    const iso = `${key}T12:00:00+03:00`;
    if (month) {
      return new Intl.DateTimeFormat('ru-RU', {
        month: 'long',
        year: 'numeric',
        timeZone: 'Europe/Moscow',
      })
        .format(new Date(iso))
        .replace(' г.', '');
    }
    return formatDateShort(iso);
  }
  return label ?? key;
}

export async function analyticsView({ outlet, query, signal, setPage }) {
  setPage?.({ eyebrow: 'Отчёты', title: 'Аналитика' });
  outlet.replaceChildren();

  const mode = query.get('mode') === 'reservations' ? 'reservations' : 'events';
  const state = {
    mode,
    groupBy: query.get('group_by') ?? 'genre',
    genre: query.get('genre') ?? '',
    district: query.get('district') ?? '',
    from: query.get('from') ?? '',
    to: query.get('to') ?? '',
    metrics: (query.get('metrics') || DEFAULT_METRICS[mode].join(','))
      .split(',')
      .filter((metric) => AVAILABLE_METRICS[mode].includes(metric)),
  };
  if (!state.metrics.length) state.metrics = [...DEFAULT_METRICS[mode]];

  const chartHost = h('div', { class: 'card__body' });
  const tableHost = h('div', { class: 'table-wrap' });
  const metaLine = h('span', { class: 'pagination__info' });

  const filters = h('section', { class: 'filters', 'aria-label': 'Параметры отчёта' });
  const filtersBody = h('div', { class: 'filters__body filters__body--wide' });

  const groupSelect = h('select', { class: 'select', 'aria-label': 'Группировка' });
  const genreSelect = h(
    'select',
    { class: 'select', 'aria-label': 'Жанр' },
    h('option', { value: '' }, 'Все жанры'),
    ...[...catalogs.genres].map(([code, name]) => h('option', { value: code }, name)),
  );
  const districtSelect = h(
    'select',
    { class: 'select', 'aria-label': 'Район' },
    h('option', { value: '' }, 'Все районы'),
    ...[...catalogs.districts].map(([code, name]) => h('option', { value: code }, name)),
  );
  const fromInput = h('input', { class: 'input', type: 'date', value: state.from, 'aria-label': 'Период с' });
  const toInput = h('input', { class: 'input', type: 'date', value: state.to, 'aria-label': 'Период по' });
  const metricsBox = h('div', { class: 'metric-list' });

  genreSelect.value = state.genre;
  districtSelect.value = state.district;

  function fillGroups() {
    groupSelect.replaceChildren(
      ...GROUPS[state.mode].map(([value, label]) => h('option', { value }, label)),
    );
    const allowed = GROUPS[state.mode].some(([value]) => value === state.groupBy);
    state.groupBy = allowed ? state.groupBy : 'genre';
    groupSelect.value = state.groupBy;
  }

  function fillMetrics() {
    const available = AVAILABLE_METRICS[state.mode];
    metricsBox.replaceChildren(
      ...available.map((metric) => {
        const checkbox = h('input', { type: 'checkbox', value: metric });
        checkbox.checked = state.metrics.includes(metric);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) {
            state.metrics.push(metric);
          } else {
            state.metrics = state.metrics.filter((item) => item !== metric);
          }
          if (!state.metrics.length) {
            checkbox.checked = true;
            state.metrics.push(metric);
            return;
          }
          load();
        });
        return h('label', { class: 'checkbox' }, checkbox, METRICS[metric].label);
      }),
    );
  }

  function syncUrl() {
    replaceQuery({
      mode: state.mode,
      group_by: state.groupBy,
      genre: state.genre,
      district: state.district,
      from: state.from,
      to: state.to,
      metrics: state.metrics.join(','),
    });
  }

  function buildParams() {
    const params = {
      group_by: state.groupBy,
      metrics: state.metrics.join(','),
    };
    if (state.genre) params.genre_code = state.genre;
    if (state.district) params.district_code = state.district;
    if (state.mode === 'reservations') {
      // Для броней период применяется к дате брони, а не к дате события.
      if (state.from) params.booked_from = dateInputToIso(state.from);
      if (state.to) params.booked_to = dateInputToIso(state.to, { endOfDay: true });
    } else {
      if (state.from) params.starts_from = dateInputToIso(state.from);
      if (state.to) params.starts_to = dateInputToIso(state.to, { endOfDay: true });
    }
    return params;
  }

  async function load() {
    syncUrl();
    chartHost.replaceChildren(loadingBlock('Считаем агрегаты…'));
    tableHost.replaceChildren();
    metaLine.textContent = '';

    try {
      const response =
        state.mode === 'events'
          ? await api.analyticsEvents(buildParams(), { signal })
          : await api.analyticsReservations(buildParams(), { signal });

      const rows = (response.data ?? []).map((row) => ({
        ...row,
        displayLabel: groupLabel(state.groupBy, row.group_key, row.group_label),
      }));

      metaLine.textContent = `Часовой пояс: ${response.meta?.timezone ?? 'Europe/Moscow'} · метрик: ${state.metrics.length}`;

      if (!rows.length) {
        chartHost.replaceChildren(
          emptyState({
            title: 'Нет данных',
            text: 'За выбранный период и фильтры агрегаты не построены. Измените период или сбросьте фильтры.',
            iconName: 'chart',
          }),
        );
        return;
      }

      const primary = state.metrics[0];
      const sorted = TIME_GROUPS.has(state.groupBy)
        ? rows
        : [...rows].sort((a, b) => Number(b[primary] ?? 0) - Number(a[primary] ?? 0));
      const max = Math.max(...sorted.map((row) => Number(row[primary] ?? 0)), 1);

      const chart = h(
        'div',
        { class: 'chart', role: 'img', 'aria-label': `Столбчатая диаграмма: ${METRICS[primary].label}` },
        ...sorted.map((row) => {
          const value = Number(row[primary] ?? 0);
          const width = Math.max(0, (value / max) * 100);
          return h(
            'div',
            { class: 'chart__row' },
            h('span', { class: 'chart__label', title: row.displayLabel }, row.displayLabel),
            h(
              'div',
              { class: 'chart__track' },
              h('div', {
                class: `chart__bar${state.mode === 'reservations' ? ' chart__bar--alt' : ''}`,
                style: { width: `${width.toFixed(1)}%` },
              }),
            ),
            h('span', { class: 'chart__value' }, metricValue(primary, row[primary])),
          );
        }),
      );

      const columns = state.metrics;
      const table = h(
        'table',
        { class: 'table' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', null, GROUPS[state.mode].find(([value]) => value === state.groupBy)?.[1] ?? 'Группа'),
            ...columns.map((metric) => h('th', { class: 'table__num' }, METRICS[metric].label)),
          ),
        ),
        h(
          'tbody',
          null,
          ...sorted.map((row) =>
            h(
              'tr',
              null,
              h('td', { class: 'table__wrap-text' }, row.displayLabel),
              ...columns.map((metric) =>
                h('td', { class: 'table__num' }, metricValue(metric, row[metric])),
              ),
            ),
          ),
        ),
      );

      chartHost.replaceChildren(
        h('div', { class: 'card__head' }, h('h2', { class: 'card__title' }, `Диаграмма: ${METRICS[primary].label}`), h('span', { class: 'badge' }, `${rows.length} ${rows.length === 1 ? 'группа' : 'групп'}`)),
        chart,
      );
      tableHost.replaceChildren(table);
    } catch (error) {
      if (isAbort(error)) return;
      chartHost.replaceChildren(errorBox(error, () => load()));
    }
  }

  // Переключатель режима.
  const segmented = h('div', { class: 'segmented', role: 'tablist', 'aria-label': 'Раздел аналитики' });
  for (const [value, label] of [
    ['events', 'События'],
    ['reservations', 'Бронирования'],
  ]) {
    const button = h(
      'button',
      {
        type: 'button',
        role: 'tab',
        class: state.mode === value ? 'is-active' : '',
        'aria-selected': String(state.mode === value),
        onclick: () => {
          if (state.mode === value) return;
          state.mode = value;
          state.metrics = [...DEFAULT_METRICS[value]];
          state.groupBy = 'genre';
          fillGroups();
          fillMetrics();
          for (const child of segmented.children) {
            const active = child.dataset.mode === value;
            child.classList.toggle('is-active', active);
            child.setAttribute('aria-selected', String(active));
          }
          load();
        },
      },
      label,
    );
    button.dataset.mode = value;
    segmented.appendChild(button);
  }

  function field(label, control) {
    return h('label', { class: 'field' }, h('span', { class: 'field__label' }, label), control);
  }

  fillGroups();
  fillMetrics();

  filtersBody.append(
    field('Группировка', groupSelect),
    field('Жанр', genreSelect),
    field('Район', districtSelect),
    field('Период с', fromInput),
    field('Период по', toInput),
  );

  filters.append(
    h(
      'div',
      { class: 'filters__head' },
      h('span', null, 'Параметры отчёта'),
      h('span', { class: 'muted', style: { fontWeight: '400' } }, metaLine),
    ),
    filtersBody,
    h(
      'div',
      { class: 'filters__foot' },
      h('span', { class: 'field__label' }, 'Метрики:'),
      metricsBox,
      h('span', { class: 'filters__spacer' }),
      h(
        'button',
        {
          class: 'btn btn--ghost btn--sm',
          type: 'button',
          onclick: () => {
            state.genre = '';
            state.district = '';
            state.from = '';
            state.to = '';
            genreSelect.value = '';
            districtSelect.value = '';
            fromInput.value = '';
            toInput.value = '';
            state.groupBy = 'genre';
            groupSelect.value = 'genre';
            load();
          },
        },
        icon('refresh', 'icon icon--xs'),
        'Сбросить',
      ),
    ),
  );

  const chartCard = h('section', { class: 'card' }, chartHost, h('div', { class: 'card__body metrics-table' }, h('h3', { class: 'card__title', style: { marginBottom: '10px' } }, 'Таблица значений'), tableHost));

  outlet.append(
    segmented,
    filters,
    h('div', { class: 'analytics-grid' }, chartCard, h('section', { class: 'card card--pad' }, h('h3', { class: 'card__title' }, 'Как читать отчёт'), h('p', { class: 'muted', style: { marginTop: '8px', fontSize: '13px' } }, 'Метрики считает сервер. Группировка «по месяцам», «по неделям» и «по дням» использует часовой пояс Europe/Moscow; для бронирований доступна разбивка по дате брони, для событий — по дате начала.'), h('p', { class: 'muted', style: { marginTop: '8px', fontSize: '13px' } }, 'Пустые значения означают, что в группе нет подходящих записей, а не ошибку.'))),
  );

  for (const [control, key] of [
    [groupSelect, 'groupBy'],
    [genreSelect, 'genre'],
    [districtSelect, 'district'],
  ]) {
    control.addEventListener('change', () => {
      state[key] = control.value;
      load();
    });
  }

  fromInput.addEventListener('change', () => {
    state.from = fromInput.value;
    load();
  });

  toInput.addEventListener('change', () => {
    state.to = toInput.value;
    load();
  });

  load();
}
