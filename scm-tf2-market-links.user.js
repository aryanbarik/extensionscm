// ==UserScript==
// @name         Steam Community Market TF2 Quick Links
// @namespace    https://steamcommunity.com/market
// @version      1.1.0
// @description  Adds quick price-comparison links to Backpack.tf, Marketplace.tf, and Mannco.store on TF2 Steam Community Market item pages.
// @author       Antigravity
// @match        https://steamcommunity.com/market*
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  if (document.getElementById('scm-tf2-links-host')) return;

  // =========================================================================
  // TF2 Market URL Builders
  // =========================================================================

  const QUALITY_IDS = [
    ['Genuine', 1],
    ['Vintage', 3],
    ['Unusual', 5],
    ['Strange', 11],
    ['Haunted', 13],
    ["Collector's", 14],
  ];

  const WEAR_TIERS = [
    ['Factory New', 1],
    ['Minimal Wear', 2],
    ['Field-Tested', 3],
    ['Well-Worn', 4],
    ['Battle Scarred', 5],
  ];

  function buildBackpackTfUrl(marketHashName) {
    let working = marketHashName.trim();
    const params = new URLSearchParams();

    // Detect Wear tier
    for (const [wearName, tier] of WEAR_TIERS) {
      const re = new RegExp(`\\s*\\(${wearName}\\)\\s*$`, 'i');
      if (re.test(working)) {
        params.set('wear_tier', String(tier));
        working = working.replace(re, '').trim();
        break;
      }
    }

    // Detect Quality prefix (note: "Strange Unusual ..." -> Unusual takes primary quality)
    let matchedQuality = null;
    for (const [qName, qId] of QUALITY_IDS) {
      const re = new RegExp(`^${qName.replace("'", "'")}\\s+`, 'i');
      if (re.test(working)) {
        // Keep Strange + Unusual as Unusual (elevated strange is a separate flag on bp.tf)
        if (qName === 'Strange' && /^Strange\s+Unusual\s+/i.test(working)) {
          working = working.replace(/^Strange\s+/i, '').trim();
          params.set('elevated', '11');
          continue;
        }
        matchedQuality = qId;
        working = working.replace(re, '').trim();
        break;
      }
    }
    if (matchedQuality !== null) {
      params.set('quality', String(matchedQuality));
    }

    // Detect Killstreak tier
    if (/^Professional Killstreak\s+/i.test(working)) {
      params.set('killstreak_tier', '3');
      // Only strip prefix if it's a weapon (not a Kit or Fabricator, whose item name includes it)
      if (!/\bKit(?:\s+Fabricator)?$/i.test(working)) {
        working = working.replace(/^Professional Killstreak\s+/i, '').trim();
      }
    } else if (/^Specialized Killstreak\s+/i.test(working)) {
      params.set('killstreak_tier', '2');
      if (!/\bKit(?:\s+Fabricator)?$/i.test(working)) {
        working = working.replace(/^Specialized Killstreak\s+/i, '').trim();
      }
    } else if (/^Killstreak\s+/i.test(working)) {
      params.set('killstreak_tier', '1');
      if (!/\bKit(?:\s+Fabricator)?$/i.test(working)) {
        working = working.replace(/^Killstreak\s+/i, '').trim();
      }
    }

    // Detect Festivized
    if (/^Festivized\s+/i.test(working)) {
      params.set('festivized', '1');
      working = working.replace(/^Festivized\s+/i, '').trim();
    }

    // Strip leading "The " for backpack.tf item lookup
    working = working.replace(/^The\s+/i, '').trim();

    params.set('item', working);
    return `https://backpack.tf/classifieds?${params.toString()}`;
  }

  function buildMarketplaceTfUrl(marketHashName) {
    return `https://marketplace.tf/browse/tf2?search=${encodeURIComponent(marketHashName)}`;
  }

  function buildManncoStoreUrl(marketHashName) {
    return `https://mannco.store/market?search=${encodeURIComponent(marketHashName)}`;
  }

  function extractTf2MarketHashName(pathname) {
    const match = pathname.match(/^\/market\/listings\/440\/([^/?#]+)(?:\/([^/?#]+))?/);
    if (!match) return null;
    // Steam 2026 grouped items use /market/listings/440/<group>/<bucket_hash_name>
    const raw = match[2] || match[1];
    try {
      return decodeURIComponent(raw);
    } catch (_) {
      return raw;
    }
  }

  // =========================================================================
  // Floating Quick-Links Bar (Shadow DOM on <html>, immune to React hydration)
  // =========================================================================

  const host = document.createElement('div');
  host.id = 'scm-tf2-links-host';
  host.style.position = 'fixed';
  host.style.bottom = '20px';
  host.style.left = '20px';
  host.style.zIndex = '999998';
  host.style.display = 'none';

  function ensureMounted() {
    const mountTarget = document.documentElement || document.body;
    if (mountTarget && !host.isConnected) {
      mountTarget.appendChild(host);
    }
  }
  ensureMounted();

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, sans-serif;
        font-size: 12px;
      }
      * { box-sizing: border-box; }
      .bar {
        display: flex;
        align-items: center;
        gap: 6px;
        background: #171a21;
        border: 1px solid #3c5a72;
        border-radius: 8px;
        padding: 7px 10px;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55);
      }
      .label {
        color: #8f98a0;
        font-weight: 600;
        margin-right: 4px;
        max-width: 220px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      a.link-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 5px 10px;
        border-radius: 4px;
        font-weight: 600;
        text-decoration: none;
        transition: filter 0.12s ease, transform 0.12s ease;
        white-space: nowrap;
      }
      a.link-btn:hover {
        filter: brightness(1.15);
        transform: translateY(-1px);
      }
      .bp {
        background: #2b4c65;
        color: #7cc5ff;
        border: 1px solid #3f6f91;
      }
      .mp {
        background: #224a38;
        color: #6ee7b7;
        border: 1px solid #2f6f52;
      }
      .mc {
        background: #4e341c;
        color: #fbbf24;
        border: 1px solid #7c5228;
      }
    </style>
    <div class="bar">
      <span class="label" id="itemLabel"></span>
      <a class="link-btn bp" id="linkBp" target="_blank" rel="noopener noreferrer">Backpack.tf ↗</a>
      <a class="link-btn mp" id="linkMp" target="_blank" rel="noopener noreferrer">Marketplace.tf ↗</a>
      <a class="link-btn mc" id="linkMc" target="_blank" rel="noopener noreferrer">Mannco.store ↗</a>
    </div>
  `;

  const itemLabel = shadow.getElementById('itemLabel');
  const linkBp = shadow.getElementById('linkBp');
  const linkMp = shadow.getElementById('linkMp');
  const linkMc = shadow.getElementById('linkMc');

  let lastHashName = null;

  function syncToUrl() {
    ensureMounted();
    const hashName = extractTf2MarketHashName(window.location.pathname);
    if (!hashName) {
      host.style.display = 'none';
      lastHashName = null;
      return;
    }

    host.style.display = 'block';
    if (hashName === lastHashName) return;
    lastHashName = hashName;

    itemLabel.textContent = hashName;
    itemLabel.title = hashName;
    linkBp.href = buildBackpackTfUrl(hashName);
    linkMp.href = buildMarketplaceTfUrl(hashName);
    linkMc.href = buildManncoStoreUrl(hashName);
  }

  // Watch SPA route changes (Steam Market 2026 uses React Router / History API)
  const origPushState = history.pushState;
  history.pushState = function (...args) {
    const res = origPushState.apply(this, args);
    syncToUrl();
    return res;
  };
  const origReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const res = origReplaceState.apply(this, args);
    syncToUrl();
    return res;
  };
  window.addEventListener('popstate', syncToUrl);
  setInterval(syncToUrl, 1000);

  syncToUrl();
})();
