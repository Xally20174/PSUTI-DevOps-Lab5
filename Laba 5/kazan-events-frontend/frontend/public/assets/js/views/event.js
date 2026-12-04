/** Страница события: описание, площадка, артист, билеты и события рядом. */

import { api, isAbort } from '../api.js';
import { nearbyRow } from '../cards.js';
import { bookingDialog, emptyState, errorBox, genreBadge, progressBar, statusBadge } from '../components.js';
import { h, icon } from '../dom.js';
import {
  ageLabel,
  districtLabel,
  durationHours,
  formatDate,
  formatDateTime,
  formatDateTimeFull,
  formatPercent,
  formatPrice,
  formatTime,
  formatWeekday,
  genreColor,
  genreLabel,
} from '../format.js';
import { catalogs } from '../state.js';

function panel(title, body, extra = null) {
  return h(
    'section',
    { class: 'panel' },
    h('div', { class: 'panel__head' }, h('h3', null, title), extra),
    h('div', { class: 'panel__body' }, body),
  );
}

function kvRow(key, value) {
  return h('div', { class: 'kv__row' }, h('span', { class: 'kv__key' }, key), h('span', { class: 'kv__val' }, value));
}

export async function eventView({ outlet, params, signal, setPage }) {
  outlet.replaceChildren(
    h(
      'div',
      { class: 'boot', role: 'status' },
      h('span', { class: 'spinner', 'aria-hidden': 'true' }),
      h('p', null, 'Загружаем событие…'),
    ),
  );

  let event;
  try {
    event = await api.event(params.id, { signal });
  } catch (error) {
    if (isAbort(error)) return;
    outlet.replaceChildren(
      h('a', { class: 'crumb', href: '#/' }, icon('arrow-left', 'icon icon--xs'), 'К каталогу'),
      error.status === 404
        ? emptyState({
            title: 'Событие не найдено',
            text: 'Возможно, оно удалено или ссылка устарела. Вернитесь в каталог и выберите другое событие.',
            action: h('a', { class: 'btn btn--subtle btn--sm', href: '#/' }, 'Открыть каталог'),
            iconName: 'calendar',
          })
        : errorBox(error, () => eventView({ outlet, params, signal, setPage })),
    );
    return;
  }

  setPage?.({ eyebrow: 'Событие', title: event.title });

  const venue = event.venue ?? null;
  const artist = event.artist ?? null;
  const available = Number(event.available_tickets ?? 0);
  const bookable = event.status === 'published' && available > 0;

  const crumb = h('a', { class: 'crumb', href: '#/' }, icon('arrow-left', 'icon icon--xs'), 'К каталогу');

  const hero = h(
    'section',
    { class: 'detail-hero', style: { '--genre-color': genreColor(event.genre_code) } },
    h(
      'div',
      { class: 'detail-hero__badges' },
      genreBadge(event.genre_code),
      statusBadge(event.status),
      h('span', { class: 'badge' }, ageLabel(event.age_rating)),
    ),
    h('h2', null, event.title),
    h(
      'div',
      { class: 'detail-hero__meta' },
      h('span', { class: 'meta-item' }, icon('calendar', 'icon icon--xs'), `${formatDate(event.starts_at)}`),
      h('span', { class: 'meta-item' }, icon('clock', 'icon icon--xs'), `${formatWeekday(event.starts_at)}, ${formatTime(event.starts_at)} · ${durationHours(event.starts_at, event.ends_at)}`),
      venue
        ? h('span', { class: 'meta-item' }, icon('pin', 'icon icon--xs'), venue.name)
        : null,
      h('span', { class: 'meta-item' }, icon('wallet', 'icon icon--xs'), formatPrice(event.price_rub)),
    ),
  );

  const description = h(
    'div',
    { class: 'panel__body', style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
    h('p', { class: 'detail-description' }, event.description || 'Описание события не заполнено.'),
    event.tags.length
      ? h('div', { class: 'tags' }, ...event.tags.map((tag) => h('span', { class: 'tag' }, `#${tag}`)))
      : null,
  );

  const venueRows = venue
    ? h(
        'div',
        { class: 'kv' },
        kvRow('Название', venue.name),
        kvRow('Адрес', venue.formatted_address),
        kvRow('Район', districtLabel(venue.district_code, catalogs)),
        kvRow('Вместимость', `${venue.capacity} мест`),
        kvRow(
          'Координаты',
          venue.latitude !== null && venue.longitude !== undefined
            ? `${venue.latitude.toFixed(5)}, ${venue.longitude.toFixed(5)}`
            : 'не указаны',
        ),
      )
    : h('p', { class: 'muted' }, 'Информация о площадке недоступна.');

  const mapLink =
    venue && venue.latitude !== null && venue.longitude !== undefined
      ? h(
          'a',
          {
            class: 'btn btn--ghost btn--sm',
            href: `#/map?lat=${venue.latitude}&lon=${venue.longitude}&event=${event.id}`,
          },
          icon('map', 'icon icon--xs'),
          'На карте',
        )
      : null;

  const artistPanel = artist
    ? panel(
        'Артист',
        h(
          'div',
          { class: 'kv' },
          kvRow('Имя', artist.name),
          artist.primary_genre_code
            ? kvRow('Основной жанр', genreLabel(artist.primary_genre_code, catalogs))
            : null,
          artist.description ? h('p', { class: 'muted', style: { marginTop: '10px' } }, artist.description) : null,
        ),
      )
    : null;

  const nearbyHost = h('div', { class: 'nearby-list' }, h('p', { class: 'muted' }, 'Ищем события рядом…'));

  const ticketsPanel = h(
    'section',
    { class: 'panel' },
    h('div', { class: 'panel__head' }, h('h3', null, 'Билеты'), h('span', { class: 'badge' }, formatPercent(event.occupancy_percent))),
    h(
      'div',
      { class: 'panel__body', style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h(
        'div',
        { class: 'availability' },
        h(
          'div',
          { class: 'availability__top' },
          h('div', null, h('div', { class: 'availability__value' }, available > 0 ? `${available}` : '0'), h('div', { class: 'availability__hint' }, 'свободных мест')),
          h('div', { style: { textAlign: 'right' } }, h('div', { style: { fontWeight: '700' } }, formatPrice(event.price_rub)), h('div', { class: 'availability__hint' }, 'за билет')),
        ),
        progressBar(event.sold_tickets, event.ticket_quota),
      ),
      h(
        'button',
        {
          class: 'btn btn--primary btn--block',
          type: 'button',
          disabled: !bookable,
          onclick: () => bookingDialog(event),
        },
        icon('ticket', 'icon icon--xs'),
        bookable ? 'Забронировать билеты' : event.status !== 'published' ? 'Событие не опубликовано' : 'Свободных мест нет',
      ),
      h(
        'p',
        { class: 'field__hint' },
        'Бронь создаётся с ключом идемпотентности: повторная отправка не удвоит заказ.',
      ),
    ),
  );

  outlet.replaceChildren(
    crumb,
    h(
      'div',
      { class: 'detail' },
      h(
        'div',
        { class: 'detail__main' },
        hero,
        description,
        panel('Площадка', venueRows, mapLink),
        artistPanel,
        panel('События рядом', nearbyHost),
      ),
      h(
        'div',
        { class: 'detail__aside' },
        ticketsPanel,
        panel(
          'Параметры',
          h(
            'div',
            { class: 'kv' },
            kvRow('Жанр', genreLabel(event.genre_code, catalogs)),
            kvRow('Возраст', ageLabel(event.age_rating)),
            kvRow('Квота', `${event.ticket_quota} билетов`),
            kvRow('Продано', `${event.sold_tickets} билетов`),
            kvRow('Начало', formatDateTime(event.starts_at)),
            kvRow('Окончание', formatDateTime(event.ends_at)),
            kvRow('Создано', formatDateTimeFull(event.created_at)),
          ),
        ),
      ),
    ),
  );

  // Соседние события ищем от координат площадки, если они заданы.
  if (venue && venue.latitude !== null && venue.longitude !== undefined) {
    try {
      const page = await api.nearby(
        {
          latitude: venue.latitude,
          longitude: venue.longitude,
          radius_m: 2500,
          status: 'published',
          page_size: 6,
          include: 'venue',
        },
        { signal },
      );
      const items = (page.data ?? []).filter((item) => item.id !== event.id).slice(0, 5);
      if (!items.length) {
        nearbyHost.replaceChildren(h('p', { class: 'muted' }, 'В радиусе 2,5 км других опубликованных событий нет.'));
      } else {
        nearbyHost.replaceChildren(
          ...items.map((item) => nearbyRow(item)),
          h(
            'a',
            { class: 'btn btn--ghost btn--sm', href: `#/map?lat=${venue.latitude}&lon=${venue.longitude}`, style: { marginTop: '10px', alignSelf: 'flex-start' } },
            'Все события на карте',
          ),
        );
      }
    } catch (error) {
      if (!isAbort(error)) {
        nearbyHost.replaceChildren(h('p', { class: 'muted' }, 'Не удалось загрузить события рядом.'));
      }
    }
  } else {
    nearbyHost.replaceChildren(h('p', { class: 'muted' }, 'У площадки не указаны координаты — геопоиск недоступен.'));
  }

  window.scrollTo({ top: 0, behavior: 'auto' });
}
