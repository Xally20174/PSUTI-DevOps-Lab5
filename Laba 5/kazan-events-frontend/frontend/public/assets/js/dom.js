/**
 * Минимальные помощники для создания DOM без фреймворка.
 * h() создаёт HTML-элементы, s() — элементы SVG (у них своё пространство имён).
 */

function appendChildren(element, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (Array.isArray(child)) {
      appendChildren(element, child);
    } else if (child instanceof Node) {
      element.appendChild(child);
    } else {
      element.appendChild(document.createTextNode(String(child)));
    }
  }
}

function applyProps(element, props, isSvg) {
  if (!props) return;
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class' || key === 'className') {
      element.setAttribute('class', String(value));
    } else if (key === 'dataset') {
      for (const [name, data] of Object.entries(value)) {
        element.dataset[name] = String(data);
      }
    } else if (key === 'style' && typeof value === 'object') {
      for (const [name, styleValue] of Object.entries(value)) {
        if (name.startsWith('--')) element.style.setProperty(name, styleValue);
        else element.style[name] = styleValue;
      }
    } else if (key === 'on' && typeof value === 'object') {
      for (const [event, handler] of Object.entries(value)) {
        element.addEventListener(event, handler);
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'html') {
      element.innerHTML = value;
    } else if (key === 'text') {
      element.textContent = value;
    } else if (value === true) {
      element.setAttribute(key, '');
    } else if (!isSvg && key === 'value' && 'value' in element) {
      element.value = value;
    } else {
      element.setAttribute(key, String(value));
    }
  }
}

export function h(tag, props, ...children) {
  const element = document.createElement(tag);
  applyProps(element, props, false);
  appendChildren(element, children);
  return element;
}

export function s(tag, props, ...children) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  applyProps(element, props, true);
  appendChildren(element, children);
  return element;
}

export function fragment(...children) {
  const element = document.createDocumentFragment();
  appendChildren(element, children);
  return element;
}

export function clear(element) {
  while (element.firstChild) element.removeChild(element.firstChild);
  return element;
}

export function mount(element, ...children) {
  clear(element);
  appendChildren(element, children);
  return element;
}

/** Иконка из спрайта в index.html. */
export function icon(name, className = 'icon') {
  const svg = s('svg', { class: className, 'aria-hidden': 'true' });
  const use = s('use', { href: `#i-${name}` });
  svg.appendChild(use);
  return svg;
}

/** Безопасное экранирование, если строку нужно вставить в HTML-шаблон. */
export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function debounce(fn, wait = 300) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}
