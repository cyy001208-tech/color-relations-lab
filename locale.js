import {staticEnglish} from './locale-static.js';
import {dynamicEnglish} from './locale-dynamic.js';

const messages = {...staticEnglish, ...dynamicEnglish};
const storeKey = 'cyy-color-relations-language';

function preferredLanguage() {
  const requested = new URL(location.href).searchParams.get('lang');
  if (requested === 'zh' || requested === 'en') return requested;
  try {
    const stored = localStorage.getItem(storeKey);
    if (stored === 'zh' || stored === 'en') return stored;
  } catch { /* Private browsing can disable local storage. */ }
  return (navigator.languages?.[0] || navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export let language = preferredLanguage();
export function t(source) {
  return language === 'en' && Object.hasOwn(messages, source) ? messages[source] : source;
}

// Format a complete sentence so translated placeholders may move with its grammar.
export function msg(parts, ...values) {
  const key = parts.map((part, i) => part + (i < values.length ? '{' + i + '}' : '')).join('');
  return t(key).replace(/\{(\d+)\}/g, (_, index) => String(values[index]));
}

export function bindLanguageSwitch(onChange) {
  const switcher = document.querySelector('.language-switch');
  const links = [...switcher.querySelectorAll('[data-lang]')];
  const labels = [];
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest('script,style,.language-switch')) continue;
    const original = node.nodeValue;
    const key = original.trim();
    if (Object.hasOwn(staticEnglish, key)) {
      labels.push(() => {
        if (node.isConnected) node.nodeValue = original.replace(key, () => t(key));
      });
    }
  }
  for (const el of document.querySelectorAll('[aria-label],[title],[alt],[placeholder],meta[name="description"]')) {
    for (const attr of ['aria-label','title','alt','placeholder','content']) {
      const key = el.getAttribute(attr);
      if (key && Object.hasOwn(staticEnglish, key)) labels.push(() => el.setAttribute(attr,t(key)));
    }
  }
  function apply() {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    switcher.setAttribute('aria-label', language === 'en' ? 'Language' : '语言');
    for (const label of labels) label();
    for (const link of links) {
      const url = new URL(location.href);
      url.searchParams.set('lang',link.dataset.lang);
      link.href = url.href;
      if (link.dataset.lang === language) link.setAttribute('aria-current','true');
      else link.removeAttribute('aria-current');
    }
  }
  switcher.addEventListener('click', event => {
    const link = event.target.closest('a[data-lang]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    language = link.dataset.lang;
    history.replaceState(history.state,'',link.href);
    try { localStorage.setItem(storeKey,language); } catch { /* The URL still carries the selection. */ }
    apply();
    onChange();
  });
  window.addEventListener('popstate', () => {
    language = preferredLanguage();
    apply();
    onChange();
  });
  apply();
}
