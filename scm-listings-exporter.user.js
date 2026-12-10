// ==UserScript==
// @name         Steam Community Market Listings Exporter
// @namespace    https://steamcommunity.com/market
// @version      1.2.0
// @description  Export all your Steam Community Market sell listings and buy orders to JSON or CSV with clean TF2/item properties (Killstreaker, Sheen, War Paint/Skin, Wear, Applied Weapon, Unusual Effect, Spells, etc.). Shown on /market/activelistings and /market/buyorders.
// @author       Antigravity
// @match        https://steamcommunity.com/market*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // Prevent double injection
  if (document.getElementById('scm-exporter-host')) return;

  // =========================================================================
  // Constants & Lookup Tables
  // =========================================================================

  const CURRENCY_MAP = {
    1: 'USD',
    2: 'GBP',
    3: 'EUR',
    4: 'CHF',
    5: 'RUB',
    6: 'PLN',
    7: 'BRL',
    8: 'JPY',
    9: 'NOK',
    10: 'IDR',
    11: 'MYR',
    12: 'PHP',
    13: 'SGD',
    14: 'THB',
    15: 'VND',
    16: 'KRW',
    17: 'TRY',
    18: 'UAH',
    19: 'MXN',
    20: 'CAD',
    21: 'AUD',
    22: 'NZD',
    23: 'CNY',
    24: 'INR',
    25: 'CLP',
    26: 'PEN',
    27: 'COP',
    28: 'ZAR',
    29: 'HKD',
    30: 'TWD',
    31: 'SAR',
    32: 'AED',
    34: 'ARS',
    35: 'ILS',
    37: 'KZT',
    38: 'KWD',
    39: 'QAR',
    40: 'CRC',
    41: 'UYU',
  };

  const WEAR_REGEX = /\((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle[- ]Scarred)\)\s*$/i;

  const GRADE_PREFIX_REGEX = /^(?:(?:Strange|Unusual|Haunted|Vintage|Genuine|Collector's|Self-Made)\s+)*(Civilian|Freelance|Mercenary|Commando|Assassin|Elite)\s+Grade\s+/i;

  // Prefixes stripped from TF2 market_hash_name when isolating Skin / War Paint + Weapon
  const TF2_NAME_PREFIXES = [
    'Strange',
    'Unusual',
    'Vintage',
    'Genuine',
    'Haunted',
    "Collector's",
    'Self-Made',
    'Community',
    'Valve',
    'Professional Killstreak',
    'Specialized Killstreak',
    'Killstreak',
    'Festivized',
    'Australium',
    'The',
  ];

  // Known TF2 weapons that can have War Paints or Decorated Weapon skins applied.
  // Sorted longest-first at runtime for greedy suffix matching.
  const TF2_SKIN_WEAPONS = [
    "Scotsman's Skullcutter",
    'Stickybomb Launcher',
    'Disciplinary Action',
    'Quickiebomb Launcher',
    "Crusader's Crossbow",
    'Persian Persuader',
    'Grenade Launcher',
    'Reserve Shooter',
    'Rocket Launcher',
    'Family Business',
    'Bazaar Bargain',
    'Back Scratcher',
    'Rescue Ranger',
    'Flame Thrower',
    'Claidheamh Mòr',
    'Claidheamh Mor',
    'Loose Cannon',
    'Loch-n-Load',
    'Iron Bomber',
    'Brass Beast',
    'Sniper Rifle',
    'Holy Mackerel',
    'Panic Attack',
    'Half-Zatoichi',
    'Market Gardener',
    'Scattergun',
    'Soda Popper',
    'Shortstop',
    'Air Strike',
    'Black Box',
    'Scorch Shot',
    'Powerjack',
    'Degreaser',
    'Detonator',
    "Dragon's Fury",
    'Shahanshah',
    'Tomislav',
    'Minigun',
    'Medi Gun',
    'Amputator',
    'Ubersaw',
    'Übersaw',
    'Shotgun',
    'Revolver',
    'Ambassador',
    "L'Etranger",
    'Big Earner',
    'Shovel',
    'Wrench',
    'Pistol',
    'Winger',
    'Knife',
    'SMG',
    'Jag',
  ].sort((a, b) => b.length - a.length);

  // =========================================================================
  // Parsing Helpers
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

  function resolveCurrency(currencyId) {
    if (!currencyId) return '';
    const code = currencyId >= 2000 ? currencyId - 2000 : currencyId;
    return CURRENCY_MAP[code] || String(currencyId);
  }

  function centsToAmount(minorUnits) {
    if (typeof minorUnits !== 'number' || Number.isNaN(minorUnits)) return null;
    return Number((minorUnits / 100).toFixed(2));
  }

  function getTagValue(tags, categoryNames) {
    if (!Array.isArray(tags)) return '';
    const targets = categoryNames.map((c) => c.toLowerCase());
    for (const tag of tags) {
      const cat = (tag.category || '').toLowerCase();
      const catName = (tag.localized_category_name || tag.category_name || '').toLowerCase();
      if (targets.includes(cat) || targets.includes(catName)) {
        return tag.localized_tag_name || tag.name || '';
      }
    }
    return '';
  }

  function stripTf2Prefixes(name) {
    let result = name.trim();
    let changed = true;
    while (changed) {
      changed = false;
      for (const prefix of TF2_NAME_PREFIXES) {
        const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i');
        if (re.test(result)) {
          result = result.replace(re, '').trim();
          changed = true;
        }
      }
    }
    return result;
  }

  /**
   * Parse an individual listing + its merged asset into a clean structured object
   * containing only item properties (no default Steam boilerplate descriptions).
   */
  function parseListing(listing, mergedAsset, statusLabel) {
    const asset = mergedAsset || listing.asset || {};
    const appid = Number(asset.appid || 0);
    const marketHashName = asset.market_hash_name || listing.hash_name || asset.name || '';
    const displayName = asset.name || marketHashName;
    const itemType = asset.type || '';
    const tags = Array.isArray(asset.tags) ? asset.tags : [];

    // Flatten description lines with HTML stripped
    const rawDescriptions = Array.isArray(asset.descriptions) ? asset.descriptions : [];
    const descLines = [];
    for (const d of rawDescriptions) {
      if (!d || typeof d.value !== 'string') continue;
      const cleaned = stripHtml(d.value);
      for (const line of cleaned.split('\n')) {
        const trimmed = line.trim();
        if (trimmed) descLines.push(trimmed);
      }
    }

    // Pricing (Steam's new QueryMyListings returns numeric strings for price/steam_fee/publisher_fee)
    const receiveMinor =
      listing.price !== undefined && listing.price !== null && listing.price !== ''
        ? parseInt(listing.price, 10)
        : null;
    const steamFee = parseInt(listing.steam_fee || 0, 10) || 0;
    const publisherFee = parseInt(listing.publisher_fee || 0, 10) || 0;
    const feeMinor =
      listing.fee !== undefined && listing.fee !== null && listing.fee !== ''
        ? parseInt(listing.fee, 10)
        : steamFee + publisherFee;
    const buyerPaysMinor =
      receiveMinor !== null && !Number.isNaN(receiveMinor) ? receiveMinor + feeMinor : null;
    const currency = resolveCurrency(
      Number(listing.currencyid || listing.converted_currencyid || 0)
    );

    // Quality & Grade
    const quality = getTagValue(tags, ['quality']) || '';
    const gradeMatch = itemType.match(GRADE_PREFIX_REGEX);
    const grade = gradeMatch ? `${gradeMatch[1]} Grade` : getTagValue(tags, ['rarity', 'grade']);

    // Killstreak properties (Killstreaker eye effect + Sheen)
    let killstreaker = '';
    let sheen = '';
    let unusualEffect = '';
    let paintColor = '';
    let festivized = /\bFestivized\b/i.test(marketHashName);
    let craftable = true;
    const spells = [];
    const strangeParts = [];

    for (const line of descLines) {
      if (!killstreaker) {
        const m = line.match(/\bKillstreaker:\s*([^,\n()]+)/i);
        if (m) killstreaker = m[1].trim();
      }
      if (!sheen) {
        const m = line.match(/\bSheen:\s*([^,\n()]+)/i);
        if (m) sheen = m[1].trim();
      }
      if (!unusualEffect) {
        const m = line.match(/★?\s*Unusual Effect:\s*(.+)/i);
        if (m) unusualEffect = m[1].trim();
      }
      if (!paintColor) {
        const m = line.match(/^Paint Color:\s*(.+)/i);
        if (m) paintColor = m[1].trim();
      }
      if (/^Festivized$/i.test(line)) {
        festivized = true;
      }
      if (/Not Usable in Crafting/i.test(line)) {
        craftable = false;
      }
      const spellMatch = line.match(/^Halloween:\s*(.+?)\s*\(spell only active during event\)/i);
      if (spellMatch) {
        spells.push(spellMatch[1].trim());
      }
      const strangePartMatch = line.match(/^\(([^():]+:\s*\d[\d,]*)\)$/);
      if (strangePartMatch) {
        strangeParts.push(strangePartMatch[1].trim());
      }
    }

    // Determine Killstreak tier
    let killstreakTier = '';
    if (/\bProfessional Killstreak\b/i.test(marketHashName) || killstreaker) {
      killstreakTier = 'Professional';
    } else if (/\bSpecialized Killstreak\b/i.test(marketHashName) || sheen) {
      killstreakTier = 'Specialized';
    } else if (/\bKillstreak\b/i.test(marketHashName)) {
      killstreakTier = 'Basic';
    }

    const killstreakCombo =
      killstreaker && sheen ? `${killstreaker} / ${sheen}` : killstreaker || sheen || '';

    // Determine Skin / War Paint, Wear, and Applied To (Weapon vs "War Paint")
    let skinName = '';
    let wear = '';
    let appliedTo = '';

    const wearMatch = marketHashName.match(WEAR_REGEX);
    if (wearMatch) {
      wear = wearMatch[1];
    } else {
      const tagWear = getTagValue(tags, ['exterior', 'wear']);
      if (tagWear) wear = tagWear;
    }

    if (wear) {
      const nameWithoutWear = marketHashName.replace(WEAR_REGEX, '').trim();

      if (appid === 440) {
        // TF2 War Paint or Decorated Weapon
        const stripped = stripTf2Prefixes(nameWithoutWear);

        if (/\bWar Paint$/i.test(stripped)) {
          appliedTo = 'War Paint';
          skinName = stripped.replace(/\s*War Paint$/i, '').trim();
        } else {
          // 1. Try extracting the weapon name from asset.type (e.g. "Mercenary Grade Rocket Launcher")
          let detectedWeapon = '';
          if (gradeMatch) {
            const typeWeapon = itemType.replace(GRADE_PREFIX_REGEX, '').trim();
            if (typeWeapon && !/^War Paint$/i.test(typeWeapon)) {
              const suffixRe = new RegExp(
                `\\s+${typeWeapon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
                'i'
              );
              if (suffixRe.test(stripped)) {
                detectedWeapon = typeWeapon;
              }
            }
          }

          // 2. Fallback to known TF2 War Paint weapon suffixes
          if (!detectedWeapon) {
            for (const w of TF2_SKIN_WEAPONS) {
              const suffixRe = new RegExp(
                `\\s+${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
                'i'
              );
              if (suffixRe.test(stripped)) {
                detectedWeapon = w;
                break;
              }
            }
          }

          if (detectedWeapon) {
            appliedTo = detectedWeapon;
            const suffixRe = new RegExp(
              `\\s+${detectedWeapon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
              'i'
            );
            skinName = stripped.replace(suffixRe, '').trim();
          } else {
            // Could not cleanly separate weapon; keep full stripped name as skinName
            skinName = stripped;
          }
        }
      } else if (nameWithoutWear.includes(' | ')) {
        // CS2 / other games using "Weapon | Skin (Wear)" format
        const [weaponPart, ...rest] = nameWithoutWear.split(' | ');
        appliedTo = weaponPart.replace(/^★\s*/, '').replace(/^StatTrak™\s*/, '').replace(/^Souvenir\s*/, '').trim();
        skinName = rest.join(' | ').trim();
      }
    }

    // Kit / Fabricator target item helper (for TF2 Killstreak Kits & Fabricators)
    let itemKind = '';
    if (/\bKit Fabricator\b/i.test(marketHashName)) {
      itemKind = 'Killstreak Kit Fabricator';
    } else if (/\bKillstreak\b.*\bKit$/i.test(marketHashName)) {
      itemKind = 'Killstreak Kit';
    } else if (appliedTo === 'War Paint') {
      itemKind = 'War Paint';
    } else if (skinName && appliedTo) {
      itemKind = 'Decorated Weapon';
    } else if (appid === 440) {
      itemKind = getTagValue(tags, ['type']) || '';
    }

    // Custom renamed item check (TF2 wraps renamed items in ''Name'' or ""Name"")
    let customName = '';
    if (displayName && displayName !== marketHashName && /^['"]{2}.+['"]{2}$/.test(displayName)) {
      customName = displayName.slice(2, -2);
    }

    const timeCreatedNum = Number(listing.time_created || 0);
    const timeCreated =
      timeCreatedNum > 0 ? new Date(timeCreatedNum * 1000).toISOString() : '';

    return {
      listing_id: String(listing.listingid || ''),
      status: statusLabel,
      appid,
      asset_id: String(asset.id || asset.assetid || listing.assetid || ''),
      item_name: marketHashName,
      custom_name: customName,
      item_kind: itemKind,
      quality,
      grade,
      buyer_pays: centsToAmount(buyerPaysMinor),
      you_receive: centsToAmount(receiveMinor),
      currency,
      killstreak_tier: killstreakTier,
      killstreaker,
      sheen,
      killstreak_combo: killstreakCombo,
      skin_name: skinName,
      wear,
      applied_to: appliedTo,
      unusual_effect: unusualEffect,
      festivized,
      paint_color: paintColor,
      spells,
      strange_parts: strangeParts,
      craftable,
      created_at: timeCreated,
    };
  }

  function parseBuyOrder(entry) {
    const order = (entry && entry.order) || entry || {};
    const desc = (entry && entry.description) || {};
    const parsedItem = parseListing(
      {
        listingid: order.buy_orderid,
        price: order.price,
        fee: 0,
        currencyid: order.wallet_currency,
      },
      desc,
      'buy_order'
    );

    const quantity = parseInt(order.quantity || 0, 10) || 0;
    const quantityRemaining = parseInt(order.quantity_remaining || 0, 10) || 0;
    const quantityPurchased = Math.max(0, quantity - quantityRemaining);
    const bidPrice = centsToAmount(
      order.price !== undefined && order.price !== null && order.price !== ''
        ? parseInt(order.price, 10)
        : null
    );
    const totalRemainingValue =
      bidPrice !== null ? Number((bidPrice * quantityRemaining).toFixed(2)) : null;

    return {
      buy_order_id: String(order.buy_orderid || ''),
      appid: parsedItem.appid,
      item_name: parsedItem.item_name,
      item_kind: parsedItem.item_kind,
      quality: parsedItem.quality,
      grade: parsedItem.grade,
      bid_price: bidPrice,
      currency: resolveCurrency(Number(order.wallet_currency || 0)),
      quantity,
      quantity_remaining: quantityRemaining,
      quantity_purchased: quantityPurchased,
      total_remaining_value: totalRemainingValue,
      killstreak_tier: parsedItem.killstreak_tier,
      skin_name: parsedItem.skin_name,
      wear: parsedItem.wear,
      applied_to: parsedItem.applied_to,
      festivized: parsedItem.festivized,
    };
  }

  function mergeQueryItemAsset(entry) {
    const listingAsset = (entry && entry.listing && entry.listing.asset) || {};
    const description = (entry && entry.description) || {};
    const merged = { ...listingAsset, ...description };
    if (!merged.id && (listingAsset.id || listingAsset.assetid)) {
      merged.id = listingAsset.id || listingAsset.assetid;
    }
    if ((!merged.descriptions || merged.descriptions.length === 0) && listingAsset.descriptions) {
      merged.descriptions = listingAsset.descriptions;
    }
    if ((!merged.tags || merged.tags.length === 0) && listingAsset.tags) {
      merged.tags = listingAsset.tags;
    }
    return merged;
  }

  // =========================================================================
  // Steam Market API Fetcher (/market/actions?q=QueryMyListings)
  // =========================================================================

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function fetchListingsPage(start, count, category, signal) {
    const url = new URL('/market/actions', window.location.origin);
    url.searchParams.set('q', 'QueryMyListings');
    url.searchParams.set('qp', JSON.stringify([start, count, { category, bGetAllData: true }]));

    let attempt = 0;
    const maxAttempts = 4;

    while (attempt < maxAttempts) {
      attempt++;
      const resp = await fetch(url.toString(), {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'x-valve-request-type': 'queryAction',
        },
        signal,
      });

      if (resp.status === 429) {
        const waitMs = 3000 * attempt;
        if (attempt >= maxAttempts) {
          throw new Error('Steam rate-limited requests (HTTP 429). Wait a minute and try again.');
        }
        await sleep(waitMs);
        continue;
      }

      if (resp.status === 401) {
        throw new Error('Steam returned HTTP 401 (Not logged in). Please sign in to Steam and refresh.');
      }

      if (!resp.ok) {
        throw new Error(`Steam API returned HTTP ${resp.status} for QueryMyListings (${category}).`);
      }

      const payload = await resp.json();
      const data = payload && payload.data;
      if (!data || (data.eResult !== undefined && data.eResult !== 1)) {
        const code = data ? data.eResult : 'unknown';
        throw new Error(`Steam QueryMyListings failed (eResult=${code}). Please refresh and try again.`);
      }
      return data;
    }
  }

  async function fetchAllListings({ includeConfirm, includeOnHold, onProgress, signal }) {
    const pageSize = 50;
    const categories = [{ key: 'active', label: 'active' }];
    if (includeConfirm) categories.push({ key: 'pendingconfirmation', label: 'awaiting_confirmation' });
    if (includeOnHold) categories.push({ key: 'onhold', label: 'on_hold' });

    const results = [];
    const seenIds = new Set();

    for (const cat of categories) {
      let start = 0;
      let totalCount = null;

      while (true) {
        if (signal && signal.aborted) {
          throw new Error('Export cancelled.');
        }

        const page = await fetchListingsPage(start, pageSize, cat.key, signal);
        if (totalCount === null) {
          totalCount = Number(page.cTotal || 0);
        }

        const items = Array.isArray(page.rgItems) ? page.rgItems : [];
        for (const entry of items) {
          const listing = (entry && entry.listing) || entry || {};
          const id = String(listing.listingid || '');
          if (id && seenIds.has(id)) continue;
          if (id) seenIds.add(id);
          results.push(parseListing(listing, mergeQueryItemAsset(entry), cat.label));
        }

        start += items.length;

        if (onProgress) {
          onProgress({
            category: cat.label,
            fetched: Math.min(start, totalCount || start),
            total: totalCount || start,
            totalCollected: results.length,
          });
        }

        if (items.length === 0 || (totalCount !== null && start >= totalCount)) {
          break;
        }

        // Gentle delay between pages to avoid HTTP 429
        await sleep(350);
      }
    }

    return results;
  }

  async function fetchBuyOrdersPage(start, count, signal) {
    const url = new URL('/market/actions', window.location.origin);
    url.searchParams.set('q', 'QueryMyBuyOrders');
    url.searchParams.set('qp', JSON.stringify([start, count, true]));

    let attempt = 0;
    const maxAttempts = 4;

    while (attempt < maxAttempts) {
      attempt++;
      const resp = await fetch(url.toString(), {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'x-valve-request-type': 'queryAction',
        },
        signal,
      });

      if (resp.status === 429) {
        const waitMs = 3000 * attempt;
        if (attempt >= maxAttempts) {
          throw new Error('Steam rate-limited requests (HTTP 429). Wait a minute and try again.');
        }
        await sleep(waitMs);
        continue;
      }

      if (resp.status === 401) {
        throw new Error('Steam returned HTTP 401 (Not logged in). Please sign in to Steam and refresh.');
      }

      if (!resp.ok) {
        throw new Error(`Steam API returned HTTP ${resp.status} for QueryMyBuyOrders.`);
      }

      const payload = await resp.json();
      const data = payload && payload.data;
      if (!data || (data.eResult !== undefined && data.eResult !== 1)) {
        const code = data ? data.eResult : 'unknown';
        throw new Error(`Steam QueryMyBuyOrders failed (eResult=${code}). Please refresh and try again.`);
      }
      return data;
    }
  }

  async function fetchAllBuyOrders({ onProgress, signal }) {
    const pageSize = 50;
    let start = 0;
    let totalCount = null;
    const results = [];
    const seenIds = new Set();

    while (true) {
      if (signal && signal.aborted) {
        throw new Error('Export cancelled.');
      }

      const page = await fetchBuyOrdersPage(start, pageSize, signal);
      if (totalCount === null) {
        totalCount = Number(page.cTotal || 0);
      }

      const items = Array.isArray(page.rgItems) ? page.rgItems : [];
      for (const entry of items) {
        const order = (entry && entry.order) || entry || {};
        const id = String(order.buy_orderid || '');
        if (id && seenIds.has(id)) continue;
        if (id) seenIds.add(id);
        results.push(parseBuyOrder(entry));
      }

      start += items.length;

      if (onProgress) {
        onProgress({
          category: 'buy orders',
          fetched: Math.min(start, totalCount || start),
          total: totalCount || start,
          totalCollected: results.length,
        });
      }

      if (items.length === 0 || (totalCount !== null && start >= totalCount)) {
        break;
      }

      await sleep(350);
    }

    return results;
  }

  // =========================================================================
  // Export Formatters (JSON & CSV)
  // =========================================================================

  const CSV_COLUMNS = [
    'listing_id',
    'status',
    'appid',
    'asset_id',
    'item_name',
    'custom_name',
    'item_kind',
    'quality',
    'grade',
    'buyer_pays',
    'you_receive',
    'currency',
    'killstreak_tier',
    'killstreaker',
    'sheen',
    'killstreak_combo',
    'skin_name',
    'wear',
    'applied_to',
    'unusual_effect',
    'festivized',
    'paint_color',
    'spells',
    'strange_parts',
    'craftable',
    'created_at',
  ];

  const BUY_ORDER_CSV_COLUMNS = [
    'buy_order_id',
    'appid',
    'item_name',
    'item_kind',
    'quality',
    'grade',
    'bid_price',
    'currency',
    'quantity',
    'quantity_remaining',
    'quantity_purchased',
    'total_remaining_value',
    'killstreak_tier',
    'skin_name',
    'wear',
    'applied_to',
    'festivized',
  ];

  function csvEscape(value) {
    if (value === null || value === undefined) return '';
    const str = Array.isArray(value) ? value.join('; ') : String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function toCSV(items, columns = CSV_COLUMNS) {
    const lines = [columns.join(',')];
    for (const item of items) {
      const row = columns.map((col) => csvEscape(item[col]));
      lines.push(row.join(','));
    }
    return lines.join('\r\n');
  }

  function toCleanJSON(items, mode = 'listings') {
    const payload = {
      exported_at: new Date().toISOString(),
      type: mode,
      total: items.length,
    };
    payload[mode === 'buyorders' ? 'buy_orders' : 'listings'] = items;
    return JSON.stringify(payload, null, 2);
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function timestampSlug() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  // =========================================================================
  // Floating Shadow DOM UI (Only visible on /market/activelistings & /market/buyorders)
  // =========================================================================

  let cachedSellListings = null;
  let cachedBuyOrders = null;
  let activeMode = 'listings'; // 'listings' | 'buyorders'
  let activeAbortController = null;

  function detectRouteMode(pathname) {
    if (/^\/market\/activelistings(?:\/|$)/i.test(pathname)) return 'listings';
    if (/^\/market\/buyorders(?:\/|$)/i.test(pathname)) return 'buyorders';
    return null;
  }

  function createUI() {
    const host = document.createElement('div');
    host.id = 'scm-exporter-host';
    host.style.position = 'fixed';
    host.style.bottom = '20px';
    host.style.right = '20px';
    host.style.zIndex = '999999';
    host.style.display = 'none';

    function ensureMounted() {
      const target = document.documentElement || document.body;
      if (target && !host.isConnected) {
        target.appendChild(host);
      }
    }
    ensureMounted();

    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
      <style>
        :host {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, sans-serif;
          color: #c7d5e0;
          font-size: 13px;
        }
        * { box-sizing: border-box; }
        .fab {
          background: linear-gradient(135deg, #2a475e 0%, #1b2838 100%);
          color: #66c0f4;
          border: 1px solid #4c6b82;
          border-radius: 22px;
          padding: 9px 16px;
          font-weight: 600;
          font-size: 13px;
          cursor: pointer;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
          display: flex;
          align-items: center;
          gap: 8px;
          transition: transform 0.12s ease, border-color 0.12s ease, background 0.12s ease;
        }
        .fab:hover {
          border-color: #66c0f4;
          transform: translateY(-1px);
          color: #ffffff;
        }
        .panel {
          width: 340px;
          background: #1b2838;
          border: 1px solid #3c5a72;
          border-radius: 8px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65);
          overflow: hidden;
          display: none;
        }
        .panel.open { display: block; }
        .header {
          background: #171a21;
          padding: 11px 14px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 1px solid #2a475e;
        }
        .title {
          font-weight: 700;
          font-size: 14px;
          color: #ffffff;
        }
        .close-btn {
          background: transparent;
          border: none;
          color: #8f98a0;
          font-size: 18px;
          line-height: 1;
          cursor: pointer;
          padding: 0 4px;
        }
        .close-btn:hover { color: #ffffff; }
        .tabs {
          display: grid;
          grid-template-columns: 1fr 1fr;
          background: #14202e;
          border-bottom: 1px solid #2a475e;
        }
        .tab-btn {
          background: transparent;
          border: none;
          border-bottom: 2px solid transparent;
          color: #8f98a0;
          padding: 9px 10px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: color 0.12s ease, border-color 0.12s ease, background 0.12s ease;
        }
        .tab-btn:hover { color: #ffffff; }
        .tab-btn.active {
          color: #66c0f4;
          border-bottom-color: #66c0f4;
          background: rgba(102, 192, 244, 0.08);
        }
        .body {
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .options {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .options.hidden { display: none; }
        label.opt {
          display: flex;
          align-items: center;
          gap: 8px;
          cursor: pointer;
          color: #c7d5e0;
          font-size: 12px;
        }
        label.opt input {
          accent-color: #66c0f4;
          margin: 0;
        }
        .btn-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }
        button.action {
          background: #2a475e;
          color: #66c0f4;
          border: 1px solid #3c5a72;
          border-radius: 4px;
          padding: 8px 10px;
          font-weight: 600;
          font-size: 12px;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }
        button.action:hover:not(:disabled) {
          background: #66c0f4;
          color: #171a21;
        }
        button.action.primary {
          background: #5c7e10;
          color: #d2efa9;
          border-color: #7ea64b;
        }
        button.action.primary:hover:not(:disabled) {
          background: #7ea64b;
          color: #ffffff;
        }
        button.action.danger {
          background: #6e2626;
          color: #ffb8b8;
          border-color: #9e3a3a;
        }
        button.action:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .progress-wrap {
          display: none;
          flex-direction: column;
          gap: 6px;
        }
        .progress-wrap.visible { display: flex; }
        .bar-bg {
          width: 100%;
          height: 7px;
          background: #0e1620;
          border-radius: 4px;
          overflow: hidden;
        }
        .bar-fill {
          height: 100%;
          width: 0%;
          background: #66c0f4;
          transition: width 0.2s ease;
        }
        .status {
          font-size: 12px;
          color: #8f98a0;
          word-break: break-word;
        }
        .status.error { color: #ff7b7b; }
        .status.ok { color: #a4d007; }
        .summary {
          background: #14202e;
          border: 1px solid #2a475e;
          border-radius: 4px;
          padding: 9px 10px;
          font-size: 12px;
          display: none;
          flex-direction: column;
          gap: 4px;
        }
        .summary.visible { display: flex; }
        .summary-row {
          display: flex;
          justify-content: space-between;
        }
        .summary-val {
          color: #ffffff;
          font-weight: 600;
        }
      </style>

      <button class="fab" id="fabBtn" title="Export Steam Community Market Listings">
        <span>⬇</span><span>SCM Export</span>
      </button>

      <div class="panel" id="panel">
        <div class="header">
          <div class="title">SCM Exporter</div>
          <button class="close-btn" id="closeBtn" title="Close">&times;</button>
        </div>
        <div class="tabs">
          <button class="tab-btn active" id="tabListings">Sell Listings</button>
          <button class="tab-btn" id="tabBuyOrders">Buy Orders</button>
        </div>
        <div class="body">
          <div class="options" id="sellOptions">
            <label class="opt">
              <input type="checkbox" id="optConfirm" checked />
              Include awaiting confirmation
            </label>
            <label class="opt">
              <input type="checkbox" id="optHold" checked />
              Include on hold
            </label>
          </div>

          <div class="btn-row">
            <button class="action primary" id="btnJson">Export JSON</button>
            <button class="action primary" id="btnCsv">Export CSV</button>
          </div>

          <div class="btn-row">
            <button class="action" id="btnCopy" disabled>Copy JSON</button>
            <button class="action" id="btnRefresh">Refresh Data</button>
          </div>

          <div class="progress-wrap" id="progressWrap">
            <div class="bar-bg"><div class="bar-fill" id="barFill"></div></div>
            <button class="action danger" id="btnCancel">Cancel</button>
          </div>

          <div class="status" id="statusText">Ready. Click Export JSON or CSV to fetch all listings.</div>

          <div class="summary" id="summaryBox"></div>
        </div>
      </div>
    `;

    const fabBtn = shadow.getElementById('fabBtn');
    const panel = shadow.getElementById('panel');
    const closeBtn = shadow.getElementById('closeBtn');
    const tabListings = shadow.getElementById('tabListings');
    const tabBuyOrders = shadow.getElementById('tabBuyOrders');
    const sellOptions = shadow.getElementById('sellOptions');
    const optConfirm = shadow.getElementById('optConfirm');
    const optHold = shadow.getElementById('optHold');
    const btnJson = shadow.getElementById('btnJson');
    const btnCsv = shadow.getElementById('btnCsv');
    const btnCopy = shadow.getElementById('btnCopy');
    const btnRefresh = shadow.getElementById('btnRefresh');
    const btnCancel = shadow.getElementById('btnCancel');
    const progressWrap = shadow.getElementById('progressWrap');
    const barFill = shadow.getElementById('barFill');
    const statusText = shadow.getElementById('statusText');
    const summaryBox = shadow.getElementById('summaryBox');

    function currentCache() {
      return activeMode === 'buyorders' ? cachedBuyOrders : cachedSellListings;
    }

    function setOpen(isOpen) {
      if (isOpen) {
        ensureMounted();
        host.style.display = 'block';
      }
      panel.classList.toggle('open', isOpen);
      fabBtn.style.display = isOpen ? 'none' : 'flex';
    }

    function setMode(mode) {
      activeMode = mode === 'buyorders' ? 'buyorders' : 'listings';
      tabListings.classList.toggle('active', activeMode === 'listings');
      tabBuyOrders.classList.toggle('active', activeMode === 'buyorders');
      sellOptions.classList.toggle('hidden', activeMode !== 'listings');
      btnCopy.disabled = !currentCache();
      renderSummary(currentCache());
      if (!activeAbortController) {
        const label = activeMode === 'buyorders' ? 'buy orders' : 'sell listings';
        const cached = currentCache();
        setStatus(
          cached
            ? `Loaded ${cached.length} ${label}.`
            : `Ready. Click Export JSON or CSV to fetch all ${label}.`,
          cached ? 'ok' : ''
        );
      }
    }

    function setStatus(msg, kind = '') {
      statusText.textContent = msg;
      statusText.className = 'status' + (kind ? ` ${kind}` : '');
    }

    function setBusy(busy) {
      btnJson.disabled = busy;
      btnCsv.disabled = busy;
      btnRefresh.disabled = busy;
      tabListings.disabled = busy;
      tabBuyOrders.disabled = busy;
      btnCopy.disabled = busy || !currentCache();
      progressWrap.classList.toggle('visible', busy);
    }

    function renderSummary(items) {
      if (!items) {
        summaryBox.classList.remove('visible');
        return;
      }

      if (activeMode === 'buyorders') {
        const totalQty = items.reduce((acc, i) => acc + (i.quantity_remaining || 0), 0);
        const totalVal = items.reduce((acc, i) => acc + (i.total_remaining_value || 0), 0);
        const currency = (items.find((i) => i.currency) || {}).currency || '';
        summaryBox.innerHTML = `
          <div class="summary-row"><span>Total buy orders</span><span class="summary-val">${items.length}</span></div>
          <div class="summary-row"><span>Remaining quantity</span><span class="summary-val">${totalQty}</span></div>
          <div class="summary-row"><span>Total order value</span><span class="summary-val">${totalVal.toFixed(2)} ${currency}</span></div>
        `;
      } else {
        const proKs = items.filter((i) => i.killstreak_tier === 'Professional').length;
        const skins = items.filter((i) => i.skin_name).length;
        const totalReceive = items.reduce((acc, i) => acc + (i.you_receive || 0), 0);
        const currency = (items.find((i) => i.currency) || {}).currency || '';
        summaryBox.innerHTML = `
          <div class="summary-row"><span>Total listings</span><span class="summary-val">${items.length}</span></div>
          <div class="summary-row"><span>Pro Killstreak items</span><span class="summary-val">${proKs}</span></div>
          <div class="summary-row"><span>Skins / War Paints</span><span class="summary-val">${skins}</span></div>
          <div class="summary-row"><span>Total you receive</span><span class="summary-val">${totalReceive.toFixed(2)} ${currency}</span></div>
        `;
      }
      summaryBox.classList.add('visible');
    }

    async function ensureFetched(forceRefresh = false) {
      const existing = currentCache();
      if (existing && !forceRefresh) {
        return existing;
      }

      activeAbortController = new AbortController();
      setBusy(true);
      barFill.style.width = '0%';
      const isBuyOrders = activeMode === 'buyorders';
      setStatus(`Fetching ${isBuyOrders ? 'buy orders' : 'sell listings'} from Steam...`);

      try {
        const onProgress = ({ category, fetched, total, totalCollected }) => {
          const pct = total > 0 ? Math.min(100, Math.round((fetched / total) * 100)) : 100;
          barFill.style.width = `${pct}%`;
          setStatus(`Fetched ${fetched} / ${total} ${category} (${totalCollected} total)...`);
        };

        const items = isBuyOrders
          ? await fetchAllBuyOrders({ signal: activeAbortController.signal, onProgress })
          : await fetchAllListings({
              includeConfirm: optConfirm.checked,
              includeOnHold: optHold.checked,
              signal: activeAbortController.signal,
              onProgress,
            });

        if (isBuyOrders) cachedBuyOrders = items;
        else cachedSellListings = items;

        barFill.style.width = '100%';
        renderSummary(items);
        setStatus(`Loaded ${items.length} ${isBuyOrders ? 'buy orders' : 'listings'}.`, 'ok');
        return items;
      } catch (err) {
        setStatus(err.message || String(err), 'error');
        throw err;
      } finally {
        activeAbortController = null;
        setBusy(false);
      }
    }

    async function handleExport(format, forcedMode = null) {
      if (forcedMode) setMode(forcedMode);
      setOpen(true);
      try {
        const items = await ensureFetched(false);
        const slug = timestampSlug();
        const isBuyOrders = activeMode === 'buyorders';
        const prefix = isBuyOrders ? 'scm-buyorders' : 'scm-listings';
        if (format === 'json') {
          downloadFile(
            toCleanJSON(items, activeMode),
            `${prefix}_${slug}.json`,
            'application/json;charset=utf-8'
          );
          setStatus(`Exported ${items.length} ${isBuyOrders ? 'buy orders' : 'listings'} to JSON.`, 'ok');
        } else {
          const cols = isBuyOrders ? BUY_ORDER_CSV_COLUMNS : CSV_COLUMNS;
          downloadFile(toCSV(items, cols), `${prefix}_${slug}.csv`, 'text/csv;charset=utf-8');
          setStatus(`Exported ${items.length} ${isBuyOrders ? 'buy orders' : 'listings'} to CSV.`, 'ok');
        }
      } catch (_) {
        // Error already displayed in status
      }
    }

    fabBtn.addEventListener('click', () => setOpen(true));
    closeBtn.addEventListener('click', () => {
      setOpen(false);
      if (!detectRouteMode(window.location.pathname)) {
        host.style.display = 'none';
      }
    });
    tabListings.addEventListener('click', () => setMode('listings'));
    tabBuyOrders.addEventListener('click', () => setMode('buyorders'));
    btnJson.addEventListener('click', () => handleExport('json'));
    btnCsv.addEventListener('click', () => handleExport('csv'));
    btnRefresh.addEventListener('click', () => {
      ensureFetched(true).catch(() => {});
    });
    btnCancel.addEventListener('click', () => {
      if (activeAbortController) activeAbortController.abort();
    });
    btnCopy.addEventListener('click', async () => {
      const items = currentCache();
      if (!items) return;
      try {
        await navigator.clipboard.writeText(toCleanJSON(items, activeMode));
        setStatus(`Copied ${items.length} items JSON to clipboard.`, 'ok');
      } catch (err) {
        setStatus(`Clipboard copy failed: ${err.message}`, 'error');
      }
    });

    // Invalidate sell listings cache if filter checkboxes change
    optConfirm.addEventListener('change', () => {
      cachedSellListings = null;
      if (activeMode === 'listings') btnCopy.disabled = true;
    });
    optHold.addEventListener('change', () => {
      cachedSellListings = null;
      if (activeMode === 'listings') btnCopy.disabled = true;
    });

    // Show floating button only on /market/activelistings and /market/buyorders (SPA-aware)
    let lastRouteMode = undefined;
    function syncToRoute() {
      ensureMounted();
      const routeMode = detectRouteMode(window.location.pathname);
      if (routeMode) {
        host.style.display = 'block';
        if (routeMode !== lastRouteMode) {
          lastRouteMode = routeMode;
          setMode(routeMode);
        }
      } else {
        lastRouteMode = null;
        if (!panel.classList.contains('open')) {
          host.style.display = 'none';
        }
      }
    }

    const origPushState = history.pushState;
    history.pushState = function (...args) {
      const res = origPushState.apply(this, args);
      syncToRoute();
      return res;
    };
    const origReplaceState = history.replaceState;
    history.replaceState = function (...args) {
      const res = origReplaceState.apply(this, args);
      syncToRoute();
      return res;
    };
    window.addEventListener('popstate', syncToRoute);
    setInterval(syncToRoute, 1000);
    syncToRoute();

    // Tampermonkey menu shortcuts
    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('Open SCM Exporter', () => setOpen(true));
      GM_registerMenuCommand('Export Sell Listings (JSON)', () => handleExport('json', 'listings'));
      GM_registerMenuCommand('Export Sell Listings (CSV)', () => handleExport('csv', 'listings'));
      GM_registerMenuCommand('Export Buy Orders (JSON)', () => handleExport('json', 'buyorders'));
      GM_registerMenuCommand('Export Buy Orders (CSV)', () => handleExport('csv', 'buyorders'));
    }
  }

  createUI();
})();
