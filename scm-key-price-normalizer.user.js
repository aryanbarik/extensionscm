// ==UserScript==
// @name         Steam Community Market Key Price Normalizer
// @namespace    https://steamcommunity.com/market
// @version      1.2.0
// @description  Displays Steam Community Market prices normalized by the live TF2 Mann Co. Supply Crate Key price, with a toggle between decimal keys and keys + ref.
// @author       Antigravity
// @match        https://steamcommunity.com/market*
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      pricedb.io
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  if (window.__scmKeyNormalizerLoaded) return;
  window.__scmKeyNormalizerLoaded = true;

  const CACHE_PREFIX = 'scm_key_price_cache_v1_';
  const REF_CACHE_KEY = 'scm_ref_per_key_cache_v1';
  const REF_OVERRIDE_KEY = 'scm_ref_per_key_override_v1';
  const MODE_KEY = 'scm_key_price_mode_v1'; // 'lowest' | 'median'
  const DISPLAY_FORMAT_KEY = 'scm_key_display_format_v1'; // 'decimal' | 'keys_ref'
  const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
  const REF_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
  const DEFAULT_REF_PER_KEY = 75;
  const BADGE_CLASS = 'scm-key-norm-badge';

  const SCRAP_DECIMALS = ['', '.11', '.22', '.33', '.44', '.55', '.66', '.77', '.88'];

  // =========================================================================
  // Preferences
  // =========================================================================

  function getPriceMode() {
    try {
      return localStorage.getItem(MODE_KEY) === 'median' ? 'median' : 'lowest';
    } catch (_) {
      return 'lowest';
    }
  }

  function setPriceMode(mode) {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch (_) {}
  }

  function getDisplayFormat() {
    try {
      return localStorage.getItem(DISPLAY_FORMAT_KEY) === 'keys_ref' ? 'keys_ref' : 'decimal';
    } catch (_) {
      return 'decimal';
    }
  }

  function setDisplayFormat(fmt) {
    try {
      localStorage.setItem(DISPLAY_FORMAT_KEY, fmt);
    } catch (_) {}
  }

  function getRefOverride() {
    try {
      const raw = localStorage.getItem(REF_OVERRIDE_KEY);
      const val = raw ? parseFloat(raw) : NaN;
      return Number.isFinite(val) && val > 0 ? val : null;
    } catch (_) {
      return null;
    }
  }

  // =========================================================================
  // Currency Detection (from Steam's 2026 SSR Hydration Data)
  // =========================================================================

  function detectCurrencyConfig() {
    const fallback = {
      eCurrency: 1,
      strSymbol: '$',
      bSuffixSymbol: false,
      strDecimalSymbol: '.',
      strThousandsSymbol: ',',
    };

    try {
      const scripts = document.querySelectorAll('script');
      for (const s of scripts) {
        const txt = s.textContent || '';
        if (!txt.includes('strSymbol') || !txt.includes('eCurrency')) continue;
        const m = txt.match(
          /"strSymbol"\s*:\s*"([^"]+)"[^}]*?"bSuffixSymbol"\s*:\s*(true|false)[^}]*?"eCurrency"\s*:\s*(\d+)/
        );
        if (m) {
          const decMatch = txt.match(/"strDecimalSymbol"\s*:\s*"([^"]+)"/);
          const thouMatch = txt.match(/"strThousandsSymbol"\s*:\s*"([^"]*)"/);
          return {
            strSymbol: m[1].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) =>
              String.fromCharCode(parseInt(h, 16))
            ),
            bSuffixSymbol: m[2] === 'true',
            eCurrency: parseInt(m[3], 10) || 1,
            strDecimalSymbol: decMatch ? decMatch[1] : '.',
            strThousandsSymbol: thouMatch ? thouMatch[1] : ',',
          };
        }
      }
    } catch (_) {
      // ignore and fall back
    }

    if (window.g_rgWalletInfo && window.g_rgWalletInfo.wallet_currency) {
      fallback.eCurrency = Number(window.g_rgWalletInfo.wallet_currency) || 1;
    }

    return fallback;
  }

  function parsePriceString(str, decimalSymbol = '.') {
    if (!str) return null;
    let cleaned = String(str).replace(/[^\d.,]/g, '').trim();
    if (!cleaned) return null;

    if (decimalSymbol === ',') {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      if (!cleaned.includes('.') && /,\d{2}$/.test(cleaned)) {
        cleaned = cleaned.replace(',', '.');
      } else {
        cleaned = cleaned.replace(/,/g, '');
      }
    }

    const val = parseFloat(cleaned);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  // =========================================================================
  // Live Mann Co. Supply Crate Key Price (SCM) & Ref-per-Key Rate (pricedb.io)
  // =========================================================================

  async function fetchKeyPrice(currencyCfg, forceRefresh = false) {
    const cacheKey = `${CACHE_PREFIX}${currencyCfg.eCurrency}`;

    if (!forceRefresh) {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const cached = JSON.parse(raw);
          if (cached && Date.now() - cached.ts < CACHE_TTL_MS && cached.lowest > 0) {
            return cached;
          }
        }
      } catch (_) {}
    }

    const url =
      `https://steamcommunity.com/market/priceoverview/?appid=440` +
      `&currency=${encodeURIComponent(currencyCfg.eCurrency)}` +
      `&market_hash_name=${encodeURIComponent('Mann Co. Supply Crate Key')}`;

    const resp = await fetch(url, { credentials: 'include' });
    if (!resp.ok) {
      throw new Error(`Failed to fetch key price (HTTP ${resp.status})`);
    }
    const data = await resp.json();
    if (!data || !data.success) {
      throw new Error('Steam priceoverview returned unsuccessful response');
    }

    const lowest = parsePriceString(data.lowest_price, currencyCfg.strDecimalSymbol);
    const median = parsePriceString(data.median_price, currencyCfg.strDecimalSymbol);
    if (!lowest && !median) {
      throw new Error('Could not parse Mann Co. Supply Crate Key price');
    }

    const entry = {
      ts: Date.now(),
      lowest: lowest || median,
      median: median || lowest,
      lowestRaw: data.lowest_price || data.median_price || '',
      medianRaw: data.median_price || data.lowest_price || '',
    };

    try {
      localStorage.setItem(cacheKey, JSON.stringify(entry));
    } catch (_) {}

    return entry;
  }

  function gmGetJson(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          timeout: 8000,
          onload: (res) => {
            if (res.status >= 200 && res.status < 300) {
              try {
                resolve(JSON.parse(res.responseText));
              } catch (err) {
                reject(err);
              }
            } else {
              reject(new Error(`HTTP ${res.status}`));
            }
          },
          onerror: () => reject(new Error('Network error')),
          ontimeout: () => reject(new Error('Request timed out')),
        });
      } else {
        fetch(url)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
          .then(resolve, reject);
      }
    });
  }

  async function fetchRefPerKey(forceRefresh = false) {
    const override = getRefOverride();
    if (override) return override;

    if (!forceRefresh) {
      try {
        const raw = localStorage.getItem(REF_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw);
          if (cached && Date.now() - cached.ts < REF_CACHE_TTL_MS && cached.refPerKey > 0) {
            return cached.refPerKey;
          }
        }
      } catch (_) {}
    }

    try {
      const data = await gmGetJson('https://pricedb.io/api/item/5021;6');
      const buyMetal = data && data.buy ? Number(data.buy.metal) : 0;
      const sellMetal = data && data.sell ? Number(data.sell.metal) : 0;
      let rate = 0;
      if (buyMetal > 0 && sellMetal > 0) {
        rate = Number(((buyMetal + sellMetal) / 2).toFixed(2));
      } else {
        rate = sellMetal || buyMetal;
      }

      if (rate > 0) {
        try {
          localStorage.setItem(REF_CACHE_KEY, JSON.stringify({ ts: Date.now(), refPerKey: rate }));
        } catch (_) {}
        return rate;
      }
    } catch (err) {
      console.warn('[SCM Key Normalizer] Failed to fetch live ref/key rate, using fallback:', err);
    }

    return DEFAULT_REF_PER_KEY;
  }

  // =========================================================================
  // Formatting: Decimal Keys vs Keys + Ref (TF2 scrap increments)
  // =========================================================================

  function formatKeysDecimal(keys) {
    const rounded = keys >= 100 ? keys.toFixed(1) : keys.toFixed(2);
    const unit = Number(rounded) === 1 ? 'key' : 'keys';
    return `${rounded} ${unit}`;
  }

  function formatKeysAndRef(keys, refPerKey) {
    const rate = refPerKey > 0 ? refPerKey : DEFAULT_REF_PER_KEY;
    const totalScrapPerKey = Math.round(rate * 9);
    const totalScrap = Math.round(keys * rate * 9);

    if (totalScrap <= 0) {
      return '0 ref';
    }

    const wholeKeys = Math.floor(totalScrap / totalScrapPerKey);
    const remScrap = totalScrap - wholeKeys * totalScrapPerKey;
    const wholeRef = Math.floor(remScrap / 9);
    const fracScrap = remScrap % 9;
    const refStr = `${wholeRef}${SCRAP_DECIMALS[fracScrap]} ref`;

    const keyLabel = wholeKeys === 1 ? '1 key' : `${wholeKeys} keys`;

    if (wholeKeys === 0) {
      return refStr;
    }
    if (remScrap === 0) {
      return keyLabel;
    }
    return `${keyLabel} ${refStr}`;
  }

  function formatNormalizedPrice(keys, format, refPerKey) {
    return format === 'keys_ref'
      ? formatKeysAndRef(keys, refPerKey)
      : formatKeysDecimal(keys);
  }

  // =========================================================================
  // DOM Price Matching & Annotation
  // =========================================================================

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildPriceRegex(currencyCfg) {
    const sym = escapeRegex(currencyCfg.strSymbol.trim());
    const numPattern = `\\d{1,3}(?:[.,\\s\\u00a0]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?`;

    if (currencyCfg.bSuffixSymbol) {
      return new RegExp(`(?<![\\d.,])(${numPattern})[\\s\\u00a0]*${sym}(?![A-Za-z])`);
    }
    return new RegExp(
      `(?:\\b[A-Z]{1,3})?${sym}[\\s\\u00a0]*(${numPattern})(?:[\\s\\u00a0]+[A-Z]{3}\\b)?`
    );
  }

  function injectStyles() {
    if (document.getElementById('scm-key-norm-styles')) return;
    const style = document.createElement('style');
    style.id = 'scm-key-norm-styles';
    style.textContent = `
      .${BADGE_CLASS} {
        display: inline-block;
        margin-left: 5px;
        padding: 1px 5px;
        border-radius: 3px;
        background: rgba(102, 192, 244, 0.14);
        border: 1px solid rgba(102, 192, 244, 0.35);
        color: #66c0f4;
        font-size: 0.82em;
        font-weight: 600;
        line-height: 1.3;
        white-space: nowrap;
        vertical-align: baseline;
      }
    `;
    document.head.appendChild(style);
  }

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'SVG',
    'CODE',
    'PRE',
  ]);

  let currentKeyData = null;
  let currentRefPerKey = DEFAULT_REF_PER_KEY;
  let currentCurrencyCfg = null;
  let currentPriceRegex = null;

  function activeKeyUnitPrice() {
    if (!currentKeyData) return null;
    const mode = getPriceMode();
    return mode === 'median' ? currentKeyData.median : currentKeyData.lowest;
  }

  function activeKeyRawLabel() {
    if (!currentKeyData) return '';
    const mode = getPriceMode();
    return mode === 'median' ? currentKeyData.medianRaw : currentKeyData.lowestRaw;
  }

  function annotatePrices(root = document.body) {
    const keyPrice = activeKeyUnitPrice();
    if (!keyPrice || !currentPriceRegex || !root) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const matches = [];
    let node;

    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent) continue;
      if (SKIP_TAGS.has(parent.tagName)) continue;
      if (parent.classList.contains(BADGE_CLASS)) continue;
      if (
        parent.closest(
          `svg, .${BADGE_CLASS}, #scm-exporter-host, #scm-tf2-links-host, #scm-key-toggle-host`
        )
      ) {
        continue;
      }

      const text = node.nodeValue ? node.nodeValue.trim() : '';
      if (!text || text.length > 140) continue;

      const m = text.match(currentPriceRegex);
      if (!m) continue;

      const priceVal = parsePriceString(m[1], currentCurrencyCfg.strDecimalSymbol);
      if (!priceVal) continue;

      matches.push({ node, parent, matchedText: m[0].trim(), priceVal });
    }

    const keyRaw = activeKeyRawLabel();
    const modeLabel = getPriceMode();
    const displayFormat = getDisplayFormat();

    for (const { node, parent, matchedText, priceVal } of matches) {
      const keys = priceVal / keyPrice;
      const badgeText = formatNormalizedPrice(keys, displayFormat, currentRefPerKey);
      const tooltip =
        displayFormat === 'keys_ref'
          ? `${matchedText} ÷ ${keyRaw}/key @ ${currentRefPerKey} ref/key (${modeLabel} key price)`
          : `${matchedText} ÷ ${keyRaw}/key (TF2 Mann Co. Supply Crate Key ${modeLabel} price)`;

      const nextEl = node.nextSibling;
      if (
        nextEl &&
        nextEl.nodeType === Node.ELEMENT_NODE &&
        nextEl.classList.contains(BADGE_CLASS)
      ) {
        if (nextEl.textContent !== badgeText || nextEl.title !== tooltip) {
          nextEl.textContent = badgeText;
          nextEl.title = tooltip;
        }
        continue;
      }

      const badge = document.createElement('span');
      badge.className = BADGE_CLASS;
      badge.textContent = badgeText;
      badge.title = tooltip;
      parent.insertBefore(badge, node.nextSibling);
    }
  }

  // =========================================================================
  // Floating Format Toggle Pill (Mounted on <html>, survives React hydration)
  // =========================================================================

  let toggleBtnEl = null;

  function updateTogglePill() {
    if (!toggleBtnEl) return;
    const fmt = getDisplayFormat();
    const keyRaw = activeKeyRawLabel() || '…';
    toggleBtnEl.textContent = fmt === 'keys_ref' ? '🔑 Keys + Ref' : '🔑 Decimal Keys';
    toggleBtnEl.title = `Key: ${keyRaw} · ${currentRefPerKey} ref/key — Click to switch between Decimal Keys and Keys + Ref`;
  }

  function createTogglePill() {
    if (document.getElementById('scm-key-toggle-host')) return;

    const host = document.createElement('div');
    host.id = 'scm-key-toggle-host';
    host.style.position = 'fixed';
    host.style.bottom = '64px';
    host.style.right = '20px';
    host.style.zIndex = '999997';

    function ensureMounted() {
      const target = document.documentElement || document.body;
      if (target && !host.isConnected) {
        target.appendChild(host);
      }
    }
    ensureMounted();
    setInterval(ensureMounted, 1500);

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        button {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 12px;
          font-weight: 600;
          color: #66c0f4;
          background: rgba(23, 26, 33, 0.92);
          border: 1px solid #3c5a72;
          border-radius: 18px;
          padding: 6px 12px;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
          transition: border-color 0.12s ease, color 0.12s ease, transform 0.1s ease;
        }
        button:hover {
          border-color: #66c0f4;
          color: #ffffff;
          transform: translateY(-1px);
        }
      </style>
      <button id="toggleBtn" type="button"></button>
    `;

    toggleBtnEl = shadow.getElementById('toggleBtn');
    toggleBtnEl.addEventListener('click', () => {
      const next = getDisplayFormat() === 'keys_ref' ? 'decimal' : 'keys_ref';
      setDisplayFormat(next);
      updateTogglePill();
      annotatePrices(document.body);
    });
    updateTogglePill();
  }

  // =========================================================================
  // Initialization & MutationObserver
  // =========================================================================

  let debounceTimer = null;
  function scheduleAnnotate() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      annotatePrices(document.body);
    }, 120);
  }

  async function init(forceRefresh = false) {
    injectStyles();
    createTogglePill();
    currentCurrencyCfg = detectCurrencyConfig();
    currentPriceRegex = buildPriceRegex(currentCurrencyCfg);

    try {
      const [keyData, refRate] = await Promise.all([
        fetchKeyPrice(currentCurrencyCfg, forceRefresh),
        fetchRefPerKey(forceRefresh),
      ]);
      currentKeyData = keyData;
      currentRefPerKey = refRate;
      updateTogglePill();
      annotatePrices(document.body);
    } catch (err) {
      console.warn('[SCM Key Normalizer]', err.message || err);
    }
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target && m.target.nodeType === Node.ELEMENT_NODE) {
        if (m.target.classList && m.target.classList.contains(BADGE_CLASS)) continue;
      }
      scheduleAnnotate();
      break;
    }
  });

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('Toggle Format (Decimal Keys / Keys + Ref)', () => {
      const next = getDisplayFormat() === 'keys_ref' ? 'decimal' : 'keys_ref';
      setDisplayFormat(next);
      updateTogglePill();
      annotatePrices(document.body);
    });
    GM_registerMenuCommand('Set Custom Ref-per-Key Rate', () => {
      const current = getRefOverride() || currentRefPerKey;
      const input = prompt(
        'Enter Refined Metal per Key (leave blank to auto-fetch live rate from pricedb.io):',
        String(current)
      );
      if (input === null) return;
      if (input.trim() === '') {
        localStorage.removeItem(REF_OVERRIDE_KEY);
        init(true);
        return;
      }
      const parsed = parseFloat(input);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        alert('Invalid number.');
        return;
      }
      localStorage.setItem(REF_OVERRIDE_KEY, String(parsed));
      currentRefPerKey = parsed;
      updateTogglePill();
      annotatePrices(document.body);
    });
    GM_registerMenuCommand('Refresh Key & Ref Prices Now', () => {
      init(true);
    });
    GM_registerMenuCommand('Toggle Key Price Basis (Lowest / Median)', () => {
      const next = getPriceMode() === 'lowest' ? 'median' : 'lowest';
      setPriceMode(next);
      updateTogglePill();
      annotatePrices(document.body);
      alert(`SCM Key Normalizer now uses ${next.toUpperCase()} key price (${activeKeyRawLabel()}).`);
    });
  }

  init(false).then(() => {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
})();
