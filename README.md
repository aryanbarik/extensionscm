# Steam Community Market Toolkit

Tampermonkey userscripts built for the updated Steam Community Market (React/SSR UI & `/market/actions` API).

## Scripts

| Script | What it does | Install |
| --- | --- | --- |
| [**Listings Exporter**](https://github.com/aryanbarik/extensionscm/blob/main/scm-listings-exporter.user.js) | Exports all active/pending/on-hold sell listings (`/market/activelistings`) and buy orders (`/market/buyorders`) to **JSON** or **CSV** with structured TF2 properties (Killstreaker, Sheen, War Paint/Skin, Wear, Applied Weapon, Unusual Effect, Spells, etc.) and no default Steam boilerplate. | [**Install**](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-listings-exporter.user.js) |
| [**Key Price Normalizer**](https://github.com/aryanbarik/extensionscm/blob/main/scm-key-price-normalizer.user.js) | Appends live TF2 Mann Co. Supply Crate Key equivalents (e.g. `9.30 keys` or `9 keys 22.55 ref`) next to prices across the Steam Community Market, with an on-page toggle between decimal keys and keys + ref. | [**Install**](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-key-price-normalizer.user.js) |
| [**TF2 Market Quick Links**](https://github.com/aryanbarik/extensionscm/blob/main/scm-tf2-market-links.user.js) | Adds quick price-comparison links to **Backpack.tf**, **Marketplace.tf**, and **Mannco.store** on TF2 item pages (`/market/listings/440/...`). | [**Install**](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-tf2-market-links.user.js) |
| [**InstaBuy**](https://github.com/aryanbarik/extensionscm/blob/main/scm-instabuy.user.js) | Adds a 1-click **InstaBuy** button next to Steam Market Buy buttons using your saved Steam billing info (no checkout modal). | [**Install**](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-instabuy.user.js) |
| [**Killstreak Combo Badges**](https://github.com/aryanbarik/extensionscm/blob/main/scm-killstreak-badges.user.js) | Displays color-coded TF2 **Killstreaker** eye effects and **Sheens** directly on listing rows without clicking into them. | [**Install**](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-killstreak-badges.user.js) |
| [**Trade Offer Quick Accept**](https://github.com/aryanbarik/extensionscm/blob/main/scm-tradeoffer-quick-accept.user.js) | Adds an **Accept Offer** button directly on incoming Steam trade offers so you can accept without opening a popup window. | [**Install**](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-tradeoffer-quick-accept.user.js) |

Open [Steam Community Market](https://steamcommunity.com/market/) after installing any script above.

See the [TF2 marketplace naming conventions](tf2marketsnamingconventions.md) for the URL formats used by Quick Links.

## Listings Exporter Fields

| Category | Fields |
| --- | --- |
| **Listing & Price** | `listing_id`, `status`, `appid`, `asset_id`, `buyer_pays`, `you_receive`, `currency`, `created_at` |
| **Item** | `item_name`, `custom_name`, `item_kind`, `quality`, `grade`, `craftable` |
| **Killstreak** | `killstreak_tier`, `killstreaker`, `sheen`, `killstreak_combo` |
| **Skins / War Paints** | `skin_name`, `wear`, `applied_to` (`"War Paint"` if unapplied, or weapon name) |
| **Other TF2** | `unusual_effect`, `festivized`, `paint_color`, `spells`, `strange_parts` |
