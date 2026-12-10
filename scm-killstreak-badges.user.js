// ==UserScript==
// @name         Steam Community Market Killstreak Combo Badges
// @namespace    https://steamcommunity.com/market
// @version      1.1.0
// @description  Displays color-coded TF2 Killstreaker eye effects and Sheens directly on Steam Community Market listing rows without clicking into them.
// @author       Antigravity
// @match        https://steamcommunity.com/market*
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  if (window.__scmKsBadgesLoaded) return;
  window.__scmKsBadgesLoaded = true;

  const WRAP_CLASS = 'scm-ks-badges';

  // =========================================================================
  // Subtle TF2 Sheen Dots & Killstreaker Icons (Calm Dark-UI Palette)
  // =========================================================================

  const SHEEN_DOTS = {
    'team shine': 'linear-gradient(135deg, #d94c4f 50%, #4b8ec2 50%)',
    'deadly daffodil': '#e5c04b',
    manndarin: '#e68639',
    'mean green': '#8bc34a',
    'agonizing emerald': '#2eb886',
    'villainous violet': '#9b6ee3',
    'hot rod': '#e05d97',
  };

  const KILLSTREAKER_ICONS = {
    'fire horns': '🔥',
    tornado: '🌪',
    flames: '☄',
    singularity: '✦',
    'cerebral discharge': '⚡',
    incinerator: '💨',
    'hypno-beam': '◎',
  };

  // =========================================================================
  // Killstreaker & Sheen Parser
  // =========================================================================

  function stripHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
  }

  function extractKillstreakInfo(description) {
    if (!description || !Array.isArray(description.descriptions)) return null;

    let killstreaker = '';
    let sheen = '';

    for (const d of description.descriptions) {
      if (!d || typeof d.value !== 'string') continue;
      const cleaned = stripHtml(d.value);
      for (const line of cleaned.split('\n')) {
        if (!killstreaker) {
          const m = line.match(/\bKillstreaker:\s*([^,\n()]+)/i);
          if (m) killstreaker = m[1].trim();
        }
        if (!sheen) {
          const m = line.match(/\bSheen:\s*([^,\n()]+)/i);
          if (m) sheen = m[1].trim();
        }
      }
      if (killstreaker && sheen) break;
    }

    if (!killstreaker && !sheen) return null;
    return { killstreaker, sheen };
  }

  // =========================================================================
  // React Fiber Lookup
  // =========================================================================

  function findListingDataFromElement(el) {
    if (!el) return null;
    const fiberKey = Object.keys(el).find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
    );
    if (!fiberKey) return null;

    let fiber = el[fiberKey];
    let steps = 0;
    while (fiber && steps < 25) {
      const props = fiber.memoizedProps;
      if (props) {
        if (props.listing && props.listing.description && props.listing.listingid) {
          return {
            id: String(props.listing.listingid),
            description: props.listing.description,
            rowFiber: fiber,
          };
        }
        if (
          props.activeListing &&
          props.activeListing.description &&
          props.activeListing.listing &&
          props.activeListing.listing.listingid
        ) {
          return {
            id: String(props.activeListing.listing.listingid),
            description: props.activeListing.description,
            rowFiber: fiber,
          };
        }
      }
      fiber = fiber.return;
      steps++;
    }
    return null;
  }

  function getRowHostElement(fiber) {
    let cur = fiber;
    let depth = 0;
    while (cur && depth < 12) {
      if (cur.stateNode && cur.stateNode.nodeType === Node.ELEMENT_NODE) {
        return cur.stateNode;
      }
      cur = cur.child;
      depth++;
    }
    return null;
  }

  // =========================================================================
  // Styles & Badge Rendering
  // =========================================================================

  function injectStyles() {
    if (document.getElementById('scm-ks-badges-styles')) return;
    const style = document.createElement('style');
    style.id = 'scm-ks-badges-styles';
    style.textContent = `
      .${WRAP_CLASS} {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
        margin-top: 5px;
      }
      .scm-ks-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 2px 8px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #d6e0ea;
        font-size: 11px;
        font-weight: 600;
        line-height: 1.4;
        white-space: nowrap;
      }
      .scm-ks-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex-shrink: 0;
      }
    `;
    document.head.appendChild(style);
  }

  function buildBadgesElement(listingId, info) {
    const wrap = document.createElement('div');
    wrap.className = WRAP_CLASS;
    wrap.dataset.scmKsId = listingId;

    if (info.killstreaker) {
      const icon = KILLSTREAKER_ICONS[info.killstreaker.toLowerCase()] || '★';
      const pill = document.createElement('span');
      pill.className = 'scm-ks-pill';
      pill.title = `Killstreaker: ${info.killstreaker}`;
      pill.textContent = `${icon} ${info.killstreaker}`;
      wrap.appendChild(pill);
    }

    if (info.sheen) {
      const dotColor = SHEEN_DOTS[info.sheen.toLowerCase()] || '#66c0f4';
      const pill = document.createElement('span');
      pill.className = 'scm-ks-pill';
      pill.title = `Sheen: ${info.sheen}`;

      const dot = document.createElement('span');
      dot.className = 'scm-ks-dot';
      dot.style.background = dotColor;

      const label = document.createElement('span');
      label.textContent = info.sheen;

      pill.appendChild(dot);
      pill.appendChild(label);
      wrap.appendChild(pill);
    }

    return wrap;
  }

  function findInsertTarget(imgEl, rowEl) {
    // In Steam's 2026 listing rows, the item image sits right next to the Body/Title container
    const nextSib = imgEl.nextElementSibling;
    if (nextSib && rowEl.contains(nextSib) && nextSib.textContent.trim().length > 0) {
      return nextSib;
    }
    const parentNextSib = imgEl.parentElement && imgEl.parentElement.nextElementSibling;
    if (parentNextSib && rowEl.contains(parentNextSib) && parentNextSib.textContent.trim().length > 0) {
      return parentNextSib;
    }
    return rowEl;
  }

  function scanListings() {
    // Every listing card/row in Steam's 2026 UI has either a --bg-image div or an economy/image img
    const anchors = document.querySelectorAll(
      'div[style*="--bg-image"], img[src*="economy/image"]'
    );
    const processedRows = new Set();

    for (const anchor of anchors) {
      if (anchor.closest('#scm-exporter-host, #scm-tf2-links-host, #scm-key-toggle-host')) {
        continue;
      }

      const found = findListingDataFromElement(anchor);
      if (!found) continue;

      const rowEl = getRowHostElement(found.rowFiber);
      if (!rowEl || processedRows.has(rowEl)) continue;
      processedRows.add(rowEl);

      const info = extractKillstreakInfo(found.description);
      if (!info) continue;

      const existing = rowEl.querySelector(`.${WRAP_CLASS}`);
      if (existing) {
        if (existing.dataset.scmKsId === found.id) continue;
        existing.remove();
      }

      const target = findInsertTarget(anchor, rowEl);
      target.appendChild(buildBadgesElement(found.id, info));
    }
  }

  // =========================================================================
  // Initialization & MutationObserver
  // =========================================================================

  let debounceTimer = null;
  function scheduleScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      scanListings();
    }, 150);
  }

  injectStyles();
  scanListings();

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target && m.target.nodeType === Node.ELEMENT_NODE) {
        if (m.target.classList && m.target.classList.contains(WRAP_CLASS)) continue;
      }
      scheduleScan();
      break;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
