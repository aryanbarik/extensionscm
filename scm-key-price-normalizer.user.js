// ==UserScript==
// @name         Steam Community Market Key Price Normalizer
// @namespace    https://steamcommunity.com/market
// @version      1.1.0
// @description  Displays Steam Community Market prices normalized by the live TF2 Mann Co. Supply Crate Key price in your wallet currency.
// @author       Antigravity
// @match        https://steamcommunity.com/market*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  if (window.__scmKeyNormalizerLoaded) return;
  window.__scmKeyNormalizerLoaded = true;

  const CACHE_PREFIX = 'scm_key_price_cache_v1_';
  const MODE_KEY = 'scm_key_price_mode_v1'; // 'lowest' | 'median'
  const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
  const BADGE_CLASS = 'scm-key-norm-badge';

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
    // Strip everything except digits, dot, comma
    let cleaned = String(str).replace(/[^\d.,]/g, '').trim();
    if (!cleaned) return null;

    if (decimalSymbol === ',') {
      // e.g. 1.234,56 -> 1234.56
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Handle comma decimal if no dot is present and last comma has 2 digits (e.g. 2,15€)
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
  // Live Mann Co. Supply Crate Key Price Fetcher (Cached)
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
      // Matches standalone or inline prices, e.g. "20,00€", "2,10€ or less", "(20,00€)"
      return new RegExp(`(?<![\\d.,])(${numPattern})[\\s\\u00a0]*${sym}(?![A-Za-z])`);
    }
    // Matches standalone or inline prices, e.g. "$20.00", "$2.10 or less", "($17.39)", "requests to buy at $2.10 or lower"
    return new RegExp(
      `(?:\\b[A-Z]{1,3})?${sym}[\\s\\u00a0]*(${numPattern})(?:[\\s\\u00a0]+[A-Z]{3}\\b)?`
    );
  }

  function formatKeys(keys) {
    const rounded = keys >= 100 ? keys.toFixed(1) : keys.toFixed(2);
    const unit = Number(rounded) === 1 ? 'key' : 'keys';
    return `${rounded} ${unit}`;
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
      if (parent.closest(`svg, .${BADGE_CLASS}, #scm-exporter-host, #scm-tf2-links-host`)) continue;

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

    for (const { node, parent, matchedText, priceVal } of matches) {
      const keys = priceVal / keyPrice;
      const badgeText = formatKeys(keys);
      const tooltip = `${matchedText} ÷ ${keyRaw}/key (TF2 Mann Co. Supply Crate Key ${modeLabel} price)`;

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
    currentCurrencyCfg = detectCurrencyConfig();
    currentPriceRegex = buildPriceRegex(currentCurrencyCfg);

    try {
      currentKeyData = await fetchKeyPrice(currentCurrencyCfg, forceRefresh);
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
    GM_registerMenuCommand('Refresh TF2 Key Price Now', () => {
      init(true);
    });
    GM_registerMenuCommand('Toggle Key Price Basis (Lowest / Median)', () => {
      const next = getPriceMode() === 'lowest' ? 'median' : 'lowest';
      setPriceMode(next);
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
