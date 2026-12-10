// ==UserScript==
// @name         Steam Trade Offer Quick Accept
// @namespace    https://steamcommunity.com/tradeoffers
// @version      1.0.0
// @description  Adds a Quick Accept button directly on incoming Steam trade offers so you can accept without opening a new window.
// @author       Antigravity
// @match        https://steamcommunity.com/id/*/tradeoffers*
// @match        https://steamcommunity.com/profiles/*/tradeoffers*
// @grant        GM_xmlhttpRequest
// @connect      steamcommunity.com
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  if (window.__scmTradeQuickAcceptLoaded) return;
  window.__scmTradeQuickAcceptLoaded = true;

  const BTN_CLASS = 'scm-qa-btn';
  const STEAM_ID64_BASE = 76561197960265728n;

  // =========================================================================
  // Helpers
  // =========================================================================

  function getSessionId() {
    if (typeof window.g_sessionID === 'string' && window.g_sessionID) {
      return window.g_sessionID;
    }
    const m = document.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function accountIdToSteamId64(accountId) {
    const clean = String(accountId || '').trim();
    if (!/^\d+$/.test(clean)) return '';
    return (BigInt(clean) + STEAM_ID64_BASE).toString();
  }

  function extractPartnerSteamId64(offerEl) {
    // 1. Check data-miniprofile (32-bit account ID) on partner avatar/header
    const miniEl = offerEl.querySelector('[data-miniprofile]');
    if (miniEl) {
      const id64 = accountIdToSteamId64(miniEl.getAttribute('data-miniprofile'));
      if (id64) return id64;
    }

    // 2. Fallback: direct /profiles/<steamid64> link inside the offer card
    const profileLink = offerEl.querySelector('a[href*="/profiles/7656"]');
    if (profileLink) {
      const m = profileLink.href.match(/\/profiles\/(7656\d{13})/);
      if (m) return m[1];
    }

    // 3. Fallback: ReportTradeScam( '7656...', ... ) onclick handler if present
    const reportEl = offerEl.querySelector('[onclick*="ReportTradeScam"]');
    if (reportEl) {
      const m = (reportEl.getAttribute('onclick') || '').match(/(7656\d{13})/);
      if (m) return m[1];
    }

    return '';
  }

  function buildAcceptPayload(tradeOfferId, partnerSteamId64, sessionId) {
    const params = new URLSearchParams();
    params.set('sessionid', sessionId);
    params.set('serverid', '1');
    params.set('tradeofferid', String(tradeOfferId));
    params.set('partner', String(partnerSteamId64));
    params.set('captcha', '');
    return params.toString();
  }

  function acceptTradeOffer(tradeOfferId, partnerSteamId64) {
    const sessionId = getSessionId();
    if (!sessionId) {
      return Promise.reject(new Error('Missing Steam sessionid. Refresh and make sure you are logged in.'));
    }

    const url = `https://steamcommunity.com/tradeoffer/${encodeURIComponent(tradeOfferId)}/accept`;
    const body = buildAcceptPayload(tradeOfferId, partnerSteamId64, sessionId);

    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST',
        url,
        data: body,
        timeout: 15000,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Referer: `https://steamcommunity.com/tradeoffer/${tradeOfferId}/`,
          Origin: 'https://steamcommunity.com',
          Accept: 'application/json, text/javascript, */*; q=0.01',
        },
        onload: (res) => {
          let data = null;
          try {
            data = JSON.parse(res.responseText);
          } catch (_) {}

          if (res.status >= 200 && res.status < 300 && data && !data.strError) {
            resolve(data);
            return;
          }

          const msg =
            (data && data.strError) ||
            `Steam returned HTTP ${res.status}. Try opening the offer normally.`;
          reject(new Error(msg));
        },
        onerror: () => reject(new Error('Network error while accepting trade offer.')),
        ontimeout: () => reject(new Error('Request timed out while accepting trade offer.')),
      });
    });
  }

  // =========================================================================
  // Styles & Button Injection
  // =========================================================================

  function injectStyles() {
    if (document.getElementById('scm-qa-styles')) return;
    const style = document.createElement('style');
    style.id = 'scm-qa-styles';
    style.textContent = `
      .${BTN_CLASS} {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        margin-right: 10px;
        padding: 4px 12px;
        border-radius: 3px;
        border: 1px solid #3c5266;
        background: #233240;
        color: #c2d6e8;
        font-family: inherit;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.5;
        cursor: pointer;
        vertical-align: middle;
        transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
      }
      .${BTN_CLASS}:hover:not(:disabled) {
        background: #2d4154;
        border-color: #53728c;
        color: #ffffff;
      }
      .${BTN_CLASS}:disabled {
        opacity: 0.65;
        cursor: default;
      }
      .${BTN_CLASS}.scm-qa-busy {
        background: #1f2b36;
        border-color: #3d566b;
        color: #8fb3cc;
      }
      .${BTN_CLASS}.scm-qa-ok {
        background: #243822;
        border-color: #466b41;
        color: #a9d4a1;
      }
      .${BTN_CLASS}.scm-qa-confirm {
        background: #1f3047;
        border-color: #42668f;
        color: #b4d2f2;
      }
      .${BTN_CLASS}.scm-qa-err {
        background: #3d2224;
        border-color: #703b3f;
        color: #e0a6aa;
      }
      .scm-qa-note {
        display: inline-block;
        margin-right: 10px;
        font-size: 12px;
        color: #c99498;
        vertical-align: middle;
      }
    `;
    document.head.appendChild(style);
  }

  function isIncomingOffersPage() {
    return !/\/tradeoffers\/(?:sent|history)(?:\/|$)/i.test(window.location.pathname);
  }

  function scanOffers() {
    if (!isIncomingOffersPage()) return;

    const offers = document.querySelectorAll('.tradeoffer[id^="tradeofferid_"]');
    for (const offerEl of offers) {
      // Skip inactive / already resolved offers
      if (offerEl.querySelector('.tradeoffer_items_ctn.inactive')) continue;

      const footer = offerEl.querySelector('.tradeoffer_footer_actions');
      if (!footer) continue;
      if (footer.querySelector(`.${BTN_CLASS}`)) continue;

      // Only inject on incoming active offers that have "Respond to Offer"
      const respondLink = footer.querySelector('a[href*="ShowTradeOffer"], a[onclick*="ShowTradeOffer"]');
      if (!respondLink) continue;

      const tradeOfferId = offerEl.id.replace('tradeofferid_', '').trim();
      if (!/^\d+$/.test(tradeOfferId)) continue;

      const partnerId64 = extractPartnerSteamId64(offerEl);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = BTN_CLASS;
      btn.textContent = 'Accept Offer';
      btn.title = `Accept trade offer #${tradeOfferId} without opening a popup window`;

      const note = document.createElement('span');
      note.className = 'scm-qa-note';
      note.style.display = 'none';

      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.disabled) return;

        btn.disabled = true;
        btn.className = `${BTN_CLASS} scm-qa-busy`;
        btn.textContent = 'Accepting…';
        note.style.display = 'none';

        try {
          const res = await acceptTradeOffer(tradeOfferId, partnerId64);
          if (res.needs_mobile_confirmation) {
            btn.className = `${BTN_CLASS} scm-qa-confirm`;
            btn.textContent = 'Confirm in Steam Guard';
            btn.title = 'Accepted! Open Steam Guard Mobile to confirm this trade.';
          } else if (res.needs_email_confirmation) {
            btn.className = `${BTN_CLASS} scm-qa-confirm`;
            btn.textContent = 'Confirm via Email';
            btn.title = 'Accepted! Check your email to confirm this trade.';
          } else {
            btn.className = `${BTN_CLASS} scm-qa-ok`;
            btn.textContent = 'Accepted';
            btn.title = 'Trade offer accepted!';
            offerEl.style.opacity = '0.55';
          }
        } catch (err) {
          const msg = err.message || String(err);
          btn.disabled = false;
          btn.className = `${BTN_CLASS} scm-qa-err`;
          btn.textContent = 'Accept Failed';
          btn.title = msg;
          note.textContent = msg;
          note.style.display = 'inline-block';
        }
      });

      footer.prepend(note);
      footer.prepend(btn);
    }
  }

  injectStyles();
  scanOffers();

  const observer = new MutationObserver(() => scanOffers());
  observer.observe(document.body, { childList: true, subtree: true });
})();
