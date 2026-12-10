# Steam Community Market Listings Exporter

A Tampermonkey userscript to export all of your [Steam Community Market](https://steamcommunity.com/market/) listings to **JSON** or **CSV** with clean, structured item properties (built to work reliably after the Steam Community Market UI overhaul).

## Quick Links

- **One-Click Install (Tampermonkey):** [Install `scm-listings-exporter.user.js`](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-listings-exporter.user.js)
- **Script Source:** [`scm-listings-exporter.user.js`](https://github.com/aryanbarik/extensionscm/blob/main/scm-listings-exporter.user.js)
- **Steam Community Market:** [steamcommunity.com/market](https://steamcommunity.com/market/)
- **Tampermonkey Extension:** [Chrome Web Store](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) · [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/tampermonkey/) · [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd) · [tampermonkey.net](https://www.tampermonkey.net/)

## Installation & Usage

1. Install Tampermonkey for your browser using one of the links above.
2. Click [Install `scm-listings-exporter.user.js`](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-listings-exporter.user.js) and confirm installation in Tampermonkey.
3. Open [steamcommunity.com/market](https://steamcommunity.com/market/) while signed into Steam.
4. Click the floating **SCM Export** button in the bottom-right corner (or use the Tampermonkey extension menu) and choose **Export JSON**, **Export CSV**, or **Copy JSON**.

## Features

- **UI-change resilient:** Fetches paginated data directly from Steam's `/market/mylistings?norender=1` endpoint with automatic rate-limit (`HTTP 429`) backoff and uses an isolated Shadow DOM widget.
- **No default Steam boilerplate:** Strips generic Steam description text and exports only structured item properties.
- **Status toggles:** Optionally include listings awaiting confirmation and listings on hold alongside active listings.

## Exported Properties

| Category | Fields |
| --- | --- |
| **Listing & Price** | `listing_id`, `status`, `appid`, `asset_id`, `buyer_pays`, `you_receive`, `currency`, `created_at` |
| **Item Identity** | `item_name`, `custom_name`, `item_kind`, `quality`, `grade`, `craftable` |
| **Killstreak Items** | `killstreak_tier`, `killstreaker` (eye effect, e.g. `Fire Horns`), `sheen` (e.g. `Agonizing Emerald`), `killstreak_combo` |
| **Skins & War Paints** | `skin_name`, `wear` (`Factory New`, `Minimal Wear`, etc.), `applied_to` (`"War Paint"` if unapplied, or the applied weapon name) |
| **Extra TF2 Properties** | `unusual_effect`, `festivized`, `paint_color`, `spells`, `strange_parts` |
