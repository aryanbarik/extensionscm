// ==UserScript==
// @name         Steam Community Market InstaBuy
// @namespace    https://steamcommunity.com/market
// @version      1.0.0
// @description  Adds a 1-click InstaBuy button next to Buy buttons on Steam Community Market listings using your saved Steam billing info.
// @author       Antigravity
// @match        https://steamcommunity.com/market*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  if (window.__scmInstaBuyLoaded) return;
  window.__scmInstaBuyLoaded = true;

  const BTN_CLASS = 'scm-instabuy-btn';
  const OVERRIDE_ADDR_KEY = 'scm_instabuy_addr_override_v1';

  // =========================================================================
  // Steam Session & Billing Info (from /market/actions?q=QueryUserBillingInfo)
  // =========================================================================

  let cachedServerInfo = null;
  let serverInfoPromise = null;

  function getSessionId() {
    const m = document.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function getAddressOverride() {
    try {
      const raw = localStorage.getItem(OVERRIDE_ADDR_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  async function fetchServerInfo(forceRefresh = false) {
    if (cachedServerInfo && !forceRefresh) return cachedServerInfo;
    if (serverInfoPromise && !forceRefresh) return serverInfoPromise;

    serverInfoPromise = (async () => {
      const url = new URL('/market/actions', window.location.origin);
      url.searchParams.set('q', 'QueryUserBillingInfo');
      url.searchParams.set('qp', '[]');

      const resp = await fetch(url.toString(), {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'x-valve-request-type': 'queryAction',
        },
      });

      if (!resp.ok) {
        throw new Error(`QueryUserBillingInfo failed (HTTP ${resp.status})`);
      }

      const payload = await resp.json();
      const data = payload && payload.data;
      if (!data || !data.success) {
        throw new Error('Could not load Steam billing info. Make sure you are logged in.');
      }

      cachedServerInfo = data;
      return data;
    })();

    try {
      return await serverInfoPromise;
    } finally {
      serverInfoPromise = null;
    }
  }

  // =========================================================================
  // Pricing & Purchase Request (Matches Valve's BeJnvlIo.js Implementation)
  // =========================================================================

  function computePricing(listing, taxRates) {
    const unSubtotal = Number(listing.unPricePerUnit || 0);
    const unFeeAmount = Number(listing.unFeePerUnit || 0);

    if (unFeeAmount > 0) {
      let unTaxAmount = 0;
      if (
        unFeeAmount > 2 &&
        taxRates &&
        taxRates.tradefee_addtax &&
        Number(taxRates.tradefee_taxrate) > 0
      ) {
        unTaxAmount = Math.floor((unFeeAmount * Number(taxRates.tradefee_taxrate)) / 100 + 0.5);
      }
      return {
        unSubtotal,
        unFeeAmount,
        unTaxAmount,
        unTotal: unSubtotal + unFeeAmount + unTaxAmount,
      };
    }

    return {
      unSubtotal,
      unFeeAmount: 0,
      unTaxAmount: 0,
      unTotal: unSubtotal,
    };
  }

  function buildBuyListingParams(listing, serverInfo, confirmationId = '0') {
    const pricing = computePricing(listing, serverInfo.tax_rates);
    const override = getAddressOverride();
    const billing = serverInfo.billing_address || {};

    const firstName = (override && override.firstName) ?? billing.firstname ?? '';
    const lastName = (override && override.lastName) ?? billing.lastname ?? '';
    const address1 = (override && override.address1) ?? billing.address1 ?? '';
    const address2 = (override && override.address2) ?? billing.address2 ?? '';
    const city = (override && override.city) ?? billing.city ?? '';
    const state = (override && override.state) ?? billing.state ?? '';
    const postcode = (override && override.postcode) ?? billing.postcode ?? '';
    const country = (override && override.country) ?? serverInfo.country_code ?? '';

    const currency =
      (serverInfo.wallet_info && serverInfo.wallet_info.wallet_currency) ||
      listing.eCurrency ||
      0;

    return {
      sessionid: getSessionId(),
      currency: String(currency),
      subtotal: String(pricing.unSubtotal),
      fee: String(pricing.unFeeAmount),
      total: String(pricing.unTotal),
      tradefee_tax: String(pricing.unTaxAmount),
      quantity: '1',
      first_name: firstName,
      last_name: lastName,
      billing_address: address1,
      billing_address_two: address2,
      billing_country: country,
      billing_city: city,
      billing_state: state,
      billing_postal_code: postcode,
      confirmation: String(confirmationId || '0'),
      save_my_address: '1',
    };
  }

  async function executeInstaBuy(listing, confirmationId = '0') {
    const serverInfo = await fetchServerInfo(false);
    const params = buildBuyListingParams(listing, serverInfo, confirmationId);

    if (!params.sessionid) {
      throw new Error('Missing Steam sessionid cookie. Please refresh and log in.');
    }

    if (serverInfo.require_billing_info && (!params.billing_address || !params.billing_city)) {
      throw new Error(
        'No saved billing address found on Steam. Complete one normal purchase with "Save my address" checked, or set one via Tampermonkey menu.'
      );
    }

    const form = new FormData();
    for (const [k, v] of Object.entries(params)) {
      form.set(k, v);
    }

    const resp = await fetch(`/market/buylisting/${encodeURIComponent(listing.listingid)}`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    });

    let body = null;
    try {
      body = await resp.json();
    } catch (_) {}

    if (resp.ok) {
      return { ok: true, data: body };
    }

    if (body && body.need_confirmation && body.confirmation && body.confirmation.confirmation_id) {
      return {
        ok: false,
        needConfirmation: true,
        confirmationId: String(body.confirmation.confirmation_id),
        message: 'Confirm in Steam Guard Mobile, then click Retry.',
      };
    }

    const msg =
      (body && body.message) || `Purchase failed (HTTP ${resp.status}). Item may already be sold.`;
    throw new Error(msg);
  }

  // =========================================================================
  // React Fiber Lookup (Extract Exact Listing Data from Steam's Buy Buttons)
  // =========================================================================

  function findListingFromElement(el) {
    if (!el) return null;
    const fiberKey = Object.keys(el).find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
    );
    if (!fiberKey) return null;

    let fiber = el[fiberKey];
    let steps = 0;
    while (fiber && steps < 25) {
      const props = fiber.memoizedProps;
      if (props && props.listing && props.listing.listingid && props.listing.unPricePerUnit != null) {
        return props.listing;
      }
      fiber = fiber.return;
      steps++;
    }
    return null;
  }

  // =========================================================================
  // Button Injection & Styles
  // =========================================================================

  function injectStyles() {
    if (document.getElementById('scm-instabuy-styles')) return;
    const style = document.createElement('style');
    style.id = 'scm-instabuy-styles';
    style.textContent = `
      .${BTN_CLASS} {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        margin-left: 6px;
        padding: 4px 10px;
        border-radius: 3px;
        border: 1px solid #d97706;
        background: linear-gradient(135deg, #b45309 0%, #92400e 100%);
        color: #fef3c7;
        font-family: inherit;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.4;
        cursor: pointer;
        white-space: nowrap;
        transition: filter 0.12s ease, transform 0.1s ease, background 0.15s ease;
      }
      .${BTN_CLASS}:hover:not(:disabled) {
        filter: brightness(1.15);
        transform: translateY(-1px);
      }
      .${BTN_CLASS}:disabled {
        opacity: 0.7;
        cursor: default;
      }
      .${BTN_CLASS}.scm-ib-busy {
        background: #2a475e;
        border-color: #66c0f4;
        color: #66c0f4;
      }
      .${BTN_CLASS}.scm-ib-done {
        background: #3d6b1a;
        border-color: #7ea64b;
        color: #d2efa9;
      }
      .${BTN_CLASS}.scm-ib-confirm {
        background: #1d4ed8;
        border-color: #60a5fa;
        color: #dbeafe;
      }
      .${BTN_CLASS}.scm-ib-err {
        background: #7f1d1d;
        border-color: #ef4444;
        color: #fecaca;
      }
    `;
    document.head.appendChild(style);
  }

  function createInstaBuyButton(listing) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BTN_CLASS;
    btn.dataset.listingId = String(listing.listingid);
    btn.textContent = '⚡ InstaBuy';
    btn.title = `Instantly purchase listing #${listing.listingid} (${listing.strSubtotal || ''}) using your saved Steam billing info`;

    let pendingConfirmationId = '0';

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;

      btn.disabled = true;
      btn.className = `${BTN_CLASS} scm-ib-busy`;
      btn.textContent = pendingConfirmationId !== '0' ? 'Confirming…' : 'Buying…';

      try {
        const res = await executeInstaBuy(listing, pendingConfirmationId);
        if (res.ok) {
          btn.className = `${BTN_CLASS} scm-ib-done`;
          btn.textContent = '✓ Bought!';
          btn.title = 'Purchase succeeded! Item is now in your Steam inventory.';
        } else if (res.needConfirmation) {
          pendingConfirmationId = res.confirmationId;
          btn.disabled = false;
          btn.className = `${BTN_CLASS} scm-ib-confirm`;
          btn.textContent = 'Confirm & Retry';
          btn.title = res.message;
        }
      } catch (err) {
        const msg = err.message || String(err);
        btn.disabled = false;
        btn.className = `${BTN_CLASS} scm-ib-err`;
        btn.textContent = '✗ Failed';
        btn.title = msg;
        console.warn('[SCM InstaBuy]', msg);
      }
    });

    return btn;
  }

  function scanForBuyButtons() {
    const candidates = document.querySelectorAll('button, [role="button"]');
    for (const el of candidates) {
      if (el.classList.contains(BTN_CLASS)) continue;
      if (el.closest('#scm-exporter-host, #scm-tf2-links-host')) continue;

      const label = (el.textContent || '').trim();
      // Match Steam's "Buy" / "Buy Now" buttons on listing rows & detail dialog
      if (!/^Buy(?:\s+Now)?$/i.test(label)) continue;

      const listing = findListingFromElement(el);
      if (!listing || !listing.listingid) continue;

      // Skip if already injected right after this Buy button
      const next = el.nextElementSibling;
      if (next && next.classList.contains(BTN_CLASS)) {
        if (next.dataset.listingId === String(listing.listingid)) continue;
        next.remove();
      }

      const instaBtn = createInstaBuyButton(listing);
      el.insertAdjacentElement('afterend', instaBtn);
    }
  }

  // =========================================================================
  // Observer & Menu Commands
  // =========================================================================

  let debounceTimer = null;
  function scheduleScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      scanForBuyButtons();
    }, 150);
  }

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('Refresh Saved Steam Billing Info', async () => {
      try {
        const info = await fetchServerInfo(true);
        const addr = info.billing_address && info.billing_address.address1;
        alert(
          addr
            ? `Loaded saved Steam billing address: ${addr}, ${info.billing_address.city || ''}`
            : 'Loaded Steam billing info (no billing address required or none saved on Steam).'
        );
      } catch (err) {
        alert(`Error: ${err.message}`);
      }
    });

    GM_registerMenuCommand('Clear Local Billing Address Override', () => {
      localStorage.removeItem(OVERRIDE_ADDR_KEY);
      cachedServerInfo = null;
      alert('Cleared local billing address override. InstaBuy will use your saved Steam address.');
    });
  }

  injectStyles();
  // Pre-warm billing info cache silently in the background
  fetchServerInfo(false).catch(() => {});
  scanForBuyButtons();

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target && m.target.classList && m.target.classList.contains(BTN_CLASS)) continue;
      scheduleScan();
      break;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
