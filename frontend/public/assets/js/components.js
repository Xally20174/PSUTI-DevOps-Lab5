/**
 * Переиспользуемые элементы интерфейса: уведомления, модальные окна,
 * состояния загрузки/пустоты/ошибки, бейджи, прогресс и пагинация.
 */

import { api, describeError } from './api.js';
import { h, icon } from './dom.js';
import {
  formatDateTime,
  formatNumber,
  formatPrice,
  genreColor,
  genreLabel,
  plural,
  statusLabel,
} from './format.js';
import { catalogs } from './state.js';

/* --- Уведомления ---------------------------------------------------------- */

export function toast(message, kind = 'info') {
  const container = document.getElementById('toasts');
  if (!container) return;
  const item = h(
    'div',
    { class: `toast${kind === 'ok' ? ' toast--ok' : kind === 'error' ? ' toast--error' : ''}` },
    icon(kind === 'ok' ? 'check' : kind === 'error' ? 'info' : 'info', 'icon icon--xs'),
    h('span', null, message),
  );
  container.appendChild(item);
  window.setTimeout(() => {
    item.style.opacity = '0';
    item.style.transition = 'opacity .2s ease';
    window.setTimeout(() => item.remove(), 220);
  }, 4200);
}

/* --- Модальные окна ------------------------------------------------------- */

let activeModal = null;

export function openModal({ title, subtitle, content, footer, onClose }) {
  const root = document.getElementById('modal');
  if (!root) return { close: () => {} };
  if (activeModal) activeModal.close({ silent: true });

  const titleId = `modal-title-${Math.random().toString(36).slice(2, 8)}`;
  const previousFocus = document.activeElement;

  const closeButton = h(
    'button',
    {
      class: 'icon-button',
      type: 'button',
      'aria-label': 'Закрыть',
      onclick: () => close(),
    },
    icon('close'),
  );

  const card = h(
    'div',
    { class: 'modal__card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h(
      'div',
      { class: 'modal__head' },
      h('div', null, h('h2', { class: 'modal__title', id: titleId }, title), subtitle ? h('p', { class: 'modal__subtitle' }, subtitle) : null),
      closeButton,
    ),
    h('div', { class: 'modal__body' }, content),
    footer ? h('div', { class: 'modal__foot' }, footer) : null,
  );

  root.replaceChildren(card);
  root.hidden = false;
  document.body.style.overflow = 'hidden';

  const focusableSelector =
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

  function onKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const nodes = [...card.querySelectorAll(focusableSelector)].filter(
      (node) => !node.disabled && node.offsetParent !== null,
    );
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onClickBackdrop(event) {
    if (event.target === root) close();
  }

  function close({ silent = false } = {}) {
    document.removeEventListener('keydown', onKeydown);
    root.removeEventListener('click', onClickBackdrop);
    root.hidden = true;
    root.replaceChildren();
    document.body.style.overflow = '';
    activeModal = null;
    if (!silent) {
      onClose?.();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    }
  }

  document.addEventListener('keydown', onKeydown);
  root.addEventListener('click', onClickBackdrop);
  activeModal = { close };

  window.setTimeout(() => {
    card.querySelector(focusableSelector)?.focus();
  }, 30);

  return { close, element: card };
}

/* --- Состояния ------------------------------------------------------------ */

export function emptyState({ title, text, action, iconName = 'search' }) {
  return h(
    'div',
    { class: 'empty' },
    h('div', { class: 'empty__icon' }, icon(iconName)),
    h('h3', null, title),
    text ? h('p', null, text) : null,
    action ?? null,
  );
}

export function errorBox(error, onRetry) {
  return h(
    'div',
    { class: 'error-box', role: 'alert' },
    icon('info'),
    h(
      'div',
      null,
      h('h3', null, 'Не удалось загрузить данные'),
      h('p', null, describeError(error)),
      onRetry
        ? h(
            'button',
            { class: 'btn btn--ghost btn--sm', type: 'button', style: { marginTop: '10px' }, onclick: onRetry },
            'Повторить',
          )
        : null,
    ),
  );
}

