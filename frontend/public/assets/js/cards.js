/** Карточка события для каталога и компактные строки для списков. */

import { bookingDialog, genreBadge, progressBar, statusBadge } from './components.js';
import { h, icon } from './dom.js';
import {
  ageLabel,
  districtLabel,
  formatDateShort,
  formatDistance,
  formatMonth,
  formatPrice,
  formatTime,
  genreColor,
  truncate,
} from './format.js';import { catalogs } from './state.js';

function dateParts(iso) {
  const day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric' }).format(new Date(iso));
  return { day, month: formatMonth(iso) };
}

export function eventCard(event) {
  const { day, month } = dateParts(event.starts_at);
  const venueName = event.venue?.name ?? 'Площадка уточняется';
  const district = event.venue?.district_code
    ? districtLabel(event.venue.district_code, catalogs)
    : null;
  const bookable = event.status === 'published' && Number(event.available_tickets) > 0;

  const bookButton = h(
    'button',
    {
      class: `btn ${bookable ? 'btn--subtle' : 'btn--ghost'} btn--sm`,
      type: 'button',
      disabled: !bookable,
      onclick: () => bookingDialog(event),
    },
    icon('ticket', 'icon icon--xs'),
    bookable ? 'Забронировать' : 'Нет мест',
  );

  return h(
    'article',
    { class: 'event-card', style: { '--genre-color': genreColor(event.genre_code) } },
    h('span', { class: 'event-card__stripe', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'event-card__top' },
      h(
        'div',
        { class: 'date-chip', 'aria-hidden': 'true' },
        h('span', { class: 'date-chip__day' }, day),
        h('span', { class: 'date-chip__month' }, month),
      ),
      h(
        'div',
        { class: 'event-card__heading' },
        h(
          'h3',
          { class: 'event-card__title' },
          h('a', { href: `#/events/${event.id}` }, event.title),
        ),
        h(
          'p',
          { class: 'event-card__subtitle' },
          icon('pin', 'icon icon--xs'),
          h('span', null, district ? `${venueName} · ${district}` : venueName),
        ),
      ),
    ),
    h(
      'div',
      { class: 'event-card__meta' },
      genreBadge(event.genre_code),
      h('span', { class: 'meta-item' }, icon('clock', 'icon icon--xs'), formatTime(event.starts_at)),
      h('span', { class: 'meta-item' }, ageLabel(event.age_rating)),
      event.distance_m !== undefined
        ? h('span', { class: 'meta-item' }, icon('map', 'icon icon--xs'), formatDistance(event.distance_m))
        : null,
      event.status !== 'published' ? statusBadge(event.status) : null,
    ),
    progressBar(event.sold_tickets, event.ticket_quota),
    h(
      'div',
      { class: 'event-card__foot' },
      h(
        'div',
        { class: 'event-card__price' },
        h('strong', null, formatPrice(event.price_rub)),
        h('span', null, `билет · ${event.available_tickets > 0 ? `${event.available_tickets} свободно` : 'мест нет'}`),
      ),
      bookButton,
    ),
  );
}

/** Компактная строка «событие рядом» для страницы события. */
export function nearbyRow(event) {
  return h(
    'div',
    { class: 'nearby-item' },
    h(
      'div',
      { style: { minWidth: '0' } },
      h('a', { class: 'nearby-item__title', href: `#/events/${event.id}` }, truncate(event.title, 48)),
      h(
        'div',
        { class: 'nearby-item__sub' },
        `${formatDateShort(event.starts_at)}, ${formatTime(event.starts_at)} · ${formatPrice(event.price_rub)}`,
      ),
    ),
    h(
      'span',
      { class: 'nearby-item__distance' },
      Number(event.distance_m) < 50 ? 'та же площадка' : formatDistance(event.distance_m),
    ),
  );
}
