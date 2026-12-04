/**
 * Схематичная карта казанских площадок.
 *
 * Внешние картографические сервисы не используются: приложение остаётся
 * автономным, а точки строятся по координатам из GeoJSON API. Схема
 * поддерживает перетаскивание, зум и поиск событий в радиусе.
 */

import { api, describeError, isAbort } from '../api.js';
import { emptyState, errorBox, loadingBlock } from '../components.js';
import { h, icon, s } from '../dom.js';
import {
  ageLabel,
  formatDateShort,
  formatDistance,
  formatPrice,
  formatTime,
  genreColor,
  genreLabel,
} from '../format.js';
import { catalogs, store } from '../state.js';

const RADIUS_OPTIONS = [500, 1000, 2000, 3000, 5000, 10000];
const WORLD_SCALE = 3200; // пикселей схемы на градус широты

function createProjection(points, center) {
  const all = [...points, center].filter(Boolean);
  const lons = all.map((point) => point.lon);
  const lats = all.map((point) => point.lat);
  let west = Math.min(...lons);
  let east = Math.max(...lons);
  let south = Math.min(...lats);
  let north = Math.max(...lats);
  if (east - west < 0.02) {
    west -= 0.01;
    east += 0.01;
  }
  if (north - south < 0.02) {
    south -= 0.01;
    north += 0.01;
  }
  const padX = (east - west) * 0.08;
  const padY = (north - south) * 0.08;
  west -= padX;
  east += padX;
  south -= padY;
  north += padY;

  const cosLat = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const width = (east - west) * WORLD_SCALE * cosLat;
  const height = (north - south) * WORLD_SCALE;

  return {
    width,
    height,
    project(lon, lat) {
      return { x: (lon - west) * WORLD_SCALE * cosLat, y: (north - lat) * WORLD_SCALE };
    },
    unproject(x, y) {
      return { lon: west + x / (WORLD_SCALE * cosLat), lat: north - y / WORLD_SCALE };
    },
    metersPerUnit: 111320 / WORLD_SCALE,
  };
}

function buildGrid(projection, gridGroup) {
  const step = 0.05;
  const start = projection.unproject(0, projection.height);
  const end = projection.unproject(projection.width, 0);

  for (let lon = Math.ceil(start.lon / step) * step; lon <= end.lon; lon += step) {
    const x1 = projection.project(lon, start.lat).x;
    const x2 = projection.project(lon, end.lat).x;
    gridGroup.appendChild(
      s('line', { x1, y1: 0, x2, y2: projection.height, stroke: 'rgba(148,163,184,0.16)', 'stroke-width': '0.6' }),
    );
    gridGroup.appendChild(
      s(
        'text',
        {
          x: (x1 + x2) / 2,
          y: projection.height - 12,
          fill: 'rgba(148,163,184,0.6)',
          'font-size': '9',
          'text-anchor': 'middle',
        },
        `${lon.toFixed(2)}°`,
      ),
    );
  }

  for (let lat = Math.ceil(start.lat / step) * step; lat <= end.lat; lat += step) {
    const y1 = projection.project(start.lon, lat).y;
    const y2 = projection.project(end.lon, lat).y;
    gridGroup.appendChild(
      s('line', { x1: 0, y1, x2: projection.width, y2, stroke: 'rgba(148,163,184,0.16)', 'stroke-width': '0.6' }),
    );
    gridGroup.appendChild(
      s(
        'text',
        {
          x: 6,
          y: y1 - 4,
          fill: 'rgba(148,163,184,0.6)',
          'font-size': '9',
        },
        `${lat.toFixed(2)}°`,
      ),
    );
  }
}

