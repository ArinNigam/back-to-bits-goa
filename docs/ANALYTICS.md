# Counting visitors

The game can tell how many people came, from which link, which batches, and which places they found. It uses
[PostHog](https://posthog.com) and no SDK: `src/core/analytics.ts` sends small JSON messages to PostHog's public
capture address, `src/plugins/visitors.plugin.ts` decides what is worth a message.

**Without a key nothing is ever sent.** With or without one, **the player's first name never leaves the device**: it is
only for the ID card. PostHog gets the batch and whether a name was given (yes or no).

Everything about PostHog below was read on its own pages on **30 December 2026**. Prices and menus change:
look at the linked page before relying on a number.

## Setting it up (about ten minutes, no card)

1. Sign up at <https://us.posthog.com>, or open the project you have there. The region is chosen at sign-up, and the
   game sends to **US Cloud** unless told otherwise. For a project on EU Cloud (<https://eu.posthog.com>), use
   `https://eu.i.posthog.com` as the host in step 5. Host and project must be in the same region.
2. Skip everything the sign-up offers to install. The game needs no snippet, no SDK and no other product.
3. Set the switches:
   - **Settings > Project > General > IP data capture configuration: discard client IP data.** **Do this
     yourself on US Cloud**: PostHog says only EU organizations start with it on discard. It is the one switch that
     matters
     ([docs](https://posthog.com/docs/privacy/data-collection)).
   - **Data management > Transformations: turn GeoIP off** if it is listed. The game already asks PostHog to skip
     it on every event (`$geoip_disable`), so this is a second lock.
   - Session replay, autocapture, heatmaps and surveys need the SDK and cannot run here. Leave them off.
4. Copy the **project token** (it starts with `phc_`) from the project settings. It is meant to be public: it can
   only add events, not read them. A **personal API key** (`phx_`) can read your data. Never put that one here.
5. Give the token to the build:
   ```
   VITE_POSTHOG_KEY=phc_...
   VITE_POSTHOG_HOST=https://us.i.posthog.com
   ```
   On your own computer that goes in `.env.local` (git ignores it; `.env.example` is the list of settings). For the
   public site, set both as environment variables where the site is built (Vercel, Netlify, Cloudflare Pages and
   GitHub Actions all have a page for it) and **build again**: the values are baked in at build time.
6. Check it: open the site with `?analytics=test` at the end of the address, press Enter campus, wait 15 seconds,
   and look at PostHog's **Activity** page. You should see `visit` and `enter`.

`?analytics=test` also makes a local or automated copy count, so use it only to test. It does not override
"Don't count me" or the browser's own do-not-track signals.

### What it costs

From <https://posthog.com/pricing>, 30 December 2026: the Free plan needs no credit card and includes **1,000,000
product analytics events a month**, 1 project and unlimited team members. Events are kept for **1 year**. Above the
free amount an event costs from $0.00005, and only if you have added a card. You can set a billing limit per product.

The game sends at most 200 events per page load. A 20-minute visit that finds 15 places is roughly 40 (our estimate,
not a measurement), so the free amount is about 25,000 such visits a month. If every visit hit the cap it would
still be 5,000.

## Links to share

Put `?s=` at the end of the address, so you can see which post brought people:

| Where you post it | Link |
|---|---|
| WhatsApp | `https://<your site>/?s=wa` |
| Instagram | `https://<your site>/?s=ig` |
| X | `https://<your site>/?s=x` |
| Reddit | `https://<your site>/?s=reddit` |

Without `?s=` the game uses `utm_source`, then the name of the website that had the link, then `direct`. WhatsApp and
Instagram often hide where a click came from, so without the tag most of those visits would read `direct`.

## What is sent

| Event | When | Properties |
|---|---|---|
| `visit` | the page opened | `source`, `device` (phone / computer), `returning` |
| `enter` | Enter campus or Skip | `returning`, `name_given` (true / false, never the name), and `batch` (a year or `visitor`) if chosen |
| `place_first_visit` | a place is ticked off for the first time | `place`, `places` (how many so far), `minutes` |
| `interior_enter` | first time inside a building in this visit | `interior` |
| `activity` | a challenge, shop, food, photo, call, cycle, quick travel (`id` is the place) or something tried in the New Academic Block (`nab`: a lab, a doubt, prom night), or a story mission (`mission_start`, `mission_pass`, `mission_fail`, `mission_quit`; `id` is the mission) | `type`, `id` (each one 3 times at most) |
| `progress` | every 2 minutes of actual playing | `minutes`, `places`, `percent` |
| `performance` | once, after a minute of playing | `tier`, `fps` (a range such as `30-44`) |
| `leave` | the tab is hidden or closed | `minutes`, `places`, `percent`, `last_place` |
| `card_saved`, `card_shared` | the ID card is saved or shared | `format` |

Every event also carries the time and a random id kept in that browser's storage. Never sent: the first
name or anything else the player types, email, phone, roll number, the page address or the exact position. No cookies, and no PostHog person profile (`$process_person_profile: false`).

Nobody is counted when "Don't count me" is on (Settings in the pause menu), when the browser sends
Do Not Track or Global Privacy Control, on `localhost` and home-network addresses, in automated browsers, or on
screenshot addresses (`?freeze`, `?cam`).

Three things to know, and to say if somebody asks:

- **Somebody who leaves before pressing Enter is still counted**, as one `visit` with a random id and no name.
  Otherwise events wait until the player enters. The title says what is counted and where to turn it off; the
  switch is in the pause menu, so somebody who turns it off there has been counted up to that moment.
- **The player's IP address reaches PostHog's server**, as with any website. The IP switch tells PostHog not to
  store it with the event.
- **"Don't count me" stops new events and forgets the id.** It does not delete what was already sent.

## The numbers to look at

In PostHog: **New insight**, make each one, save it to one dashboard. "Unique users" means browsers, so one person on
a phone and a laptop counts twice.

| Question | Type | Settings |
|---|---|---|
| Visitors a day | Trends | `visit`, Unique users, by day |
| By source | Trends | `visit`, Unique users, breakdown by `source` |
| By batch | Trends, bar chart (total) | `enter`, Unique users, breakdown by `batch` |
| Places ranked by visitors | Trends, bar chart (total) | `place_first_visit`, Unique users, breakdown by `place` |
| How far people get | Funnel | see below |
| Median minutes | Trends, single number | `leave`, property value `minutes`, Median |

**The funnel**, in sequential order (the default):

1. `visit`
2. `enter`
3. `place_first_visit` where `places` = 5
4. `place_first_visit` where `places` = 20

Set the conversion window to 14 days, since nobody finds 20 places at once. A player who already had more than 5 places
before the counting began never passes step 3, so read the funnel for new visitors: filter step 1 to
`returning` = false.

**Median minutes** is per visit and counts active minutes: menus, hidden tabs and more than a minute without
touching anything do not count. If a player switches tabs and comes back, `leave` is sent again with the same id and
PostHog keeps the later copy. That clean-up runs in the background, so the last few minutes can show both.

**Read all of it as "at least".** Ad blockers, private windows and people who switched counting off are missing, and a
phone that kills the tab may never send `leave`.
