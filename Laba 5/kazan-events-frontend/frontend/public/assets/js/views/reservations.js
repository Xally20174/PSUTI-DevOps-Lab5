/** Бронирования: сводка, фильтры по статусу, таблица и отмена брони. */

import { api, describeError, isAbort } from '../api.js';
import { emptyState, errorBox, openModal, pagination, toast } from '../components.js';
import { h } from '../dom.js';
import { formatDateTime, formatNumber, formatPrice, plural, statusLabel } from '../format.js';
import { replaceQuery } from '../router.js';
import { getEventCached } from '../state.js';

const PAGE_SIZE = 10;

function statusPill(status) {
  return h(
    'span',
    { class: `status-pill status-pill--${status}` },
    statusLabel(status),
  );
}

function confirmDialog({ title, text, confirmLabel, onConfirm }) {
  const confirmButton = h(
    'button',
    { class: 'btn btn--danger', type: 'button' },
    confirmLabel,
  );
  const cancelButton = h('button', { class: 'btn btn--ghost', type: 'button' }, 'Оставить');
  const modal = openModal({
    title,
    content: h('p', { class: 'muted' }, text),
    footer: [cancelButton, confirmButton],
  });
  cancelButton.addEventListener('click', () => modal.close());
  confirmButton.addEventListener('click', async () => {
    confirmButton.disabled = true;
    cancelButton.disabled = true;
    confirmButton.textContent = 'Отменяем…';
    try {
      await onConfirm();
      modal.close();
    } catch (error) {
      toast(describeError(error), 'error');
      confirmButton.disabled = false;
      cancelButton.disabled = false;
      confirmButton.textContent = confirmLabel;
    }
  });
}

