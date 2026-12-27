/* Optional web statistics. No third-party requests before affirmative consent. */
(function () {
  'use strict';
  const ID = 'G-04KP794239';
  const KEY = 'klaudi.analytics-consent.v1';
  const TTL = 90 * 24 * 60 * 60 * 1000;
  const live = ['klaudi.app', 'www.klaudi.app'].includes(location.hostname) && location.protocol === 'https:';
  const paths = new Map([['/', '/'], ['/index.html', '/'], ['/faq', '/faq.html'], ['/faq.html', '/faq.html'], ['/presse', '/presse.html'], ['/presse.html', '/presse.html'], ['/vergleich', '/vergleich.html'], ['/vergleich.html', '/vergleich.html']]);
  const path = paths.get(location.pathname.replace(/\/$/, '') || '/');
  const privacy = /^\/datenschutz(?:\.html)?\/?$/.test(location.pathname);
  if (!path && !privacy) return;
  if (document.getElementById('klaudi-analytics-panel')) return;
  let started = false, current = readChoice(), priorFocus = null, expiryTimer = null;
  window['ga-disable-' + ID] = true;

  function readChoice() {
    try {
      const x = JSON.parse(localStorage.getItem(KEY));
      if (x && ['allow', 'deny'].includes(x.choice) && Number.isFinite(x.time) && x.time <= Date.now() && Date.now() - x.time < TTL) return x;
    } catch (_) { /* No storage, no continuing permission. */ }
    return null;
  }
  function saveChoice(choice) {
    current = { choice, time: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch (_) { /* Valid only for this page. */ }
  }
  function cleanCampaign(value) {
    // Only public URL-safe campaign labels, never arbitrary IDs, form data or full URLs.
    if (!value || !/^[A-Za-z0-9][A-Za-z0-9._~ -]{0,119}$/.test(value)) return '';
    if (/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i.test(value) || /\d{7,}/.test(value.replace(/[^\d]/g, ''))) return '';
    return value;
  }
  function safePage() {
    const url = new URL(path, 'https://klaudi.app');
    const incoming = new URLSearchParams(location.search);
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
      const value = cleanCampaign(incoming.get(key));
      if (value) url.searchParams.set(key, value);
    }
    return url.href;
  }
  function safeReferrer() {
    try {
      const url = new URL(document.referrer);
      if (!['https:', 'http:'].includes(url.protocol)) return '';
      if (['www.klaudi.app', 'klaudi.app'].includes(url.hostname)) {
        const normalized = paths.get(url.pathname.replace(/\/$/, '') || '/');
        return normalized ? 'https://klaudi.app' + normalized : 'https://klaudi.app/';
      }
      if (url.hostname.endsWith('.klaudi.app')) return '';
      return url.origin + '/';
    } catch (_) { return ''; }
  }
  function clearAnalyticsCookies() {
    try {
      for (const field of document.cookie.split(';')) {
        const name = field.split('=')[0].trim();
        if (/^_ga(?:_|$)/.test(name)) {
          document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=Lax';
          for (const domain of ['klaudi.app', '.klaudi.app', location.hostname]) document.cookie = name + '=; Max-Age=0; Path=/; Domain=' + domain + '; Secure; SameSite=Lax';
        }
      }
    } catch (_) { /* No cookie API available. */ }
  }
  function hasConsent() {
    return current && current.choice === 'allow' && Date.now() - current.time < TTL;
  }
  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    if (!started || !hasConsent()) return;
    expiryTimer = setTimeout(function () {
      if (!hasConsent()) stopAndReload(); else scheduleExpiry();
    }, Math.min(TTL, current.time + TTL - Date.now(), 2147483647));
  }
  function stopAndReload() {
    window['ga-disable-' + ID] = true;
    clearAnalyticsCookies();
    location.reload();
  }
  function start() {
    if (started || !hasConsent() || !path || !live) return;
    // Refuse to install twice if any other implementation is present.
    if (typeof window.gtag === 'function' || document.querySelector('script[src*="googletagmanager.com/"]')) return;
    started = true;
    window['ga-disable-' + ID] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    const gtag = window.gtag;
    const defaults = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };
    gtag('consent', 'default', defaults);
    gtag('consent', 'update', { ...defaults, analytics_storage: 'granted' });
    gtag('js', new Date());
    const common = { page_location: safePage(), page_referrer: safeReferrer(), page_title: document.title };
    gtag('set', { ...common, allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: 'none', cookie_expires: 7776000, cookie_update: false, cookie_flags: 'SameSite=Lax;Secure' });
    gtag('config', ID, { send_page_view: false });
    gtag('event', 'page_view', { ...common, send_to: ID });
    const tag = document.createElement('script');
    tag.async = true;
    tag.referrerPolicy = 'no-referrer';
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    document.head.appendChild(tag);
    scheduleExpiry();
  }
  function record(name) {
    if (!started || !hasConsent() || window['ga-disable-' + ID] || typeof window.gtag !== 'function') return;
    // Names only. Never include a link target, attribution UUID, account ID, or form input.
    window.gtag('event', name, { send_to: ID, page_location: safePage(), page_referrer: safeReferrer() });
  }
  function el(tag, attrs, value) {
    const node = document.createElement(tag);
    for (const [k,v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (value) node.textContent = value;
    return node;
  }
  const panel = el('aside', { id: 'klaudi-analytics-panel', 'aria-labelledby': 'klaudi-analytics-title', hidden: '' });
  const title = el('h2', { id: 'klaudi-analytics-title', tabindex: '-1' }, 'Dürfen wir ein bisschen mitzählen?');
  const detail = el('p', {}, 'Mit einem Ja sehen wir, welche Seiten gut ankommen und wie Menschen zu Klaudi finden. Sie helfen uns damit, Klaudi bekannter zu machen und noch mehr Menschen zu erreichen, die sich jemanden zum Reden wünschen.');
  const privacyDetail = el('p', {}, 'Für unsere Statistik zählen wir Besuche, ohne Ihren Namen zu erfassen. Ohne Ihr Ja bleibt die Analyse aus und es werden keine Statistikdaten an Google Analytics gesendet. Was Sie Klaudi am Telefon erzählen, hat mit dieser Statistik nichts zu tun.');
  const links = el('nav', { class: 'klaudi-analytics-links', 'aria-label': 'Weitere Informationen zur Website-Statistik' });
  links.append(
    el('a', { href: '/datenschutz.html#statistik-einstellungen' }, 'Einstellungen'),
    el('a', { href: '/datenschutz.html#website-statistik' }, 'Datenschutz'),
    el('a', { href: '/impressum.html' }, 'Impressum')
  );
  const buttons = el('div', { class: 'klaudi-analytics-buttons' });
  const deny = el('button', { type: 'button', class: 'klaudi-analytics-choice' }, 'Nur das Nötige');
  const allow = el('button', { type: 'button', class: 'klaudi-analytics-choice klaudi-analytics-choice-allow' }, 'Ja, gerne');
  const status = el('p', { class: 'klaudi-analytics-status', 'aria-live': 'polite' });
  const settings = el('button', { type: 'button', class: 'klaudi-analytics-settings', 'aria-controls': panel.id, 'aria-expanded': 'false' }, 'Statistik-Einstellungen');
  buttons.append(allow, deny);
  const copy = el('div', { class: 'klaudi-analytics-copy' });
  copy.append(detail, privacyDetail);
  panel.append(title, copy, buttons, links, status);
  const footer = document.querySelector('footer');
  const privacyAnchor = document.querySelector('[data-klaudi-analytics-settings]');
  const footerPrivacyLink = footer && footer.querySelector('nav[aria-label="Rechtliches"] a[href="datenschutz.html"]');
  if (privacy && privacyAnchor) privacyAnchor.append(settings);
  else if (footerPrivacyLink) {
    settings.setAttribute('class', 'klaudi-analytics-settings klaudi-analytics-settings--legal');
    footerPrivacyLink.insertAdjacentElement('afterend', settings);
  } else if (footer) footer.append(settings);
  else if (privacyAnchor) privacyAnchor.append(settings);

  // The floating setup action must not cover any legal/footer controls.
  const stickySetup = document.getElementById('sticky-setup-cta');
  if (footer && stickySetup) {
    const updateFooterVisibility = () => {
      const rect = footer.getBoundingClientRect();
      footer.setAttribute('data-klaudi-footer-in-view', String(rect.top < window.innerHeight && rect.bottom > 0));
    };
    updateFooterVisibility();
    if (typeof IntersectionObserver === 'function') {
      const footerObserver = new IntersectionObserver(([entry]) => {
        footer.setAttribute('data-klaudi-footer-in-view', String(entry.isIntersecting));
      }, { threshold: 0 });
      footerObserver.observe(footer);
    } else {
      window.addEventListener('scroll', updateFooterVisibility, { passive: true });
      window.addEventListener('resize', updateFooterVisibility);
    }
  }

  // The consent notice is a non-modal overlay on every viewport.
  document.body.append(panel);
  function openPanel(focus) {
    if (focus) priorFocus = document.activeElement;
    panel.hidden = false;
    settings.setAttribute('aria-expanded', 'true');
    status.textContent = current ? (current.choice === 'allow' ? 'Aktuelle Auswahl: zugestimmt.' : 'Aktuelle Auswahl: abgelehnt.') : '';
    if (focus) title.focus();
  }
  function hidePanel() {
    panel.hidden = true;
    settings.setAttribute('aria-expanded', 'false');
    if (priorFocus && typeof priorFocus.focus === 'function') priorFocus.focus();
    priorFocus = null;
  }
  function choose(choice) {
    const wasStarted = started;
    saveChoice(choice);
    hidePanel();
    if (choice === 'allow') { start(); scheduleExpiry(); }
    else {
      window['ga-disable-' + ID] = true;
      if (wasStarted) stopAndReload();
      else clearAnalyticsCookies();
    }
  }
  deny.addEventListener('click', () => choose('deny'));
  allow.addEventListener('click', () => choose('allow'));
  settings.addEventListener('click', () => openPanel(true));
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY && e.key !== null) return;
    current = readChoice();
    if (!hasConsent()) {
      if (started) stopAndReload();
      if (!current && path) openPanel(false);
    } else { start(); scheduleExpiry(); }
  });
  document.addEventListener('click', function (e) {
    if (!path || !e.target || typeof e.target.closest !== 'function') return;
    if (e.target.closest('#copy-klaudi-number, #copy-klaudi-number-mobile')) { record('phone_copy'); return; }
    const a = e.target.closest('a[href]');
    if (!a) return;
    const raw = a.getAttribute('href') || '';
    if (/^tel:\+?(?:49|0)8006607080$/i.test(raw)) { record('phone_click'); return; }
    try {
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (/^\/einrichten(?:\.html)?\/?$/.test(url.pathname)) record('setup_click');
      else if (/^\/kontakt(?:\.html)?\/?$/.test(url.pathname) || (path === '/' && url.hash === '#contact')) record('contact_click');
    } catch (_) { /* Ignore malformed links. */ }
  }, true);
  if (hasConsent()) start();
  else if (!current && path) openPanel(false);
})();
