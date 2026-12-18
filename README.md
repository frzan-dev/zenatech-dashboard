# ZenaTech media monitor

A password-protected, single-file dashboard for third-party coverage of ZenaTech (investment), ZenaDrone / Drone as a Service, and ten drone competitors.

**Live page:** https://frzan-dev.github.io/zenatech-dashboard/ (served by GitHub Pages from the `main` branch; the daily refresh pushes here, so the page updates itself).

| File | What it is |
|---|---|
| `index.html` | The whole dashboard: CSS, JS, password gate, and an embedded copy of the data. Works offline from a double-click. |
| `data.json` | The single data object. **The only file the daily refresh edits.** |
| `scripts/update-dashboard.mjs` | Validates `data.json`, blocks company-owned links, stamps the time, and embeds the data into `index.html`. Node 18+, no installs. |
| `schema/dashboard-data.schema.json` | JSON Schema for `data.json`, for agents, Power Automate, or any validator. |

Password: `Toronto` (case-sensitive). Deep links: `index.html#investment`, `#drones`, `#competitors`. A deep link opened before unlocking goes to that tab after unlocking.

## How the numbers stay verifiable

On each tab, **Total mentions, the weekly chart, the 7-day trend chart, the trend arrow, sentiment %, platform split and country split are all computed in the browser from that tab's `coverage` list.** Each item carries its own date, platform, country, sentiment and type tags. Click any bar, segment, column or keyword chip to filter the list to exactly the items behind it.

Only **Reach** and **Social media echo** are free-standing estimates. Each carries its own source links, and both are labelled "approx." on screen.

- **Window:** `meta.windowDays` (182 days: 26 weeks, about 6 months) ending on `meta.lastUpdated`, in Eastern time. Items outside the window are still listed but marked "not counted". Older weeks may be under-counted, because free search surfaces fewer older items.
- **Weekly chart:** items per 7-day week across the window, the last week ending on the update day. Items with a month-only date count in the totals but are not plotted.
- **Trend:** the last 7 days compared with the 7 days before.
- **Keyword chips:** a chip matches an item when its text appears in the item's title or summary. The refresh script warns about any chip that matches nothing.
- **Company-owned links are never shown.** Domains such as zenatech.com and zenadrone.com, the competitors' own sites, and official ZenaTech social accounts are refused by the script (the refresh fails) and withheld by the page.

## Daily refresh at 7:00 AM Eastern

Each morning:

1. Update `data.json`:
   - Add new third-party items to each tab's `coverage`, with tags.
   - Drop items older than the 26-week window, so the page always shows a rolling 6 months.
   - Update `reach.value` and `socialEcho.value` and their sources.
   - Refresh `keywords` (up to 10 per tone), `facts`, `contracts`, `keyStories`, and the tab `headline` and `summary`.
2. Run:
   ```bash
   node scripts/update-dashboard.mjs --stamp
   ```
   This sets `lastUpdated` to now (Eastern), validates the file and embeds it into `index.html`. On any error it writes nothing and exits 1.
3. Publish `index.html`, and also `data.json` if your host serves it. When the page is served over https, it loads a sibling `data.json` whose `lastUpdated` is newer than its embedded copy. So a flow that can only overwrite `data.json` still works.

If `lastUpdated` is more than 30 hours old, the header shows a warning that the refresh may have failed.

### Option A: scheduled Claude task

Schedule this prompt for 7:00 AM `America/New_York`, in a session with this folder:

> Refresh the ZenaTech media monitor in this folder. Search the web for coverage from the last 24–48 hours of: (1) ZenaTech / ZENA investment news, (2) ZenaDrone, Drone as a Service, clients and contracts, (3) Red Cat, Ondas, Unusual Machines, Skydio, AgEagle/EagleNXT, Draganfly, Safe Pro, AeroVironment, Kratos, Anduril. Use third-party pages only, never company-owned sites or accounts. Add each new item to the right tab's `coverage` in data.json, following schema/dashboard-data.schema.json. Use the outlet's exact headline and the publication date in Eastern time; set `approxDate` if you inferred the date. Write a one-line factual summary, and tag platform, country (outlet HQ), sentiment and kind (press-release when it is a syndicated company release). Don't add duplicates. Update keywords, facts, contracts, keyStories, headline and summary so they match the items. Change reach and socialEcho only when you have a basis, and keep their source links. Never invent a URL; if you can't confirm a page exists, leave it out. Then run `node scripts/update-dashboard.mjs --stamp`, fix any errors it reports, and publish the result.

### Option B: Power Automate

Use a **Recurrence** trigger: Frequency Day, at hour 7, minute 0, time zone *(UTC-05:00) Eastern Time (US & Canada)*. Have the flow produce the JSON (from a SharePoint list, an API or an AI step) and **update `data.json`** next to `index.html` in the same library folder. Validate it against the schema in the flow, or run the script in an Azure Function first.

## Hosting

- **GitHub Pages (current):** Settings → Pages → Deploy from a branch → `main`, `/ (root)`. The empty `.nojekyll` file tells Pages to serve the files as they are. This repo is public, so everything in it, the password and the data included, can be read on github.com.
- **Any static host** (Azure Static Web Apps, GitHub Pages, an internal web server): upload `index.html` and `data.json` together.
- **SharePoint Online** usually downloads `.html` files instead of displaying them, unless custom scripts are allowed on the site, which most tenants block. The reliable route is to host the files on a static host and put them on a SharePoint page with the **Embed** web part. The host must be on the site's HTML Field Security allow list.
- **Offline:** double-click `index.html`. It uses the embedded data.

## Security note

The password gate runs in the browser. It keeps casual viewers out, but the data and the password are inside the file, so anyone with the file can read both. For real access control, rely on where you host it (SharePoint permissions, Entra ID-protected Static Web Apps, and so on). The footer shows the password because the specification asked for it; remove it from `meta.footerNote` if you'd rather not.
