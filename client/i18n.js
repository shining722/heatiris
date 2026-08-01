/**
 * HeatIris client i18n — tiny loader.
 * Locale: localStorage.heatiris_locale only when user chose a language; default/fallback: en.
 * Does not follow navigator.language.
 */
(function (global) {
  var STORAGE_KEY = 'heatiris_locale';
  var SUPPORTED = { en: true, 'zh-CN': true };
  var catalog = {};
  var locale = 'en';
  var baseUrl = '';

  function scriptBase() {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].src;
      if (src && /i18n\.js(\?|#|$)/.test(src)) {
        return src.replace(/i18n\.js(\?|#|$).*/, '');
      }
    }
    try {
      return new URL('.', location.href).href;
    } catch (e) {
      return './';
    }
  }

  function normalize(lang) {
    if (!lang) return 'en';
    var l = String(lang).trim().replace(/_/g, '-');
    var lower = l.toLowerCase();
    if (lower === 'zh' || lower.indexOf('zh-') === 0) return 'zh-CN';
    if (lower === 'en' || lower.indexOf('en-') === 0) return 'en';
    if (SUPPORTED[l]) return l;
    return 'en';
  }

  function detect() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        var normalized = normalize(stored);
        if (SUPPORTED[normalized]) return normalized;
      }
    } catch (e) { /* ignore */ }
    return 'en';
  }

  function lookup(key) {
    if (!key) return '';
    var parts = String(key).split('.');
    var cur = catalog;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null || typeof cur !== 'object') return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function t(key, vars) {
    var val = lookup(key);
    if (val == null) return key;
    var s = String(val);
    if (vars && typeof vars === 'object') {
      s = s.replace(/\{(\w+)\}/g, function (_, name) {
        return vars[name] != null ? String(vars[name]) : '';
      });
    }
    return s;
  }

  function apply(root) {
    var scope = root || document;
    var nodes = scope.querySelectorAll('[data-i18n], [data-i18n-title]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var key = el.getAttribute('data-i18n');
      var attr = el.getAttribute('data-i18n-attr');
      var titleKey = el.getAttribute('data-i18n-title');
      var html = el.getAttribute('data-i18n-html');
      if (key) {
        var val = t(key);
        if (attr) {
          el.setAttribute(attr, val);
        } else if (html === '1' || html === 'true') {
          el.innerHTML = val;
        } else {
          el.textContent = val;
        }
      }
      if (titleKey) {
        el.setAttribute('title', t(titleKey));
      }
    }
    if (document.documentElement) {
      document.documentElement.lang = locale;
    }
    syncLangButtons();
  }

  function syncLangButtons() {
    var buttons = document.querySelectorAll('[data-lang]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var active = normalize(btn.getAttribute('data-lang')) === locale;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function fetchCatalog(lang) {
    var url = baseUrl + 'i18n/' + lang + '.json';
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('i18n ' + lang + ' ' + r.status);
      return r.json();
    });
  }

  function loadLocale(lang) {
    var want = normalize(lang);
    return fetchCatalog(want)
      .then(function (data) {
        catalog = data || {};
        locale = want;
        return catalog;
      })
      .catch(function () {
        if (want === 'en') {
          catalog = {};
          locale = 'en';
          return catalog;
        }
        return fetchCatalog('en').then(function (data) {
          catalog = data || {};
          locale = 'en';
          return catalog;
        }).catch(function () {
          catalog = {};
          locale = 'en';
          return catalog;
        });
      });
  }

  function setLocale(lang) {
    var next = normalize(lang);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch (e) { /* ignore */ }
    locale = next;
    return loadLocale(next).then(function () {
      apply();
      try {
        document.dispatchEvent(new CustomEvent('heatiris:locale', { detail: { locale: locale } }));
      } catch (e) { /* ignore */ }
      return locale;
    });
  }

  function wireLangSwitcher(root) {
    var scope = root || document;
    scope.addEventListener('click', function (ev) {
      var tEl = ev.target;
      if (!tEl || !tEl.getAttribute) return;
      var lang = tEl.getAttribute('data-lang');
      if (!lang) return;
      ev.preventDefault();
      setLocale(lang);
    });
  }

  function init(opts) {
    baseUrl = (opts && opts.baseUrl) || scriptBase();
    locale = detect();
    wireLangSwitcher(document);
    return loadLocale(locale)
      .catch(function () {
        catalog = {};
        locale = 'en';
        return catalog;
      })
      .then(function () {
        apply();
        try {
          document.dispatchEvent(new CustomEvent('heatiris:locale', { detail: { locale: locale } }));
        } catch (e) { /* ignore */ }
        return locale;
      });
  }

  global.HeatIrisI18n = {
    t: t,
    setLocale: setLocale,
    apply: apply,
    init: init,
    getLocale: function () { return locale; },
    normalize: normalize,
  };
})(typeof window !== 'undefined' ? window : globalThis);