export async function mapView({ outlet, query, signal, setPage }) {
  outlet.replaceChildren();

  const controlPoint = store.meta?.control_point ?? { latitude: 55.795518, longitude: 49.124544 };

  const state = {
    genre: query.get('genre') ?? '',
    radius: Number(query.get('radius') ?? 3000),
    center: {
      lat: Number(query.get('lat') ?? controlPoint.latitude),
      lon: Number(query.get('lon') ?? controlPoint.longitude),
    },
    selectedId: query.get('event') ?? null,
    nearbyMode: Boolean(query.get('nearby')),
  };

  let events = [];
  let venues = [];
  let projection = null;
  let view = { zoom: 1, cx: 0, cy: 0 };
  let radiusCircle = null;
  let markersLayer = null;
  let svg = null;
  let markerNodes = new Map();

  const side = h('aside', { class: 'map-side' });
  const mapCanvas = h('div', { class: 'map-canvas' });

  const genreSelect = h(
    'select',
    { class: 'select', 'aria-label': 'Жанр' },
    h('option', { value: '' }, 'Все жанры'),
    ...[...catalogs.genres].map(([code, name]) => h('option', { value: code }, name)),
  );
  genreSelect.value = state.genre;

  const radiusSelect = h(
    'select',
    { class: 'select', 'aria-label': 'Радиус поиска' },
    ...RADIUS_OPTIONS.map((radius) =>
      h('option', { value: String(radius) }, radius >= 1000 ? `${radius / 1000} км` : `${radius} м`),
    ),
  );
  radiusSelect.value = String(state.radius);

  const nearbyButton = h(
    'button',
    { class: 'btn btn--primary btn--sm', type: 'button' },
    icon('search', 'icon icon--xs'),
    'Искать рядом',
  );

  const resetCenterButton = h(
    'button',
    { class: 'btn btn--ghost btn--sm', type: 'button' },
    'К точке из meta',
  );

  const toolbar = h(
    'div',
    { class: 'map-toolbar' },
    genreSelect,
    radiusSelect,
    nearbyButton,
    resetCenterButton,
    h('span', { class: 'filters__spacer' }),
    h('span', { class: 'radius-badge' }, `${formatDistance(state.radius)} вокруг центра`),
  );

  const legend = h('div', { class: 'legend' });

  const mapCard = h(
    'div',
    { class: 'map-card' },
    toolbar,
    mapCanvas,
    legend,
  );

  outlet.append(
    h('div', { class: 'map-layout' }, mapCard, side),
    h(
      'p',
      { class: 'field__hint', style: { marginTop: '12px' } },
      'Схема построена по координатам площадок из API, а не по улично-дорожной сети. Нажмите на точку, чтобы выбрать событие; перетаскивайте схему и используйте колесо мыши для зума.',
    ),
  );

  function setSelected(id) {
    state.selectedId = id;
    for (const [markerId, node] of markerNodes) {
      node.classList.toggle('is-selected', markerId === id);
    }
    const event = events.find((item) => item.properties.id === id);
    side.replaceChildren(selectedCard(event), nearbyPanel());
  }

  function selectedCard(feature) {
    if (!feature) {
      return h(
        'section',
        { class: 'panel' },
        h('div', { class: 'panel__head' }, h('h3', null, 'Выберите событие')),
        h(
          'div',
          { class: 'panel__body' },
          h('p', { class: 'map-side__hint' }, 'Нажмите на цветную точку на схеме — здесь появятся детали события.'),
        ),
      );
    }
    const props = feature.properties;
    return h(
      'section',
      { class: 'panel' },
      h(
        'div',
        { class: 'panel__head' },
        h('h3', null, genreLabel(props.genre_code, catalogs)),
        h('span', { class: 'badge', style: { '--genre-color': genreColor(props.genre_code) } }, ageLabel(props.age_rating)),
      ),
      h(
        'div',
        { class: 'panel__body', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
        h('h4', { style: { fontSize: '15px', lineHeight: '1.35' } }, props.title),
        h(
          'p',
          { class: 'map-side__hint' },
          `${formatDateShort(props.starts_at)}, ${formatTime(props.starts_at)} · ${formatPrice(props.price_rub)}`,
        ),
        props.venue
          ? h('p', { class: 'map-side__hint' }, `${props.venue.name}, ${props.venue.formatted_address}`)
          : null,
        h(
          'div',
          { class: 'progress__caption' },
          h('span', null, `Свободно: ${props.available_tickets}`),
          h('span', null, `Квота: ${props.ticket_quota}`),
        ),
        h('a', { class: 'btn btn--subtle btn--sm', href: `#/events/${props.id}` }, 'Открыть событие'),
      ),
    );
  }

  const nearbyResults = h('div', { class: 'map-result' });

  function nearbyPanel() {
    return h(
      'section',
      { class: 'panel' },
      h('div', { class: 'panel__head' }, h('h3', null, 'В радиусе поиска'), h('span', { class: 'badge' }, formatDistance(state.radius))),
      h('div', { class: 'panel__body' }, nearbyResults),
    );
  }

  async function runNearby() {
    nearbyResults.replaceChildren(loadingBlock('Ищем события рядом…'));
    try {
      const page = await api.nearby(
        {
          latitude: state.center.lat,
          longitude: state.center.lon,
          radius_m: state.radius,
          status: 'published',
          page_size: 100,
          include: 'venue',
        },
        { signal },
      );
      const items = page.data ?? [];
      if (!items.length) {
        nearbyResults.replaceChildren(
          h('p', { class: 'map-side__hint' }, 'В выбранном радиусе событий нет. Увеличьте радиус или переместите центр.'),
        );
      } else {
        nearbyResults.replaceChildren(
          ...items.map((event) =>
            h(
              'a',
              { class: 'map-result__item', href: `#/events/${event.id}` },
              h('div', { class: 'map-result__title' }, event.title),
              h(
                'div',
                { class: 'map-result__sub' },
                `${formatDateShort(event.starts_at)} · ${formatPrice(event.price_rub)} · ${
                  Number(event.distance_m) < 50 ? 'та же площадка' : formatDistance(event.distance_m)
                }`,
              ),
            ),
          ),
        );
      }
    } catch (error) {
      if (isAbort(error)) return;
      nearbyResults.replaceChildren(h('p', { class: 'map-side__hint' }, describeError(error)));
    }
  }

  function applyView() {
    if (!projection || !svg) return;
    const visibleWidth = projection.width / view.zoom;
    const visibleHeight = projection.height / view.zoom;
    svg.setAttribute(
      'viewBox',
      `${view.cx - visibleWidth / 2} ${view.cy - visibleHeight / 2} ${visibleWidth} ${visibleHeight}`,
    );
    const markerRadius = 5.5 / view.zoom;
    for (const node of markerNodes.values()) {
      node.setAttribute('r', String(markerRadius));
      node.setAttribute('stroke-width', String(1.2 / view.zoom));
    }
    if (radiusCircle) {
      radiusCircle.setAttribute('r', String(state.radius / projection.metersPerUnit));
    }
  }

  function fitView() {
    if (!projection) return;
    view = { zoom: 1, cx: projection.width / 2, cy: projection.height / 2 };
    applyView();
  }

  function worldFromPointer(event) {
    const rect = svg.getBoundingClientRect();
    const visibleWidth = projection.width / view.zoom;
    const visibleHeight = projection.height / view.zoom;
    const scale = Math.min(rect.width / visibleWidth, rect.height / visibleHeight);
    const offsetX = (rect.width - visibleWidth * scale) / 2;
    const offsetY = (rect.height - visibleHeight * scale) / 2;
    return {
      x: view.cx - visibleWidth / 2 + (event.clientX - rect.left - offsetX) / scale,
      y: view.cy - visibleHeight / 2 + (event.clientY - rect.top - offsetY) / scale,
      scale,
    };
  }

  function renderMap() {
    mapCanvas.replaceChildren();
    markerNodes = new Map();

    if (!projection) {
      mapCanvas.appendChild(
        emptyState({
          title: 'Нет координат',
          text: 'В каталоге нет событий с координатами площадок — схема пуста.',
          iconName: 'map',
        }),
      );
      return;
    }

    svg = s('svg', {
      viewBox: `0 0 ${projection.width} ${projection.height}`,
      role: 'img',
      'aria-label': 'Схема площадок Казани',
      preserveAspectRatio: 'xMidYMid meet',
    });

    const grid = s('g', { class: 'map-grid' });
    buildGrid(projection, grid);
    svg.appendChild(grid);

    // Площадки — маленькие ромбы для контекста.
    const venuesLayer = s('g', { opacity: '0.55' });
    for (const feature of venues) {
      const [lon, lat] = feature.geometry.coordinates;
      const { x, y } = projection.project(lon, lat);
      const venueNode = s('rect', {
        x: x - 2.2,
        y: y - 2.2,
        width: 4.4,
        height: 4.4,
        rx: 1,
        fill: '#94a3b8',
        transform: `rotate(45 ${x} ${y})`,
      });
      const title = s('title');
      title.textContent = feature.properties.name;
      venueNode.appendChild(title);
      venuesLayer.appendChild(venueNode);
    }
    svg.appendChild(venuesLayer);

    // Радиус поиска.
    radiusCircle = s('circle', {
      cx: 0,
      cy: 0,
      r: 0,
      fill: 'rgba(79,70,229,0.10)',
      stroke: 'rgba(129,140,248,0.85)',
      'stroke-width': '1.6',
      'vector-effect': 'non-scaling-stroke',
    });
    svg.appendChild(radiusCircle);

    markersLayer = s('g');
    markersLayer.setAttribute('class', 'markers');
    for (const feature of events) {
      const props = feature.properties;
      const [lon, lat] = feature.geometry.coordinates;
      const { x, y } = projection.project(lon, lat);
      const marker = s('circle', {
        cx: x,
        cy: y,
        r: 5.5,
        fill: genreColor(props.genre_code),
        stroke: '#0f172a',
        'stroke-width': '1.2',
        class: `marker${props.id === state.selectedId ? ' is-selected' : ''}`,
        tabindex: '0',
        role: 'button',
        'aria-label': `${props.title}, ${formatPrice(props.price_rub)}`,
      });
      const title = s('title');
      title.textContent = `${props.title} · ${formatDateShort(props.starts_at)} · ${formatPrice(props.price_rub)}`;
      marker.appendChild(title);
      marker.addEventListener('click', (event) => {
        event.stopPropagation();
        setSelected(props.id);
      });
      marker.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setSelected(props.id);
        }
      });
      markerNodes.set(props.id, marker);
      markersLayer.appendChild(marker);
    }
    svg.appendChild(markersLayer);

    // Центр поиска.
    const center = projection.project(state.center.lon, state.center.lat);
    radiusCircle.setAttribute('cx', String(center.x));
    radiusCircle.setAttribute('cy', String(center.y));
    svg.appendChild(
      s(
        'g',
        { class: 'map-center', 'pointer-events': 'none' },
        s('circle', { cx: center.x, cy: center.y, r: 6 / view.zoom, fill: '#fff', stroke: '#4f46e5', 'stroke-width': '2' }),
        s('circle', { cx: center.x, cy: center.y, r: 2 / view.zoom, fill: '#4f46e5' }),
      ),
    );

    mapCanvas.appendChild(svg);

    const zoomBox = h(
      'div',
      { class: 'map-zoom' },
      h('button', { type: 'button', 'aria-label': 'Приблизить', onclick: () => zoomBy(1.4) }, '+'),
      h('button', { type: 'button', 'aria-label': 'Отдалить', onclick: () => zoomBy(1 / 1.4) }, '−'),
      h('button', { type: 'button', 'aria-label': 'Показать весь город', onclick: () => fitView() }, '⤢'),
    );
    mapCanvas.appendChild(zoomBox);

    applyView();
    attachInteractions();
  }

  function zoomBy(factor, anchor = null) {
    const next = Math.min(8, Math.max(1, view.zoom * factor));
    if (next === view.zoom) return;
    if (anchor) {
      const ratio = view.zoom / next;
      view.cx = anchor.x - (anchor.x - view.cx) * ratio;
      view.cy = anchor.y - (anchor.y - view.cy) * ratio;
    }
    view.zoom = next;
    applyView();
  }

  function attachInteractions() {
    let dragging = false;
    let moved = 0;
    let last = null;

    svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      const factor = Math.pow(1.0015, -event.deltaY);
      zoomBy(factor, worldFromPointer(event));
    }, { passive: false });

    svg.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      // Клик по точке не должен превращаться в перенос центра схемы.
      if (event.target?.classList?.contains('marker')) return;
      dragging = true;
      moved = 0;
      last = { x: event.clientX, y: event.clientY };
      mapCanvas.classList.add('is-dragging');
      svg.setPointerCapture(event.pointerId);
    });

    svg.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const dx = event.clientX - last.x;
      const dy = event.clientY - last.y;
      moved += Math.abs(dx) + Math.abs(dy);
      last = { x: event.clientX, y: event.clientY };
      const rect = svg.getBoundingClientRect();
      const visibleWidth = projection.width / view.zoom;
      const visibleHeight = projection.height / view.zoom;
      view.cx -= dx * (visibleWidth / rect.width);
      view.cy -= dy * (visibleHeight / rect.height);
      applyView();
    });

    const endDrag = (event) => {
      if (!dragging) return;
      dragging = false;
      mapCanvas.classList.remove('is-dragging');
      if (moved < 6) {
        const point = worldFromPointer(event);
        const geo = projection.unproject(point.x, point.y);
        state.center = { lat: geo.lat, lon: geo.lon };
        renderMap();
        runNearby();
      }
    };

    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', () => {
      dragging = false;
      mapCanvas.classList.remove('is-dragging');
    });
  }

  async function loadData() {
    mapCanvas.replaceChildren(loadingBlock('Загружаем площадки…'));
    try {
      const params = { status: 'published', limit: 1000 };
      if (state.genre) params.genre_code = state.genre;
      const [eventsGeo, venuesGeo] = await Promise.all([
        api.eventsGeo(params, { signal }),
        api.venuesGeo({ limit: 1000 }, { signal }),
      ]);
      events = (eventsGeo.features ?? []).filter(
        (feature) => feature.geometry?.coordinates?.length === 2,
      );
      venues = (venuesGeo.features ?? []).filter(
        (feature) => feature.geometry?.coordinates?.length === 2,
      );
      const points = events.map((feature) => ({
        lon: feature.geometry.coordinates[0],
        lat: feature.geometry.coordinates[1],
      }));
      projection = createProjection(points, { lon: state.center.lon, lat: state.center.lat });
      fitView();
      renderMap();
      renderLegend();
      setSelected(state.selectedId);
      // Список в радиусе показываем сразу: пользователь видит результат без лишнего клика.
      runNearby();
    } catch (error) {
      if (isAbort(error)) return;
      mapCanvas.replaceChildren(errorBox(error, () => loadData()));
    }
  }

  function renderLegend() {
    const present = new Map();
    for (const feature of events) {
      present.set(feature.properties.genre_code, (present.get(feature.properties.genre_code) ?? 0) + 1);
    }
    legend.replaceChildren(
      ...[...present].map(([code, count]) =>
        h(
          'span',
          { class: 'legend__item' },
          h('span', { class: 'legend__swatch', style: { '--genre-color': genreColor(code) } }),
          `${genreLabel(code, catalogs)} · ${count}`,
        ),
      ),
      h('span', { class: 'legend__item' }, '◈ площадка'),
    );
  }

  genreSelect.addEventListener('change', () => {
    state.genre = genreSelect.value;
    loadData();
  });

  radiusSelect.addEventListener('change', () => {
    state.radius = Number(radiusSelect.value);
    toolbar.querySelector('.radius-badge').textContent = `${formatDistance(state.radius)} вокруг центра`;
    if (radiusCircle) {
      radiusCircle.setAttribute('r', String(state.radius / projection.metersPerUnit));
    }
    if (state.nearbyMode) runNearby();
  });

  nearbyButton.addEventListener('click', () => {
    state.nearbyMode = true;
    runNearby();
    side.replaceChildren(selectedCard(events.find((item) => item.properties.id === state.selectedId)), nearbyPanel());
  });

  resetCenterButton.addEventListener('click', () => {
    state.center = { lat: controlPoint.latitude, lon: controlPoint.longitude };
    renderMap();
    runNearby();
  });

  setPage?.({ eyebrow: 'Геопоиск', title: 'Карта событий' });

  side.replaceChildren(selectedCard(null), nearbyPanel());
  await loadData();
}
