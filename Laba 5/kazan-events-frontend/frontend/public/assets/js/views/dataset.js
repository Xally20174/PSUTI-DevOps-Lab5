/** Сведения о наборе данных, версиях и состоянии сервисов. */

import { api, isAbort } from '../api.js';
import { errorBox, loadingBlock } from '../components.js';
import { h, icon } from '../dom.js';
import { formatDateTimeFull, formatNumber } from '../format.js';

const COUNT_LABELS = {
  artists: 'Артисты',
  venues: 'Площадки',
  series: 'Серии',
  events: 'События',
  reservations: 'Брони',
};

function metaCard(label, value, mono = false) {
  return h(
    'div',
    { class: 'meta-item-card' },
    h('div', { class: 'meta-item-card__label' }, label),
    h('div', { class: 'meta-item-card__value', style: mono ? { fontFamily: 'var(--mono)', fontSize: '13px' } : null }, value),
  );
}

function statusRow(label, ok, detail) {
  return h(
    'div',
    { class: 'kv__row' },
    h('span', { class: 'kv__key' }, label),
    h(
      'span',
      { class: 'kv__val', style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } },
      h('span', { class: `dot ${ok ? 'dot--ok' : 'dot--fail'}`, 'aria-hidden': 'true' }),
      detail,
    ),
  );
}

export async function datasetView({ outlet, signal, setPage }) {
  setPage?.({ eyebrow: 'Служебное', title: 'Данные и метаданные' });
  outlet.replaceChildren();
  const host = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '18px' } });
  outlet.appendChild(host);
  host.appendChild(loadingBlock('Загружаем сведения о наборе…'));

  try {
    const [summary, live, ready] = await Promise.allSettled([
      api.summary(),
      api.live(),
      api.health(),
    ]);

    if (summary.status === 'rejected') {
      host.replaceChildren(errorBox(summary.reason, () => datasetView({ outlet, signal, setPage })));
      return;
    }

    const data = summary.value;
    const dataset = data.dataset ?? {};
    const counts = data.counts ?? {};

    host.replaceChildren(
      // Шапка набора.
      h(
        'section',
        { class: 'card card--pad', style: { display: 'flex', flexWrap: 'wrap', gap: '18px', alignItems: 'center', justifyContent: 'space-between' } },
        h(
          'div',
          null,
          h('h2', { class: 'card__title', style: { fontSize: '18px' } }, `${data.backend_version} · схема ${data.schema_version}`),
          h(
            'p',
            { class: 'muted', style: { marginTop: '4px', fontSize: '13px' } },
            `Набор ${dataset.dataset_kind === 'sample' ? 'демонстрационный' : 'пользовательский'} · точка отсчёта ${formatDateTimeFull(data.reference_time)}`,
          ),
        ),
        h(
          'div',
          { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
          h('a', { class: 'btn btn--ghost btn--sm', href: '/docs', target: '_blank', rel: 'noopener' }, icon('external', 'icon icon--xs'), 'Swagger UI'),
          h('a', { class: 'btn btn--ghost btn--sm', href: '/redoc', target: '_blank', rel: 'noopener' }, icon('external', 'icon icon--xs'), 'ReDoc'),
        ),
      ),

      // Основные параметры.
      h(
        'div',
        { class: 'meta-grid' },
        metaCard('Версия бэкенда', data.backend_version),
        metaCard('Версия API', data.api_version),
        metaCard('Версия схемы', data.schema_version),
        metaCard('PostgreSQL', `major ${data.postgres_major}`),
        metaCard('PostGIS', data.postgis_major_minor),
        metaCard('Идентификатор набора', dataset.dataset_id, true),
        metaCard('Версия демоданных', dataset.sample_seed_version ?? '—'),
        metaCard('Создан', formatDateTimeFull(dataset.created_at)),
      ),

      // Количества записей.
      h(
        'section',
        { class: 'card' },
        h('div', { class: 'card__head' }, h('h2', { class: 'card__title' }, 'Состав каталога')),
        h(
          'div',
          { class: 'card__body' },
          h(
            'div',
            { class: 'counts-grid' },
            ...Object.entries(counts).map(([name, count]) =>
              h(
                'div',
                { class: 'count-card' },
                h('div', { class: 'count-card__value' }, formatNumber(count)),
                h('div', { class: 'count-card__label' }, COUNT_LABELS[name] ?? name),
              ),
            ),
          ),
        ),
      ),

      h(
        'div',
        { class: 'dataset-columns' },
        // Возможности и лимиты.
        h(
          'section',
          { class: 'panel' },
          h('div', { class: 'panel__head' }, h('h3', null, 'Возможности API')),
          h(
            'div',
            { class: 'panel__body', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
            h('ul', { class: 'feature-list' }, ...data.features.map((feature) => h('li', null, feature))),
            h(
              'div',
              { class: 'kv' },
              ...Object.entries(data.limits ?? {}).map(([name, value]) =>
                h('div', { class: 'kv__row' }, h('span', { class: 'kv__key' }, name), h('span', { class: 'kv__val' }, String(value))),
              ),
            ),
          ),
        ),

        // Состояние сервисов.
        h(
          'section',
          { class: 'panel' },
          h('div', { class: 'panel__head' }, h('h3', null, 'Состояние сервисов')),
          h(
            'div',
            { class: 'panel__body' },
            h(
              'div',
              { class: 'kv' },
              statusRow('Бэкенд (health/live)', live.status === 'fulfilled', live.status === 'fulfilled' ? 'отвечает' : 'недоступен'),
              statusRow('База данных (health/ready)', ready.status === 'fulfilled', ready.status === 'fulfilled' ? 'готова' : 'не готова'),
              h('div', { class: 'kv__row' }, h('span', { class: 'kv__key' }, 'Контрольная точка'), h('span', { class: 'kv__val' }, `${data.control_point.latitude.toFixed(5)}, ${data.control_point.longitude.toFixed(5)}`)),
              h('div', { class: 'kv__row' }, h('span', { class: 'kv__key' }, 'Радиус по умолчанию'), h('span', { class: 'kv__val' }, `${formatNumber(data.control_point.radius_m)} м`)),
            ),
          ),
        ),
      ),

      // Пояснение.
      h(
        'p',
        { class: 'field__hint' },
        'Значения получены из GET /api/v1/dataset/summary и GET /health/*. Данные хранятся в томе kazan-events-db-data и переживают перезапуск контейнеров.',
      ),
    );
  } catch (error) {
    if (isAbort(error)) return;
    host.replaceChildren(errorBox(error, () => datasetView({ outlet, signal, setPage })));
  }
}
