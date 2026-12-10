// ==UserScript==
// @name         Steam Community Market Killstreak Combo Badges
// @namespace    https://steamcommunity.com/market
// @version      1.0.0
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
  // Official TF2 Sheen & Killstreaker Color Palettes
  // =========================================================================

  const SHEEN_STYLES = {
    'team shine': {
      bg: 'linear-gradient(90deg, rgba(184, 56, 59, 0.55) 0%, rgba(88, 133, 162, 0.55) 100%)',
      border: '#e06c75',
      color: '#ffffff',
      dot: 'linear-gradient(135deg, #ef4444 50%, #3b82f6 50%)',
    },
    'deadly daffodil': {
      bg: 'rgba(234, 179, 8, 0.22)',
      border: '#facc15',
      color: '#fef08a',
      dot: '#facc15',
    },
    manndarin: {
      bg: 'rgba(249, 115, 22, 0.24)',
      border: '#fb923c',
      color: '#fed7aa',
      dot: '#f97316',
    },
    'mean green': {
      bg: 'rgba(132, 204, 22, 0.22)',
      border: '#a3e635',
      color: '#ecfccb',
      dot: '#84cc16',
    },
    'agonizing emerald': {
      bg: 'rgba(16, 185, 129, 0.24)',
      border: '#34d399',
      color: '#a7f3d0',
      dot: '#10b981',
    },
    'villainous violet': {
      bg: 'rgba(168, 85, 247, 0.24)',
      border: '#c084fc',
      color: '#f3e8ff',
      dot: '#a855f7',
    },
    'hot rod': {
      bg: 'rgba(236, 72, 153, 0.24)',
      border: '#f472b6',
      color: '#fce7f3',
      dot: '#ec4899',
    },
  };

  const KILLSTREAKER_STYLES = {
    'fire horns': {
      icon: '🔥',
      bg: 'rgba(234, 88, 12, 0.24)',
      border: '#f97316',
      color: '#fdba74',
    },
    tornado: {
      icon: '🌪',
      bg: 'rgba(6, 182, 212, 0.22)',
      border: '#22d3ee',
      color: '#a5f3fc',
    },
    flames: {
      icon: '☄',
      bg: 'rgba(220, 38, 38, 0.24)',
      border: '#ef4444',
      color: '#fca5a5',
    },
    singularity: {
      icon: '✦',
      bg: 'rgba(99, 102, 241, 0.24)',
      border: '#818cf8',
      color: '#c7d2fe',
    },
    'cerebral discharge': {
      icon: '⚡',
      bg: 'rgba(14, 165, 233, 0.24)',
      border: '#38bdf8',
      color: '#bae6fd',
    },
    incinerator: {
      icon: '💨',
      bg: 'rgba(161, 161, 170, 0.22)',
      border: '#d4d4d8',
      color: '#f4f4f5',
    },
    'hypno-beam': {
      icon: '◎',
      bg: 'rgba(217, 70, 239, 0.24)',
      border: '#e879f9',
      color: '#f5d0fe',
    },
  };

  const FALLBACK_STYLE = {
    icon: '★',
    bg: 'rgba(102, 192, 244, 0.18)',
    border: '#66c0f4',
    color: '#c7d5e0',
    dot: '#66c0f4',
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
        gap: 5px;
        padding: 2px 8px;
        border-radius: 4px;
        border: 1px solid transparent;
        font-size: 11px;
        font-weight: 700;
        line-height: 1.4;
        letter-spacing: 0.01em;
        white-space: nowrap;
      }
      .scm-ks-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex-shrink: 0;
        box-shadow: 0 0 4px rgba(0, 0, 0, 0.5);
      }
    `;
    document.head.appendChild(style);
  }

  function buildBadgesElement(listingId, info) {
    const wrap = document.createElement('div');
    wrap.className = WRAP_CLASS;
    wrap.dataset.scmKsId = listingId;

    if (info.killstreaker) {
      const st = KILLSTREAKER_STYLES[info.killstreaker.toLowerCase()] || FALLBACK_STYLE;
      const pill = document.createElement('span');
      pill.className = 'scm-ks-pill';
      pill.style.background = st.bg;
      pill.style.borderColor = st.border;
      pill.style.color = st.color;
      pill.title = `Killstreaker: ${info.killstreaker}`;
      pill.textContent = `${st.icon} ${info.killstreaker}`;
      wrap.appendChild(pill);
    }

    if (info.sheen) {
      const st = SHEEN_STYLES[info.sheen.toLowerCase()] || FALLBACK_STYLE;
      const pill = document.createElement('span');
      pill.className = 'scm-ks-pill';
      pill.style.background = st.bg;
      pill.style.borderColor = st.border;
      pill.style.color = st.color;
      pill.title = `Sheen: ${info.sheen}`;

      const dot = document.createElement('span');
      dot.className = 'scm-ks-dot';
      dot.style.background = st.dot;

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