export async function reservationsView({ outlet, query, signal, setPage }) {
  setPage?.({ eyebrow: 'Продажи', title: 'Бронирования' });
  outlet.replaceChildren();

  const state = {
    status: query.get('status') ?? 'all',
    page: Number(query.get('page')) > 0 ? Number(query.get('page')) : 1,
  };

  const statsRow = h('div', { class: 'stat-row' });
  const tableBody = h('tbody');
  const table = h(
    'table',
    { class: 'table' },
    h(
      'thead',
      null,
      h(
        'tr',
        null,
        h('th', null, 'Дата брони'),
        h('th', null, 'Событие'),
        h('th', { class: 'table__num' }, 'Билетов'),
        h('th', { class: 'table__num' }, 'Сумма'),
        h('th', null, 'Статус'),
        h('th', null, ''),
      ),
    ),
    tableBody,
  );

  const tableHost = h('div', { class: 'table-wrap' }, table);
  const paginationHost = h('div', null);

  const tabs = h('div', { class: 'pill-tabs', role: 'tablist', 'aria-label': 'Фильтр по статусу' });
  const tabDefinitions = [
    ['all', 'Все'],
    ['confirmed', 'Подтверждённые'],
    ['cancelled', 'Отменённые'],
  ];
  for (const [value, label] of tabDefinitions) {
    const button = h(
      'button',
      {
        type: 'button',
        role: 'tab',
        'aria-selected': String(state.status === value),
        class: state.status === value ? 'is-active' : '',
        onclick: () => {
          state.status = value;
          state.page = 1;
          for (const child of tabs.children) {
            const active = child.dataset.status === value;
            child.classList.toggle('is-active', active);
            child.setAttribute('aria-selected', String(active));
          }
          syncUrl();
          load();
        },
      },
      label,
    );
    button.dataset.status = value;
    tabs.appendChild(button);
  }

  const panel = h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card__head' },
      h('h2', { class: 'card__title' }, 'Журнал броней'),
      tabs,
    ),
    tableHost,
    paginationHost,
  );

  outlet.append(
    h(
      'div',
      { class: 'section-title' },
      h('h2', null, 'Сводка'),
      h(
        'span',
        { class: 'pagination__info' },
        'Данные /api/v1/analytics/reservations',
      ),
    ),
    statsRow,
    panel,
  );

  function syncUrl() {
    replaceQuery({
      status: state.status !== 'all' ? state.status : '',
      page: state.page > 1 ? state.page : '',
    });
  }

  function renderStats(row) {
    const stats = [
      ['Подтверждённых броней', formatNumber(row?.reservation_count ?? 0)],
      ['Продано билетов', formatNumber(row?.sold_tickets ?? 0)],
      ['Выручка', formatPrice(row?.revenue_rub ?? 0)],
      ['Отменено', formatNumber(row?.cancelled_count ?? 0)],
    ];
    statsRow.replaceChildren(
      ...stats.map(([label, value]) =>
        h('div', { class: 'stat' }, h('div', { class: 'stat__value' }, value), h('div', { class: 'stat__label' }, label)),
      ),
    );
  }

  async function load() {
    tableBody.replaceChildren(
      h(
        'tr',
        null,
        h(
          'td',
          { colspan: '6', style: { padding: '0', border: '0' } },
          h(
            'div',
            { class: 'boot', role: 'status' },
            h('span', { class: 'spinner', 'aria-hidden': 'true' }),
            h('p', null, 'Загружаем брони…'),
          ),
        ),
      ),
    );

    try {
      const page = await api.reservations(
        {
          page: state.page,
          page_size: PAGE_SIZE,
          sort: '-booked_at',
          status: state.status !== 'all' ? state.status : undefined,
        },
        { signal },
      );

      const rows = page.data ?? [];
      const uniqueIds = [...new Set(rows.map((row) => row.event_id))];
      const events = new Map();
      await Promise.all(
        uniqueIds.map(async (id) => {
          try {
            events.set(id, await getEventCached(id));
          } catch {
            events.set(id, null);
          }
        }),
      );

      if (!rows.length) {
        tableBody.replaceChildren(
          h(
            'tr',
            null,
            h(
              'td',
              { colspan: '6', style: { padding: '0', border: '0' } },
              emptyState({
                title: 'Броней нет',
                text:
                  state.status === 'all'
                    ? 'Пока никто не забронировал билеты. Откройте каталог и создайте первую бронь.'
                    : 'В этом статусе броней нет. Переключите фильтр.',
                iconName: 'ticket',
                action: h('a', { class: 'btn btn--subtle btn--sm', href: '#/' }, 'Перейти в каталог'),
              }),
            ),
          ),
        );
        paginationHost.replaceChildren();
        return;
      }

      tableBody.replaceChildren(
        ...rows.map((row) => {
          const event = events.get(row.event_id);
          const isCancelled = row.status === 'cancelled';
          return h(
            'tr',
            null,
            h('td', null, formatDateTime(row.booked_at)),
            h(
              'td',
              { class: 'table__wrap-text' },
              event
                ? h('a', { href: `#/events/${event.id}` }, event.title)
                : h('span', { class: 'muted' }, 'Событие недоступно'),
              event ? h('div', { class: 'map-result__sub' }, `${formatDateTime(event.starts_at)}`) : null,
            ),
            h('td', { class: 'table__num' }, formatNumber(row.quantity)),
            h('td', { class: 'table__num' }, formatPrice(row.total_price_rub)),
            h('td', null, statusPill(row.status)),
            h(
              'td',
              null,
              isCancelled
                ? h('span', { class: 'muted' }, '—')
                : h(
                    'button',
                    {
                      class: 'btn btn--danger btn--sm',
                      type: 'button',
                      onclick: () =>
                        confirmDialog({
                          title: 'Отменить бронь?',
                          text: `${event ? event.title : 'Событие'}: ${formatNumber(row.quantity)} ${plural(row.quantity, ['билет', 'билета', 'билетов'])} на ${formatPrice(row.total_price_rub)}. Освободившиеся места вернутся в продажу.`,
                          confirmLabel: 'Отменить бронь',
                          onConfirm: async () => {
                            await api.cancelReservation(row.id);
                            toast('Бронь отменена, места возвращены в продажу', 'ok');
                            await Promise.all([load(), loadStats()]);
                          },
                        }),
                    },
                    'Отменить',
                  ),
            ),
          );
        }),
      );

      paginationHost.replaceChildren(
        pagination(page.meta, (pageNumber) => {
          state.page = pageNumber;
          syncUrl();
          load();
        }),
      );
    } catch (error) {
      if (isAbort(error)) return;
      tableBody.replaceChildren(
        h(
          'tr',
          null,
          h('td', { colspan: '6', style: { padding: '12px', border: '0' } }, errorBox(error, () => load())),
        ),
      );
    }
  }

  async function loadStats() {
    try {
      const analytics = await api.analyticsReservations(
        {
          group_by: 'none',
          metrics: 'reservation_count,sold_tickets,revenue_rub,cancelled_count',
        },
        { signal },
      );
      renderStats(analytics?.data?.[0]);
    } catch {
      statsRow.replaceChildren();
    }
  }

  await Promise.all([load(), loadStats()]);
}