export function skeletonGrid(count = 6) {
  const grid = h('div', { class: 'event-grid', 'aria-hidden': 'true' });
  for (let index = 0; index < count; index += 1) {
    grid.appendChild(h('div', { class: 'skeleton', style: { height: '214px' } }));
  }
  return grid;
}

export function loadingBlock(text = 'Загружаем данные…') {
  return h(
    'div',
    { class: 'boot', role: 'status' },
    h('span', { class: 'spinner', 'aria-hidden': 'true' }),
    h('p', null, text),
  );
}

/* --- Бейджи и прогресс ---------------------------------------------------- */

export function statusBadge(status) {
  return h('span', { class: `badge badge--${status}` }, statusLabel(status));
}

export function genreBadge(code) {
  return h(
    'span',
    { class: 'badge badge--genre', style: { '--genre-color': genreColor(code) } },
    genreLabel(code, catalogs),
  );
}

export function progressBar(sold, quota) {
  const percent = quota > 0 ? Math.min(100, (Number(sold) / Number(quota)) * 100) : 0;
  return h(
    'div',
    { class: 'progress' },
    h(
      'div',
      { class: 'progress__track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(percent)) },
      h('div', {
        class: `progress__bar${percent >= 85 ? ' progress__bar--warm' : ''}`,
        style: { width: `${percent.toFixed(1)}%` },
      }),
    ),
    h(
      'div',
      { class: 'progress__caption' },
      h('span', null, `Продано ${formatNumber(sold)} из ${formatNumber(quota)}`),
      h('span', null, `${percent.toFixed(0)}%`),
    ),
  );
}

/* --- Пагинация ------------------------------------------------------------ */

function pageWindow(current, total) {
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result = [];
  let previous = 0;
  for (const page of sorted) {
    if (previous && page - previous > 1) result.push('…');
    result.push(page);
    previous = page;
  }
  return result;
}

export function pagination(meta, onPage) {
  if (!meta || meta.total <= meta.page_size) {
    return h(
      'p',
      { class: 'pagination__info' },
      `Всего: ${formatNumber(meta?.total ?? 0)}`,
    );
  }

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.page_size));
  const first = (meta.page - 1) * meta.page_size + 1;
  const last = Math.min(meta.total, meta.page * meta.page_size);

  const pages = pageWindow(meta.page, totalPages).map((page) =>
    page === '…'
      ? h('span', { class: 'pagination__info' }, '…')
      : h(
          'button',
          {
            class: `pagination__btn${page === meta.page ? ' is-current' : ''}`,
            type: 'button',
            'aria-current': page === meta.page ? 'page' : null,
            onclick: () => page !== meta.page && onPage(page),
          },
          String(page),
        ),
  );

  return h(
    'nav',
    { class: 'pagination', 'aria-label': 'Страницы' },
    h('span', { class: 'pagination__info' }, `${formatNumber(first)}–${formatNumber(last)} из ${formatNumber(meta.total)}`),
    h(
      'div',
      { class: 'pagination__pages' },
      h(
        'button',
        {
          class: 'pagination__btn',
          type: 'button',
          disabled: meta.page <= 1,
          'aria-label': 'Предыдущая страница',
          onclick: () => onPage(meta.page - 1),
        },
        '‹',
      ),
      ...pages,
      h(
        'button',
        {
          class: 'pagination__btn',
          type: 'button',
          disabled: meta.page >= totalPages,
          'aria-label': 'Следующая страница',
          onclick: () => onPage(meta.page + 1),
        },
        '›',
      ),
    ),
  );
}

/* --- Модальное окно бронирования ----------------------------------------- */

