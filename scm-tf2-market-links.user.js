// ==UserScript==
// @name         Steam Community Market TF2 Quick Links
// @namespace    https://steamcommunity.com/market
// @version      1.2.0
// @description  Adds quick price-comparison links to Backpack.tf, Marketplace.tf, and Mannco.store on TF2 Steam Community Market item pages.
// @author       Antigravity
// @match        https://steamcommunity.com/market*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @connect      sku.pricedb.io
// ==/UserScript==

(function () {
  'use strict';

  if (document.getElementById('scm-tf2-links-host')) return;

  // =========================================================================
  // TF2 Market URL Builders
  // =========================================================================

  const QUALITY_IDS = {
    Normal: 0, Genuine: 1, Vintage: 3, Unusual: 5, Unique: 6, Community: 7,
    'Self-Made': 9, Strange: 11, Haunted: 13, "Collector's": 14, 'Decorated Weapon': 15,
  };

  const WEAR_NAMES = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle Scarred'];
  const KILLSTREAK_NAMES = ['Killstreak', 'Specialized Killstreak', 'Professional Killstreak'];
  const NAME_PREFIX = /^(Strange(?!\s+(?:Part:|Filter:|Count Transfer Tool\b))|Unusual|Genuine|Vintage|Haunted|Collector's|Self-Made|Community|Normal|Unique|Decorated Weapon|Professional Killstreak|Specialized Killstreak|Killstreak|Festivized|Australium(?!\s+Gold$))\s+/i;
  const NON_CRAFTABLE = /^(?:Non-Craftable|Uncraftable)\s+/i;
  const catalogRequests = new Map();

  function parseSteamName(hashName) {
    const name = hashName.replace(/^★\s*/, '').replace(NON_CRAFTABLE, '');
    const wearMatch = name.match(/\s+\((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle[- ]Scarred)\)$/i);
    const wear = wearMatch
      ? WEAR_NAMES.findIndex(value => value.toLowerCase() === wearMatch[1].toLowerCase().replace('battle-', 'battle ')) + 1
      : 0;
    let base = wearMatch ? name.slice(0, wearMatch.index) : name;
    const qualities = [];
    let killstreak = 0;
    let festive = false;
    let australium = false;

    for (let match = base.match(NAME_PREFIX); match; match = base.match(NAME_PREFIX)) {
      const prefix = match[1].toLowerCase();
      const quality = Object.keys(QUALITY_IDS).find(value => value.toLowerCase() === prefix);
      if (quality) qualities.push(QUALITY_IDS[quality]);
      else if (prefix === 'festivized') festive = true;
      else if (prefix === 'australium') australium = true;
      else killstreak = KILLSTREAK_NAMES.findIndex(value => value.toLowerCase() === prefix) + 1;
      base = base.slice(match[0].length);
    }

    const kit = killstreak > 0 && /\bKit$/i.test(base);
    const fabricator = killstreak > 0 && /\bKit Fabricator$/i.test(base);
    const unusualifier = /\bUnusualifier$/i.test(base);
    const chemistrySet = /\bChemistry Set(?: Series #\d+)?$/i.test(base);
    const unusual = (hashName.startsWith('★') || qualities.includes(5)) && !unusualifier;
    const uncraftable = NON_CRAFTABLE.test(hashName) || kit || unusualifier;
    const quality = unusual ? 5 : qualities.at(-1) ?? (wear ? 15 : 6);
    return { name, base, wear, quality, unusual, kit, fabricator, unusualifier, chemistrySet,
      strange: qualities.includes(11),
      uncraftable, killstreak, festive, australium, elevated: qualities.length > 1 && qualities.includes(11) };
  }

  function catalogGet(endpoint, value) {
    const path = value == null ? endpoint : `${endpoint}/${encodeURIComponent(value)}`;
    if (!catalogRequests.has(path)) {
      const lookup = new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: 'GET',
          url: `https://sku.pricedb.io/api/${path}`,
          anonymous: true,
          timeout: 6000,
          responseType: 'json',
          onload({ status, response }) {
            if (status === 404) resolve(null);
            else if (status === 200 && response?.success) resolve(response.data);
            else reject(new Error(`PriceDB returned ${status}`));
          },
          onerror: reject,
          ontimeout: reject,
          onabort: reject,
        });
      }).catch(() => {
        catalogRequests.delete(path);
        return null;
      });
      catalogRequests.set(path, lookup);
    }
    return catalogRequests.get(path);
  }

  async function resolveItem(item, filter) {
    const effects = item.unusual && filter ? await catalogGet('effect/list') : null;
    const effect = Array.isArray(effects)
      ? effects.find(entry => entry.name.toLowerCase() === filter.toLowerCase())
      : null;
    const lookupName = effect
      ? item.name.replace(/\bUnusual\s+/, `Unusual ${effect.name} `)
      : item.name;
    let data = await catalogGet('name', lookupName);
    if (effect && data?.effect !== effect.id) data = await catalogGet('name', item.name);
    if (!data || typeof data.sku !== 'string' || !/^\d+;\d+(?:;[-\w]+)*$/.test(data.sku)) {
      return null;
    }

    const needsBaseName = !data.wear && data.target == null && data.output == null
      && data.crateseries == null && (item.base !== item.name || data.effect);
    const [texture, effectDetails, baseItem] = await Promise.all([
      data.paintkit == null ? null : catalogGet('paintkit', data.paintkit),
      data.effect && (effect?.id === data.effect ? effect : catalogGet('effect', data.effect)),
      needsBaseName ? catalogGet('sku', `${data.defindex};6`) : null,
    ]);
    // The Steam hash omits craftability for kits and unusualifiers. The
    // schema's name lookup defaults to craftable when the name omits it.
    const uncraftable = item.uncraftable || data.craftable === false;
    return { ...data, uncraftable, texture: texture?.name, effectName: effectDetails?.name,
      baseName: baseItem?.name };
  }

  function buildBackpackTfUrl(item, data) {
    let base = (data?.baseName ?? item.base).replace(/^The\s+/i, '');
    const uncraftable = data?.uncraftable ?? item.uncraftable;
    const quality = item.unusual || data?.effect ? 5 : data?.quality ?? item.quality;
    if (data?.effectName && base.startsWith(`${data.effectName} `)) {
      base = base.slice(data.effectName.length + 1);
    }

    // These stats pages encode the recipe or series in their price index.
    let stat;
    if (data?.target && item.kit) {
      stat = ['Kit', `${data.killstreak}-${data.target}`];
    } else if (data?.output && data.outputQuality != null && (item.fabricator || item.chemistrySet)) {
      stat = [item.fabricator ? 'Fabricator' : 'Chemistry Set',
        [data.output, data.outputQuality, data.target].filter(value => value != null).join('-')];
    } else if (data?.target && (item.unusualifier || /\bStrangifier$/i.test(item.base))) {
      stat = [item.unusualifier ? 'Unusualifier' : 'Strangifier', data.target];
    } else if (data?.crateseries && /\b(?:Series )?#\d+$/i.test(base)) {
      stat = [base.replace(/\s+(?:Series )?#\d+$/i, ''), data.crateseries];
    } else if (data && (!item.unusual || data.effect) && !data.target && !data.output
      && (!data.wear || data.texture && base.toLowerCase().startsWith(`${data.texture.toLowerCase()} `))) {
      if (data.wear) {
        base = `${data.texture} | ${base.slice(data.texture.length + 1)} (${WEAR_NAMES[data.wear - 1]})`;
      }
      const name = [
        data.festive && 'Festivized', KILLSTREAK_NAMES[data.killstreak - 1],
        data.australium && 'Australium', base,
      ].filter(Boolean).join(' ');
      stat = [name, data.effect];
    }
    if (stat) {
      let qualityName = Object.keys(QUALITY_IDS).find(value => QUALITY_IDS[value] === quality) ?? 'Unique';
      if (data.quality2 === 11) qualityName = data.wear ? 'Strange' : `Strange ${qualityName}`;
      const path = [qualityName, stat[0], 'Tradable', uncraftable ? 'Non-Craftable' : 'Craftable'];
      if (stat[1] != null) path.push(stat[1]);
      return { href: `https://backpack.tf/stats/${path.map(encodeURIComponent).join('/')}` };
    }

    const params = new URLSearchParams();
    if (item.kit || item.fabricator) {
      const target = base.match(/^(.+)\s+Kit(?: Fabricator)?$/i);
      if (target) {
        params.set('item_type', 'target');
        base = target[1];
      }
    }
    if (data?.texture && base.toLowerCase().startsWith(`${data.texture.toLowerCase()} `)) {
      base = base.slice(data.texture.length + 1);
      params.set('texture_name', data.texture);
    }
    params.set('item', base);
    // Strange skins can use primary Strange quality or an elevated counter.
    params.set('quality', String(quality));
    if (data?.quality2 === 11 || (!data && item.elevated)) params.set('elevated', '11');
    if (data?.wear || item.wear) params.set('wear_tier', String(data?.wear || item.wear));
    if (uncraftable) params.set('craftable', '0');
    if (item.killstreak) params.set('killstreak_tier', String(item.killstreak));
    if (item.australium) params.set('australium', '1');
    if (data?.effect) params.set('particle', String(data.effect));
    return { href: `https://backpack.tf/classifieds?${params}`, search: true };
  }

  function buildMarketplaceTfLink(item, data) {
    if (data && (!item.unusual || data.effect)) {
      const sku = data.sku.split(';');
      if (data.uncraftable && !sku.includes('uncraftable')) {
        const modifier = sku.findIndex(part => /^(?:untradable|australium|kt-|festive|td-|od-|oq-)/.test(part));
        sku.splice(modifier === -1 ? sku.length : modifier, 0, 'uncraftable');
      }
      return { href: `https://marketplace.tf/items/tf2/${sku.join(';')}` };
    }
    const searchName = item.killstreak > 1
      ? item.name.replace(/\b(Professional|Specialized) Killstreak\b/, '$1')
      : item.name;
    const params = new URLSearchParams({ sterm: searchName });
    if (item.unusual) {
      // The Steam page pools effects, and Marketplace names them individually.
      params.set('sterm', item.wear ? `${item.base} (${WEAR_NAMES[item.wear - 1]})` : item.base);
      params.set('squality[]', String(data?.quality ?? item.quality));
      if (!data && item.wear) params.append('squality[]', '15');
      if (item.strange) params.set('sstrange', '1');
      if (item.killstreak) params.set('skillstreak', String(item.killstreak));
      if (item.australium) params.set('saustralium', '1');
    }
    return { href: `https://marketplace.tf/browse/tf2?${params}`, search: true };
  }

  function buildManncoStoreLink(item, data) {
    if (item.name === 'Mann Co. Supply Crate Key' && !(data?.uncraftable ?? item.uncraftable)) {
      return { href: 'https://mannco.store/item/1' };
    }
    if (!data || (item.unusual && !data.effectName)) {
      return { href: `https://mannco.store/tf2?${new URLSearchParams({ search: item.name })}`, search: true };
    }
    let name = item.name;
    if (data.effectName && name.startsWith(`${data.effectName} `)) {
      name = name.slice(data.effectName.length + 1);
      if (!/^Unusual\s/.test(name)) name = `Unusual ${name}`;
    }
    const slug = [data.uncraftable && 'uncraftable', data.effectName, name]
      .filter(Boolean).join(' ')
      .normalize('NFKD').replace(/[^a-zA-Z0-9\s-]/g, '').toLowerCase()
      .replace(/[\s-]+/g, '-').replace(/^-|-$/g, '');
    return { href: `https://mannco.store/item/440-${slug}` };
  }

  function extractTf2MarketHashName(pathname) {
    const match = pathname.match(/^\/market\/listings\/440\/([^/]+)(?:\/([^/]+))?\/?$/);
    if (!match) return null;
    // Steam grouped items use /market/listings/440/<group>/<bucket_hash_name>.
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
        background: rgba(23, 26, 33, 0.94);
        border: 1px solid #2e3b47;
        border-radius: 6px;
        padding: 6px 9px;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
      }
      .label {
        color: #8a96a3;
        font-weight: 500;
        margin-right: 4px;
        max-width: 200px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      a.link-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 9px;
        border-radius: 4px;
        background: #212a33;
        border: 1px solid #32404d;
        color: #c2cfd9;
        font-weight: 600;
        text-decoration: none;
        transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
        white-space: nowrap;
      }
      a.link-btn:hover {
        background: #2b3744;
        border-color: #4a5e70;
        color: #ffffff;
      }
      .bp { border-left: 2px solid #4c7ea3; }
      .mp { border-left: 2px solid #488a6e; }
      .mc { border-left: 2px solid #9e7740; }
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

  let lastRoute = null;

  function updateLink(anchor, name, { href, search }) {
    anchor.href = href;
    anchor.textContent = `${name}${search ? ' search' : ''} ↗`;
  }

  function renderLinks(item, data) {
    updateLink(linkBp, 'Backpack.tf', buildBackpackTfUrl(item, data));
    updateLink(linkMp, 'Marketplace.tf', buildMarketplaceTfLink(item, data));
    updateLink(linkMc, 'Mannco.store', buildManncoStoreLink(item, data));
  }

  function syncToUrl() {
    ensureMounted();
    const { pathname, search } = window.location;
    const hashName = extractTf2MarketHashName(pathname);
    if (!hashName) {
      host.style.display = 'none';
      lastRoute = null;
      return;
    }

    host.style.display = 'block';
    const filter = new URLSearchParams(search).get('filter')?.trim().replace(/^[★"\s]+|"$/g, '');
    if (lastRoute?.hashName === hashName && lastRoute.filter === filter) return;
    const route = { hashName, filter };
    lastRoute = route;

    itemLabel.textContent = hashName;
    itemLabel.title = hashName;
    const item = parseSteamName(hashName);
    renderLinks(item, null);
    resolveItem(item, filter).then(data => {
      // Results may arrive after Steam has switched to another item.
      if (data && lastRoute === route) renderLinks(item, data);
    });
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
