# Steam Community Market Listings Exporter

A Tampermonkey userscript to export all your Steam Community Market listings as **JSON** or **CSV**, designed to work reliably after the Steam Community Market UI overhaul.

## Install

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Click the raw script link to install directly:
   [Install `scm-listings-exporter.user.js`](https://raw.githubusercontent.com/aryanbarik/extensionscm/main/scm-listings-exporter.user.js)
3. Visit `https://steamcommunity.com/market/` while logged in and click the **SCM Export** button in the bottom-right corner.

## Exported Properties

- **Pricing & Status:** `listing_id`, `status` (`active`, `awaiting_confirmation`, `on_hold`), `buyer_pays`, `you_receive`, `currency`, `created_at`
- **Killstreak Items (Kits, Fabricators, Weapons):** `killstreak_tier`, `killstreaker` (eye effect), `sheen`, `killstreak_combo`
- **Skins & War Paints:** `skin_name`, `wear`, `applied_to` (`"War Paint"` if unapplied, or the applied weapon name)
- **Other TF2 / SCM Properties:** `item_name`, `custom_name`, `item_kind`, `quality`, `grade`, `unusual_effect`, `festivized`, `paint_color`, `spells`, `strange_parts`, `craftable`