export function bookingDialog(event, { onBooked } = {}) {
  const available = Math.max(0, Number(event.available_tickets ?? 0));
  let quantity = Math.min(1, available);
  let submitting = false;
  // Ключ идемпотентности создаётся один раз на попытку бронирования:
  // повторная отправка после ошибки сети не создаст вторую бронь.
  let idempotencyKey = crypto.randomUUID();

  const totalLabel = h('strong', null, formatPrice(quantity * event.price_rub));
  const counter = h('span', { class: 'stepper__value', 'aria-live': 'polite' }, String(quantity));
  const hint = h('p', { class: 'field__hint' });
  const submit = h(
    'button',
    { class: 'btn btn--primary', type: 'submit' },
    icon('ticket', 'icon icon--xs'),
    'Подтвердить бронь',
  );

  function updateHint() {
    hint.textContent =
      available > 0
        ? `Доступно ${formatNumber(available)} из ${formatNumber(event.ticket_quota)} мест.`
        : 'Свободных мест нет.';
    hint.style.color = available > 0 ? '' : 'var(--danger)';
  }

  function updateTotal() {
    counter.textContent = String(quantity);
    totalLabel.textContent = formatPrice(quantity * event.price_rub);
    updateHint();
  }

  const plus = h(
    'button',
    {
      class: 'stepper__btn',
      type: 'button',
      'aria-label': 'Увеличить количество',
      onclick: () => {
        if (quantity < available) {
          quantity += 1;
          updateTotal();
        }
      },
    },
    '+',
  );

  const minus = h(
    'button',
    {
      class: 'stepper__btn',
      type: 'button',
      'aria-label': 'Уменьшить количество',
      onclick: () => {
        if (quantity > 1) {
          quantity -= 1;
          updateTotal();
        }
      },
    },
    '−',
  );

  if (available === 0) {
    plus.disabled = true;
    minus.disabled = true;
    submit.disabled = true;
  }

  const form = h(
    'form',
    {
      class: 'book-form',
      onsubmit: async (formEvent) => {
        formEvent.preventDefault();
        if (submitting || available === 0) return;
        submitting = true;
        submit.disabled = true;
        submit.textContent = 'Бронируем…';
        try {
          const reservation = await api.book(
            { event_id: event.id, quantity },
            idempotencyKey,
          );
          const summary =
            reservation.total_price_rub > 0
              ? `${formatNumber(reservation.quantity)} ${plural(reservation.quantity, ['билет', 'билета', 'билетов'])} на ${formatPrice(reservation.total_price_rub)}`
              : `${formatNumber(reservation.quantity)} ${plural(reservation.quantity, ['билет', 'билета', 'билетов'])} бесплатно`;
          modal.close();
          toast(`Бронь создана: ${summary}`, 'ok');
          onBooked?.(reservation);
        } catch (error) {
          toast(describeError(error), 'error');
          // Новая попытка — новый ключ: предыдущая могла не дойти до сервера.
          idempotencyKey = crypto.randomUUID();
          submitting = false;
          submit.disabled = available === 0;
          submit.textContent = 'Подтвердить бронь';
        }
      },
    },
    h(
      'div',
      { class: 'book-form__row' },
      h('span', { class: 'field__label' }, 'Количество билетов'),
      h('div', { class: 'stepper' }, minus, counter, plus),
    ),
    hint,
    h('div', { class: 'book-form__total' }, h('span', { class: 'muted' }, 'Итого'), totalLabel),
    submit,
  );

  updateHint();

  const content = h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
    h(
      'div',
      { class: 'kv' },
      h('div', { class: 'kv__row' }, h('span', { class: 'kv__key' }, 'Цена билета'), h('span', { class: 'kv__val' }, formatPrice(event.price_rub))),
      h('div', { class: 'kv__row' }, h('span', { class: 'kv__key' }, 'Свободно мест'), h('span', { class: 'kv__val' }, formatNumber(available))),
      h('div', { class: 'kv__row' }, h('span', { class: 'kv__key' }, 'Начало'), h('span', { class: 'kv__val' }, formatDateTime(event.starts_at))),
    ),
    form,
  );

  const modal = openModal({
    title: 'Бронирование билетов',
    subtitle: event.title,
    content,
  });

  return modal;
}
