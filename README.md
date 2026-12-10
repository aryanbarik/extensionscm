# Steam Community Market Listings Exporter

Tampermonkey userscript to export all of your Steam Community Market listings to **JSON** or **CSV** with structured item properties (no default Steam description boilerplate). Fetches directly from Steam's `/market/mylistings` API so it works reliably after the Market UI overhaul.

## Install

1. Install Tampermonkey ([Chrome](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) · [Firefox](https://addons.mozilla.org/en-US/firefox/addon/tampermonkey/) · [Edge](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd)).
2. Click [**Install `scm-listings-exporter.user.js`**](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-listings-exporter.user.js) ([view source](https://github.com/aryanbarik/extensionscm/blob/main/scm-listings-exporter.user.js)).
3. Open [Steam Community Market](https://steamcommunity.com/market/) while signed in, click **SCM Export** in the bottom-right corner, and export as JSON or CSV.

## Exported Fields

| Category | Fields |
| --- | --- |
| **Listing & Price** | `listing_id`, `status`, `appid`, `asset_id`, `buyer_pays`, `you_receive`, `currency`, `created_at` |
| **Item** | `item_name`, `custom_name`, `item_kind`, `quality`, `grade`, `craftable` |
| **Killstreak** | `killstreak_tier`, `killstreaker`, `sheen`, `killstreak_combo` |
| **Skins / War Paints** | `skin_name`, `wear`, `applied_to` (`"War Paint"` if unapplied, or weapon name) |
| **Other TF2** | `unusual_effect`, `festivized`, `paint_color`, `spells`, `strange_parts` |
