'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../scm-tf2-market-links.user.js'), 'utf8');
const steamListing = name => '/market/listings/440/' + encodeURIComponent(name);
const settle = () => new Promise(resolve => setImmediate(resolve));

function openListing(pathname, responses, search = '') {
  const location = { pathname, search };
  const requests = [];
  const nodes = Object.fromEntries(['itemLabel', 'linkBp', 'linkMp', 'linkMc'].map(id => [id, {}]));
  const history = {
    pushState(_state, _title, url) {
      const next = new URL(url, 'https://steamcommunity.com');
      location.pathname = next.pathname;
      location.search = next.search;
    },
    replaceState() {},
  };
  const host = {
    style: {},
    attachShadow: () => ({ getElementById: id => nodes[id] }),
  };
  const document = {
    documentElement: { appendChild: element => { element.isConnected = true; } },
    getElementById: () => null,
    createElement: () => host,
  };
  vm.runInNewContext(script, {
    document, history, URLSearchParams,
    window: { location, addEventListener() {} },
    setInterval() {},
    GM_xmlhttpRequest(request) {
      const endpoint = decodeURIComponent(new URL(request.url).pathname.slice('/api/'.length));
      requests.push(endpoint);
      Promise.resolve(responses[endpoint]).then(data => {
        request.onload({
          status: data ? 200 : 404,
          response: data ? { success: true, data } : null,
        });
      });
    },
  });
  return { host, history, nodes, requests };
}

function sku(sku, options = {}) {
  const [defindex, quality] = sku.split(';').map(Number);
  return { sku, defindex, quality, craftable: true, ...options };
}

const variants = [
  {
    name: 'Professional Killstreak Sniper Rifle Kit',
    data: sku('6526;6;kt-3;td-201', { killstreak: 3, target: 201 }),
    marketplace: '6526;6;uncraftable;kt-3;td-201',
    backpack: 'Unique/Kit/Tradable/Non-Craftable/3-201',
    mannco: '440-uncraftable-professional-killstreak-sniper-rifle-kit',
  },
  {
    name: 'Specialized Killstreak Sniper Rifle Kit',
    data: sku('6523;6;kt-2;td-201', { killstreak: 2, target: 201 }),
    marketplace: '6523;6;uncraftable;kt-2;td-201',
    backpack: 'Unique/Kit/Tradable/Non-Craftable/2-201',
    mannco: '440-uncraftable-specialized-killstreak-sniper-rifle-kit',
  },
  {
    name: 'Killstreak Sniper Rifle Kit',
    data: sku('6527;6;kt-1;td-201', { killstreak: 1, target: 201 }),
    marketplace: '6527;6;uncraftable;kt-1;td-201',
    backpack: 'Unique/Kit/Tradable/Non-Craftable/1-201',
    mannco: '440-uncraftable-killstreak-sniper-rifle-kit',
  },
  {
    name: 'Professional Killstreak Sniper Rifle Kit Fabricator',
    data: sku('20003;6;kt-3;td-201;od-6526;oq-6', { killstreak: 3, target: 201, output: 6526, outputQuality: 6 }),
    marketplace: '20003;6;kt-3;td-201;od-6526;oq-6',
    backpack: 'Unique/Fabricator/Tradable/Craftable/6526-6-201',
    mannco: '440-professional-killstreak-sniper-rifle-kit-fabricator',
  },
  {
    name: 'Mann Co. Supply Crate Key',
    data: sku('5021;6'),
    marketplace: '5021;6',
    backpack: 'Unique/Mann%20Co.%20Supply%20Crate%20Key/Tradable/Craftable',
    mannco: '1',
  },
  {
    name: 'Mann Co. Supply Crate Series #1',
    data: sku('5022;6;c1', { crateseries: 1 }),
    marketplace: '5022;6;c1',
    backpack: 'Unique/Mann%20Co.%20Supply%20Crate/Tradable/Craftable/1',
    mannco: '440-mann-co-supply-crate-series-1',
  },
  {
    name: 'Unusual Taunt: The High Five! Unusualifier',
    data: sku('9258;5;td-167', { target: 167 }),
    marketplace: '9258;5;uncraftable;td-167',
    backpack: 'Unusual/Unusualifier/Tradable/Non-Craftable/167',
    mannco: '440-uncraftable-unusual-taunt-the-high-five-unusualifier',
  },
  {
    name: "Collector's Black Box Chemistry Set",
    data: sku('20006;6;od-228;oq-14', { output: 228, outputQuality: 14 }),
    marketplace: '20006;6;od-228;oq-14',
    backpack: 'Unique/Chemistry%20Set/Tradable/Craftable/228-14',
    mannco: '440-collectors-black-box-chemistry-set',
  },
  {
    name: 'Strange Spider Season War Paint (Factory New)',
    data: sku('17269;11;w1;pk269', { paintkit: 269, wear: 1 }),
    extra: { 'paintkit/269': { id: 269, name: 'Spider Season' } },
    marketplace: '17269;11;w1;pk269',
    backpack: 'Strange/Spider%20Season%20%7C%20War%20Paint%20(Factory%20New)/Tradable/Craftable',
    mannco: '440-strange-spider-season-war-paint-factory-new',
  },
  {
    name: 'Strange Festivized Professional Killstreak Potent Poison Sniper Rifle (Minimal Wear)',
    data: sku('201;11;w2;pk292;kt-3;festive', { paintkit: 292, wear: 2, killstreak: 3, festive: true }),
    extra: { 'paintkit/292': { id: 292, name: 'Potent Poison' } },
    marketplace: '201;11;w2;pk292;kt-3;festive',
    backpack: 'Strange/Festivized%20Professional%20Killstreak%20Potent%20Poison%20%7C%20Sniper%20Rifle%20(Minimal%20Wear)/Tradable/Craftable',
    mannco: '440-strange-festivized-professional-killstreak-potent-poison-sniper-rifle-minimal-wear',
  },
  {
    name: 'Strange Festivized Professional Killstreak Australium Sniper Rifle',
    data: sku('201;11;australium;kt-3;festive', { killstreak: 3, festive: true, australium: true }),
    marketplace: '201;11;australium;kt-3;festive',
    backpack: 'Strange/Festivized%20Professional%20Killstreak%20Australium%20Sniper%20Rifle/Tradable/Craftable',
    mannco: '440-strange-festivized-professional-killstreak-australium-sniper-rifle',
  },
  {
    name: 'Strange Part: Scouts Killed',
    data: sku('6003;6'),
    marketplace: '6003;6',
    backpack: 'Unique/Strange%20Part%3A%20Scouts%20Killed/Tradable/Craftable',
    mannco: '440-strange-part-scouts-killed',
  },
  {
    name: 'Australium Gold',
    data: sku('5037;6'),
    marketplace: '5037;6',
    backpack: 'Unique/Australium%20Gold/Tradable/Craftable',
    mannco: '440-australium-gold',
  },
];

