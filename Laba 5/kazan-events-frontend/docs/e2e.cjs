/* End-to-end проверка интерфейса через Chrome DevTools Protocol. */
const fs = require('fs');
const path = require('path');

const PORT = 9222;
const BASE = 'http://localhost:8080/';
const OUT = 'E:/Deepseek Workspace/kazan-events-frontend/docs';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getTarget() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((item) => item.type === 'page');
      if (page) return page;
    } catch {
      /* Chrome ещё поднимается */
    }
    await sleep(250);
  }
  throw new Error('Не удалось найти вкладку Chrome');
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.onmessage = (event) => this.dispatch(event.data);
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error('WebSocket error'));
    });
    return new CDP(ws);
  }

  dispatch(raw) {
    const message = JSON.parse(raw);
    if (message.id && this.pending.has(message.id)) {
      const { resolve, reject } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
      return;
    }
    if (message.method) {
      for (const handler of this.handlers.get(message.method) ?? []) handler(message.params);
    }
  }

  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }

  close() {
    this.ws.close();
  }
}

const problems = [];

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
    throw new Error(`JS: ${detail}`);
  }
  return result.result.value;
}

async function waitFor(cdp, expression, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await evaluate(cdp, expression)) return true;
    await sleep(120);
  }
  throw new Error(`Таймаут ожидания: ${label}`);
}

function check(condition, label) {
  if (condition) {
    console.log(`ok   ${label}`);
  } else {
    problems.push(label);
    console.log(`FAIL ${label}`);
  }
}

async function shot(cdp, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
}

