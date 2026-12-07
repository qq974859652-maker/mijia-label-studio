'use strict';

const languagePreference = 'label-studio-ui-language';
let activeLanguage = 'zh-CN';
try {
  if (localStorage.getItem(languagePreference) === 'en') activeLanguage = 'en';
} catch { /* The selector still works when browser storage is unavailable. */ }

function uiLanguage() { return activeLanguage; }

function t(source) {
  return activeLanguage === 'en' && Object.hasOwn(window.EN_UI, source) ? window.EN_UI[source] : source;
}

function tr(chinese, english, ...values) {
  const message = activeLanguage === 'en' ? english : chinese;
  return values.length ? message.replace(/\{(\d+)\}/g, (token, i) => i < values.length ? String(values[i]) : token) : message;
}

// Capture only markup from index.html, before the editor inserts project or label data.
const languageBindings = [];
for (const option of document.querySelectorAll('select option:not([value])')) {
  option.value = option.textContent;
}
const uiText = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
while (uiText.nextNode()) {
  const node = uiText.currentNode, source = node.nodeValue.trim();
  if (!source || !/[\u3400-\u9fff]/u.test(source) || node.parentElement.closest('[data-ui-language], script, style, textarea')) continue;
  const original = node.nodeValue;
  languageBindings.push(() => { node.nodeValue = original.replace(source, () => t(source)); });
}
for (const el of document.querySelectorAll('[aria-label], [title], [placeholder], [alt], optgroup[label]')) {
  for (const attr of ['aria-label','title','placeholder','alt','label']) {
    const source = el.getAttribute(attr);
    if (source && /[\u3400-\u9fff]/u.test(source)) languageBindings.push(() => el.setAttribute(attr, t(source)));
  }
}
const languageSelectors = document.querySelectorAll('[data-ui-language]');
function renderInterfaceLanguage() {
  document.documentElement.lang = activeLanguage;
  languageBindings.forEach(render => render());
  languageSelectors.forEach(select => { select.value = activeLanguage; });
}
languageSelectors.forEach(select => select.addEventListener('change', () => {
  activeLanguage = select.value === 'en' ? 'en' : 'zh-CN';
  try { localStorage.setItem(languagePreference, activeLanguage); } catch { /* Session only. */ }
  renderInterfaceLanguage();
  window.dispatchEvent(new Event('ui-language-change'));
}));
renderInterfaceLanguage();
