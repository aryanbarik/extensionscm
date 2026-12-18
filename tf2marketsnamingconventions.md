# TF2 marketplace naming conventions

These formats describe TF2 (Steam app ID `440`). Each marketplace uses its own item identifier. Resolve the item and its variants before building a destination URL.

## Identify the item

- Start with Steam's decoded `market_hash_name` or structured economy data. Keep accents, apostrophes, punctuation, and wear intact for catalog lookup.
- Track the base item definition index, quality, elevated Strange quality, craftability, killstreak tier, Australium, Festivized, particle effect, texture, wear, crate series, recipe target, recipe output, and output quality separately. Some words are intrinsic to an item's name. `Strange Part: Scouts Killed` has Unique quality, and `Vintage Vintage Tyrolean` has base name `Vintage Tyrolean`. [Strange Part catalog example](https://marketplace.tf/items/tf2/6003;6) · [Vintage Tyrolean stats](https://backpack.tf/stats/Vintage/Vintage%20Tyrolean/Tradable/Craftable)
- Steam market listings can pool multiple unusual effects, sheens, killstreakers, paints, and craftability variants. Take explicit attributes from the selected item or an exact filter. Use a search for effect-pooled pages. The kit and unusualifier examples below use their usual non-craftable variant. [Steam unusual listing with a filter](https://steamcommunity.com/market/listings/440/Unusual%20Taunt%3A%20The%20High%20Five%21?filter=+Sakura+Blessings) · [Steam Sniper Rifle Kit listing](https://steamcommunity.com/market/listings/440/Professional%20Killstreak%20Sniper%20Rifle%20Kit)
- The Steam userscript looks up named items through the public PriceDB SKU service at `https://sku.pricedb.io/api/name/{encodedName}`. Its `/api/sku/{encodedSku}`, `/api/paintkit/{id}`, and `/api/effect/list` routes provide names, texture labels, and effect IDs. An omitted craftability flag in a name lookup can default to craftable. Prefer the selected asset's craftability when available. [PriceDB SKU service](https://docs.pricedb.io/docs/sku)

## URL formats

| Site | Item URL | Search URL |
| --- | --- | --- |
| Steam Community Market | `/market/listings/440/{encodedMarketHashName}`. For grouped routes with a named bucket, use `/market/listings/440/{group}/{encodedBucketHashName}`. | `/market/search?appid=440&q={query}` |
| Marketplace.tf | `/items/tf2/{sku}`, e.g. `6526;6;uncraftable;kt-3;td-201`. | `/browse/tf2?sterm={query}`. Use `squality[]` as needed, e.g. `5` for Unusual. |
| Backpack.tf | `/stats/{qualityName}/{encodedItem}/{tradeability}/{craftability}[/{priceIndex}]`, e.g. `/stats/Unique/Kit/Tradable/Non-Craftable/3-201`. | `/classifieds?item={baseItem}&quality={numericQuality}`. Useful filters include `particle`, `elevated`, `texture_name`, `wear_tier`, `killstreak_tier`, `australium`, and `craftable`. |
| Mannco.store | `/item/440-{slug}`. The main Mann Co. Supply Crate Key also has the short URL `/item/1`. | `/tf2?search={query}` |

The two cash-market search parameters have different names. [Marketplace.tf and Mannco.store search examples](https://forums.backpack.tf/topic/87990-in-search-of-price/) · [Marketplace.tf Unusual quality filter](https://www.reddit.com/r/tf2/comments/1j6glio/) · [Backpack.tf texture and wear filters](https://forums.backpack.tf/topic/79976-why-tf-is-searching-for-warpaint-so-hard/)

### Marketplace.tf SKU

The first two fields are the definition index and quality ID. Typical IDs include Unique `6`, Unusual `5`, Strange `11`, and Decorated Weapon `15`. Preserve a resolved Marketplace-compatible SKU in its existing field order. The examples below show how qualifiers combine.

| Item | SKU |
| --- | --- |
| Basic Killstreak Sniper Rifle Kit | [`6527;6;uncraftable;kt-1;td-201`](https://marketplace.tf/items/tf2/6527;6;uncraftable;kt-1;td-201) |
| Professional Killstreak Sniper Rifle Kit | [`6526;6;uncraftable;kt-3;td-201`](https://marketplace.tf/items/tf2/6526;6;uncraftable;kt-3;td-201) |
| Professional Killstreak Sniper Rifle Kit Fabricator | [`20003;6;kt-3;td-201;od-6526;oq-6`](https://marketplace.tf/items/tf2/20003;6;kt-3;td-201;od-6526;oq-6) |
| Strange Festivized Professional Killstreak Australium Sniper Rifle | [`201;11;australium;kt-3;festive`](https://marketplace.tf/items/tf2/201;11;australium;kt-3;festive) |
| Strange Spider Season War Paint (Factory New) | [`17269;11;w1;pk269`](https://marketplace.tf/items/tf2/17269;11;w1;pk269) |
| Isotope Polter-Guised Sniper Rifle (Field-Tested) | [`201;15;u702;w3;pk295`](https://marketplace.tf/items/tf2/201;15;u702;w3;pk295) |
| Burning Flames Team Captain | [`378;5;u13`](https://marketplace.tf/items/tf2/378;5;u13) |
| Taunt: The High Five! Unusualifier | [`9258;5;uncraftable;td-167`](https://marketplace.tf/items/tf2/9258;5;uncraftable;td-167) |
| Mann Co. Supply Crate Series #1 | [`5022;6;c1`](https://marketplace.tf/items/tf2/5022;6;c1) |

`kt-1`, `kt-2`, and `kt-3` are basic, specialized, and professional killstreaks. `td-` identifies the item the tool applies to. `od-` and `oq-` identify a recipe's output definition and quality. `u` adds the effect ID, `pk` adds the texture ID, `w` adds wear from 1 (Factory New) to 5 (Battle Scarred), and `c` adds the crate series. The `strange` token represents an elevated Strange quality.

### Backpack.tf stats and classifieds

- Put the quality label in the first path segment. For the next segment use the Backpack.tf item form, such as `Festivized Professional Killstreak Australium Sniper Rifle` or `Spider Season | War Paint (Factory New)`. Percent-encode each segment on its own. [Combined weapon variant](https://backpack.tf/stats/Strange/Festivized%20Professional%20Killstreak%20Australium%20Sniper%20Rifle/Tradable/Craftable) · [War Paint variant](https://backpack.tf/stats/Strange/Spider%20Season%20%7C%20War%20Paint%20%28Factory%20New%29/Tradable/Craftable)
- The last stats segment is an item-specific price index. Use `{tier}-{target}` for a `Kit`, `{output}-{outputQuality}-{target}` for a `Fabricator`, `{output}-{outputQuality}` for a targetless Chemistry Set, and the target for an `Unusualifier`. For an unusual effect or numbered crate, use the effect ID or series number. [Kit](https://backpack.tf/stats/Unique/Kit/Tradable/Non-Craftable/3-201) · [Fabricator](https://backpack.tf/stats/Unique/Fabricator/Tradable/Craftable/6526-6-201) · [Chemistry Set](https://backpack.tf/stats/Unique/Chemistry%20Set/Tradable/Craftable/228-14) · [Unusualifier](https://backpack.tf/stats/Unusual/Unusualifier/Tradable/Non-Craftable/167) · [Unusual effect](https://backpack.tf/stats/Unusual/Team%20Captain/Tradable/Craftable/13) · [Crate](https://backpack.tf/stats/Unique/Mann%20Co.%20Supply%20Crate/Tradable/Craftable/1)
- For a recipe-target search in classifieds, use the weapon name as `item`, `item_type=target`, and the appropriate `killstreak_tier`. This search can return both kits and fabricators. [Backpack.tf recipe-target example](https://forums.backpack.tf/topic/79895-price-estimate-on-this-professional-killstreak-sniper-rifle-kit/)

### Mannco.store slugs

Use the full item name with its variant words in Mannco order. Prefix the known non-craftable variant with `uncraftable` and put a known effect name before the quality and item name. Fold accents, drop punctuation (including apostrophes, colons, parentheses, and the unusual star), lowercase, and join words with hyphens. Keep wear and series words in the slug.

| Item | Item path |
| --- | --- |
| Non-craftable Professional Killstreak Sniper Rifle Kit | [`/item/440-uncraftable-professional-killstreak-sniper-rifle-kit`](https://mannco.store/item/440-uncraftable-professional-killstreak-sniper-rifle-kit) |
| Professional Killstreak Sniper Rifle Kit Fabricator | [`/item/440-professional-killstreak-sniper-rifle-kit-fabricator`](https://mannco.store/item/440-professional-killstreak-sniper-rifle-kit-fabricator) |
| Burning Flames Unusual Team Captain | [`/item/440-burning-flames-unusual-team-captain`](https://mannco.store/item/440-burning-flames-unusual-team-captain) |
| Uncraftable Shroud of Darkness Unusual Taunt: The High Five! | [`/item/440-uncraftable-shroud-of-darkness-unusual-taunt-the-high-five`](https://mannco.store/item/440-uncraftable-shroud-of-darkness-unusual-taunt-the-high-five) |
| Mann Co. Supply Crate Series #1 | [`/item/440-mann-co-supply-crate-series-1`](https://mannco.store/item/440-mann-co-supply-crate-series-1) |

When a site provides a canonical item URL in its own catalog, prefer it over generating a slug. A correctly formatted URL can still lead to an item the destination does not carry.