async function main() {
  const target = await getTarget();
  const cdp = await CDP.connect(target.webSocketDebuggerUrl);

  cdp.on('Runtime.exceptionThrown', (event) => {
    problems.push(`исключение: ${event.exceptionDetails.exception?.description ?? event.exceptionDetails.text}`);
  });
  cdp.on('Runtime.consoleAPICalled', (event) => {
    if (event.type === 'error') {
      problems.push(`console.error: ${event.args.map((arg) => arg.value ?? arg.description).join(' ')}`);
    }
  });
  cdp.on('Log.entryAdded', (event) => {
    if (event.entry.level === 'error') problems.push(`log: ${event.entry.text} ${event.entry.url ?? ''}`);
  });

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

  // --- Каталог ---
  await cdp.send('Page.navigate', { url: `${BASE}#/` });
  await waitFor(cdp, "document.querySelectorAll('.event-card').length > 0", 'карточки каталога');
  const cards = await evaluate(cdp, "document.querySelectorAll('.event-card').length");
  check(cards > 0, `каталог отрисовал карточки (${cards})`);

  const heroPrice = await evaluate(cdp, "document.querySelector('.hero-stat__value').textContent");
  check(heroPrice !== '—', `сводка загружена (${heroPrice})`);

  const totalText = await evaluate(cdp, "document.querySelector('.results-head__count').textContent");
  check(/Найдено\s+\d+/.test(totalText.replace(/\s+/g, ' ')), `счётчик результатов: ${totalText.trim()}`);

  // Фильтр по жанру.
  await evaluate(
    cdp,
    `(() => { const s = document.querySelectorAll('.filters select')[0];
       s.value = 'concert'; s.dispatchEvent(new Event('change')); return true; })()`,
  );
  await sleep(900);
  const allConcert = await evaluate(
    cdp,
    "[...document.querySelectorAll('.event-card .badge--genre')].every((b) => b.textContent === 'Концерт')",
  );
  check(allConcert, 'фильтр по жанру применяется');

  // Поиск.
  await evaluate(
    cdp,
    `(() => { const s = document.querySelector('.filters input[type=search]');
       s.value = 'событие 01'; s.dispatchEvent(new Event('input')); return true; })()`,
  );
  await sleep(900);
  const searchCount = await evaluate(cdp, "document.querySelectorAll('.event-card').length");
  check(searchCount >= 1, `поиск вернул результаты (${searchCount})`);

  await evaluate(cdp, "document.querySelector('.filters__foot button').click()");
  await sleep(900);

  // --- Бронирование ---
  const before = await evaluate(
    cdp,
    "fetch('/api/v1/reservations?page_size=1').then((r) => r.json()).then((j) => j.meta.total)",
  );
  await evaluate(
    cdp,
    `(() => { const card = [...document.querySelectorAll('.event-card')]
        .find((c) => { const b = c.querySelector('button'); return b && !b.disabled; });
       card.querySelector('button').click(); return true; })()`,
  );
  await waitFor(cdp, "!document.getElementById('modal').hidden", 'модальное окно брони');
  check(true, 'диалог бронирования открылся');

  await evaluate(cdp, "document.querySelectorAll('.stepper__btn')[1].click()");
  const totalLabel = await evaluate(cdp, "document.querySelector('.book-form__total strong').textContent");
  check(/₽|Бесплатно/.test(totalLabel), `итоговая сумма пересчитана (${totalLabel})`);

  await evaluate(cdp, "document.querySelector('.book-form button[type=submit]').click()");
  await waitFor(cdp, "document.getElementById('modal').hidden", 'закрытие диалога после брони');
  await sleep(600);
  const after = await evaluate(
    cdp,
    "fetch('/api/v1/reservations?page_size=1').then((r) => r.json()).then((j) => j.meta.total)",
  );
  check(after === before + 1, `бронь создана через API (${before} → ${after})`);

  // --- Страница события ---
  await evaluate(cdp, "document.querySelector('.event-card__title a').click()");
  await waitFor(cdp, "document.querySelector('.detail-hero h2')?.textContent.length > 0", 'страница события');
  const eventTitle = await evaluate(cdp, "document.querySelector('.detail-hero h2').textContent");
  check(Boolean(eventTitle), `событие открылось: ${eventTitle}`);
  const nearby = await evaluate(cdp, "document.querySelectorAll('.nearby-item').length");
  check(nearby > 0, `геопоиск на странице события (${nearby})`);

  await shot(cdp, 'event');

  // --- Карта ---
  await evaluate(cdp, "location.hash = '#/map'");
  await waitFor(cdp, "document.querySelectorAll('.map-canvas .marker').length > 0", 'маркеры карты');
  const markers = await evaluate(cdp, "document.querySelectorAll('.map-canvas .marker').length");
  check(markers > 0, `на карте ${markers} маркеров`);

  await evaluate(cdp, "document.querySelector('.map-toolbar .btn--primary').click()");
  await waitFor(cdp, "document.querySelectorAll('.map-result__item').length > 0", 'результаты поиска рядом');
  const nearbyRows = await evaluate(cdp, "document.querySelectorAll('.map-result__item').length");
  check(nearbyRows > 0, `поиск рядом вернул ${nearbyRows} событий`);

  await evaluate(cdp, "document.querySelectorAll('.map-canvas .marker')[0].dispatchEvent(new MouseEvent('click', {bubbles: true}))");
  await sleep(400);
  const selected = await evaluate(cdp, "document.querySelector('.map-side h4')?.textContent ?? ''");
  check(selected.length > 0, `выбор маркера показывает событие: ${selected}`);

  await shot(cdp, 'map');

  // --- Бронирования ---
  await evaluate(cdp, "location.hash = '#/reservations'");
  await waitFor(cdp, "document.querySelectorAll('.table tbody tr').length >= 5", 'таблица броней');
  const stats = await evaluate(cdp, "document.querySelectorAll('.stat__value').length");
  check(stats === 4, `сводка броней (${stats} показателя)`);

  const firstCancel = await evaluate(cdp, "document.querySelector('.table tbody button.btn--danger') !== null");
  check(firstCancel, 'есть кнопка отмены брони');
  await shot(cdp, 'reservations');

  // --- Аналитика ---
  await evaluate(cdp, "location.hash = '#/analytics'");
  await waitFor(cdp, "document.querySelectorAll('.chart__row').length > 0", 'диаграмма аналитики');
  const groups = await evaluate(cdp, "document.querySelectorAll('.chart__row').length");
  check(groups > 0, `диаграмма по группам (${groups})`);

  await evaluate(cdp, "[...document.querySelectorAll('.segmented button')].find((b) => b.textContent === 'Бронирования').click()");
  await waitFor(cdp, "document.querySelectorAll('.chart__row').length > 0", 'аналитика броней');
  const resGroups = await evaluate(cdp, "document.querySelectorAll('.chart__row').length");
  check(resGroups > 0, `аналитика бронирований (${resGroups} групп)`);

  await evaluate(cdp, "document.querySelectorAll('.metric-list input')[1].click()");
  await sleep(900);
  const metricRows = await evaluate(cdp, "document.querySelectorAll('.table thead th').length");
  check(metricRows >= 3, `переключение метрик пересчитало отчёт (${metricRows} колонок)`);

  await shot(cdp, 'analytics');

  // --- Данные ---
  await evaluate(cdp, "location.hash = '#/dataset'");
  await waitFor(cdp, "document.querySelectorAll('.meta-item-card').length >= 8", 'сведения о наборе');
  const counts = await evaluate(cdp, "document.querySelectorAll('.count-card').length");
  check(counts >= 5, `счётчики набора (${counts})`);
  await shot(cdp, 'dataset');

  // --- Мобильная вёрстка ---
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await evaluate(cdp, "location.hash = '#/'");
  await waitFor(cdp, "document.querySelectorAll('.event-card').length > 0", 'мобильный каталог');
  await sleep(500);
  await shot(cdp, 'catalog-mobile');
  const overflow = await evaluate(cdp, 'document.documentElement.scrollWidth - document.documentElement.clientWidth');
  check(overflow <= 1, `нет горизонтальной прокрутки на мобильном (${overflow}px)`);

  cdp.close();

  console.log('\nПроблемы:', problems.length === 0 ? 'нет' : '');
  for (const problem of problems) console.log(' -', problem);
  process.exit(problems.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('E2E упал:', error.message);
  process.exit(2);
});
