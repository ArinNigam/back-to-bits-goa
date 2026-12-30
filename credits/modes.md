# Modes: challenges, collectibles, postcards

Everything here was made for Back to BITS Goa. Nothing was downloaded.

- **Pictures.** The postcard, the campus card and the medal card are drawn on a canvas at share time (`src/plugins/modes/art.ts`): the tile eave, the stamp, the postmark, the medals and the lanyard are all drawn by code. Type is the system's own (no web fonts). The photo on a postcard is the player's own picture from photo mode; the picture on the campus card is the player's own figure against a plain backdrop.
- **World.** Beacons, target columns, the pages of notes and the glints are simple instanced shapes made in code (`world.ts`), four draw calls in all.
- **Sound.** Uses the game's own sound bank through the `sfx` event (`pickup`, `coin`, `discover`, `paper`, `whistle`, `ui_open`). No new audio.
- **Words.** Challenge names, the 42 collectible captions, the postcard lines, the guard's and the wingie's night-out lines were written for the game. People in them are made up. The ID number on the campus card is a made-up pattern, and the name on it is typed by the player and never leaves the browser.
- **Unofficial.** No institute crest or logo is used anywhere; every share image says "unofficial fan game".

## Verification

`caffeinate -dimsu node tests/modes_check.mjs` (headless Chrome, the running Vite server): 43 checks pass. The bot fails and then wins every challenge, bests and medals survive a reload, the bot walks to all 42 collectibles and 20 pages and picks them up, postcards and campus cards come out at 1080 x 1350 and 1080 x 1920 and are not blank, and with `?freeze` the plugin shows nothing.

`node tests/modes_check.mjs shots` writes the screenshots (`screenshots/modes_*`, desktop and 390 x 844).