for (const { name, data, extra, marketplace, backpack, mannco } of variants) {
  test(name, async () => {
    const { nodes } = openListing(steamListing(name), { ['name/' + name]: data, ...extra });
    await settle();
    assert.equal(nodes.linkMp.href, 'https://marketplace.tf/items/tf2/' + marketplace);
    assert.equal(nodes.linkBp.href, 'https://backpack.tf/stats/' + backpack);
    assert.equal(nodes.linkMc.href, 'https://mannco.store/item/' + mannco);
  });
}

test('an exact Steam Unusual effect filter selects the corresponding variant on every site', async () => {
  const { nodes, requests } = openListing(steamListing('Unusual Team Captain'), {
    'effect/list': [{ id: 13, name: 'Burning Flames' }],
    'name/Unusual Burning Flames Team Captain': sku('378;5;u13', { effect: 13 }),
    'sku/378;6': { name: 'The Team Captain' },
  }, '?filter=%22Burning+Flames%22');
  await settle();
  assert.deepEqual(requests, ['effect/list', 'name/Unusual Burning Flames Team Captain', 'sku/378;6']);
  assert.equal(nodes.linkMp.href, 'https://marketplace.tf/items/tf2/378;5;u13');
  assert.equal(nodes.linkBp.href, 'https://backpack.tf/stats/Unusual/Team%20Captain/Tradable/Craftable/13');
  assert.equal(nodes.linkMc.href, 'https://mannco.store/item/440-burning-flames-unusual-team-captain');
});

test('an Unusual pool links to searches and never picks a random listing effect', async () => {
  const { nodes, requests } = openListing(steamListing('Strange Unusual Team Captain'), {
    'effect/list': [{ id: 13, name: 'Burning Flames' }],
    'name/Strange Unusual Team Captain': sku('378;5;strange', { quality2: 11 }),
  }, '?filter=Unrecognized+effect');
  await settle();
  assert.deepEqual(requests, ['effect/list', 'name/Strange Unusual Team Captain', 'sku/378;6']);
  assert.equal(nodes.linkMp.href, 'https://marketplace.tf/browse/tf2?sterm=Team+Captain&squality%5B%5D=5&sstrange=1');
  assert.equal(nodes.linkBp.href, 'https://backpack.tf/classifieds?item=Team+Captain&quality=5&elevated=11');
  assert.equal(nodes.linkMc.href, 'https://mannco.store/tf2?search=Strange+Unusual+Team+Captain');
  assert.match(nodes.linkMp.textContent, /search/);
});

test('a grouped item uses the bucket hash and a missing SKU keeps site-specific searches', async () => {
  const { nodes, requests } = openListing(steamListing('Group') + '/New%20Item', {});
  await settle();
  assert.deepEqual(requests, ['name/New Item']);
  assert.equal(nodes.itemLabel.textContent, 'New Item');
  assert.equal(new URL(nodes.linkBp.href).searchParams.get('item'), 'New Item');
  assert.equal(nodes.linkMp.href, 'https://marketplace.tf/browse/tf2?sterm=New+Item');
  assert.equal(nodes.linkMc.href, 'https://mannco.store/tf2?search=New+Item');
});

test('the schema base name preserves quality words that are part of an item name', async () => {
  const name = 'Vintage Vintage Tyrolean';
  const { nodes } = openListing(steamListing(name), {
    ['name/' + name]: sku('101;3'),
    'sku/101;6': { name: 'The Vintage Tyrolean' },
  });
  await settle();
  assert.equal(nodes.linkBp.href, 'https://backpack.tf/stats/Vintage/Vintage%20Tyrolean/Tradable/Craftable');
  assert.equal(nodes.linkMc.href, 'https://mannco.store/item/440-vintage-vintage-tyrolean');
});

test('a late catalog lookup cannot overwrite links on the next Steam page', async () => {
  const kit = variants[0];
  let resolveKit;
  const { host, nodes, history } = openListing(steamListing(kit.name), {
    ['name/' + kit.name]: new Promise(resolve => { resolveKit = resolve; }),
    'name/Mann Co. Supply Crate Key': sku('5021;6'),
  });
  history.pushState(null, '', steamListing('Mann Co. Supply Crate Key'));
  await settle();
  resolveKit(kit.data);
  await settle();
  assert.equal(nodes.linkMp.href, 'https://marketplace.tf/items/tf2/5021;6');
  history.pushState(null, '', '/market/listings/730/Non-TF2%20Item');
  assert.equal(host.style.display, 'none');
});
