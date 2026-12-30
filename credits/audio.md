# Campus audio

All sounds, music and room responses were generated for Back to BITS Goa. There are no downloaded recordings, sample packs or third-party music. The score uses a D major pentatonic pad and plucked notes. The two radio phrases are original.

The spoken lines are separate files in `public/voices/`. Voices are AI-generated: see [CREDITS.md](../CREDITS.md#voices).

[Audition the sound bank locally](http://127.0.0.1:5173/tools/audio_preview.html). The page uses the same generator, mixer, scene controls and limiter as the game. A new load generates fresh takes.

## Integration

The audio plugin installs before the UI. A module worker builds mono PCM after the first frame. The first pointer, keyboard or touch gesture opens a 48 kHz Web Audio context. Until that gesture the service has a null context. Playback uses the camera as the listener. An absent clip during warm-up is skipped.

Use `game.service('audio')` for `play(name, opts)`, `loop(name, opts)`, `setVolume(0..1)` and `mute(true | false)`. Options include world `x, y, z`, linear `volume`, playback-rate multiplier `pitch`, `priority`, `radius`, `delay` in seconds and thunder `distance` in metres. A started loop returns a handle with `stop()`, `setVolume(v)` and `setPosition(x, y, z)`. Pause stops gameplay loops. The service exposes `ready`, `bytes`, `voices`, `cap`, `emitters`, `master` before limiting and `output` after limiting.

Use the untyped `music` event with `{state: 'title'}` on the start screen and `{state: 'off'}` on dismissal. The title bed defaults to silence. Photo mode is automatic. The `settings` event accepts `{music: false}` independently of volume and mute. Sound markers named `tt` and `mixer` use the table-tennis and blender loops. Walkway zones and the weather service supply roof cover. Hero zone dimensions determine room size, with a small-room fallback for zones without size metadata.

## Verification run

Ran `caffeinate -dimsu node tests/audio_check.mjs` against the existing Vite server in headless Chrome. The measurements describe one random bank. The test renders each take through an OfflineAudioContext and computes a power-weighted spectral centroid with overlapping Hann windows. It checks the active span, level, DC bias, sound-specific frequency bands, bell partials, whistle concentration, rain bandwidth and relative footstep brightness. The 36 sustained layers were checked for signal, peak and length.

- 76 one-shots, 180 takes, 36 loops and two impulse responses used 21,429,760 bytes of PCM.
- All four bot walks arrived. The game emitted 26 soil, 15 paver, 20 asphalt and 26 grass steps. The indoor segment used a test zone registered through the hero API.
- Across 1,349 analyser windows in 60.03 seconds, minimum RMS was 0.002999. Peak before limiting was 0.2661 and output peak was 0.4017. No sampled silence or clipping occurred. Mute measured zero.
- A burst of 500 events over 982 ms reached 16 of 16 low-tier one-shot slots. The service rejected an unknown name and a distant effect.
- The listener hook averaged 0.0162 ms over 3,853 frames. Its 99th percentile was 0.100 ms. This excludes the independent 160 ms scene scheduler and browser audio rendering. The audio-only low-tier run reported 60 fps, 21 calls and 488,188 triangles at 960 × 540.

| Scene | Median RMS | Median centroid (Hz) |
| --- | ---: | ---: |
| Noon, clear | 0.01094 | 833 |
| Night, clear | 0.00636 | 1,951 |
| Noon, rain | 0.02912 | 2,237 |
| Inside during rain | 0.01061 | 429 |

The separate high-tier smoke run with `caffeinate -dimsu node tests/audio_check.mjs --full` loaded 12 plugins and found 75 sound markers. Two were in range at the sample point. Adding a late group of 12 fixture markers brought the active count to eight. Pausing brought it to zero. The aircraft service reported an active pass. The renderer reported 62 fps, 152 calls and 963,412 triangles at 960 × 540. Other builders were adding plugins during verification.

No listening assessment was performed. The synthesized crowd, animal voices and metallic roof impacts most need a human ear. Numerical tests establish levels and frequency content but cannot establish how familiar these sounds feel.

## Offline measurements

The RMS column gives the quietest take. DC is the maximum absolute mean in parts per million, rounded to the nearest integer. The last two columns cover the measured centroids across takes.

| Sound | Takes | Seconds | Peak | Min RMS | DC ppm | Min Hz | Max Hz |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ui_click | 2 | 0.09 | 0.68 | 0.1319 | 0 | 909 | 924 |
| ui_open | 2 | 0.24 | 0.68 | 0.1506 | 0 | 450 | 450 |
| tick | 2 | 0.08 | 0.68 | 0.1666 | 0 | 630 | 630 |
| boundary | 2 | 0.27 | 0.68 | 0.2317 | 0 | 289 | 289 |
| pickup | 2 | 0.36 | 0.68 | 0.1221 | 0 | 912 | 912 |
| coin | 2 | 0.46 | 0.68 | 0.1121 | 0 | 1975 | 1975 |
| bell | 2 | 1.46 | 0.68 | 0.087 | 0 | 1553 | 1603 |
| door_open | 2 | 0.74 | 0.68 | 0.0711 | 0 | 639 | 669 |
| door_close | 2 | 0.48 | 0.68 | 0.0724 | 0 | 450 | 474 |
| phone_dial | 2 | 1.06 | 0.68 | 0.2363 | 0 | 701 | 701 |
| phone_ring | 2 | 1.42 | 0.68 | 0.1491 | 0 | 480 | 480 |
| phone_pickup | 2 | 0.15 | 0.68 | 0.103 | 0 | 686 | 732 |
| jump | 2 | 0.26 | 0.68 | 0.1084 | 0 | 897 | 1109 |
| land | 2 | 0.36 | 0.68 | 0.1061 | 0 | 470 | 585 |
| thud | 2 | 0.29 | 0.68 | 0.0974 | 0 | 224 | 239 |
| kick | 2 | 0.26 | 0.68 | 0.1289 | 0 | 291 | 317 |
| bounce | 3 | 0.32 | 0.68 | 0.0732 | 0 | 228 | 254 |
| hoop | 2 | 0.55 | 0.68 | 0.1201 | 0 | 1444 | 1485 |
| goal | 2 | 1.3 | 0.68 | 0.1422 | 0 | 798 | 827 |
| whistle | 2 | 0.72 | 0.68 | 0.2378 | 0 | 2481 | 2521 |
| swish | 2 | 0.39 | 0.68 | 0.1306 | 0 | 2676 | 2711 |
| chain | 2 | 0.44 | 0.68 | 0.1254 | 0 | 2032 | 2074 |
| clang | 2 | 0.88 | 0.68 | 0.0626 | 0 | 907 | 915 |
| splash | 2 | 0.92 | 0.68 | 0.1075 | 0 | 2259 | 2332 |
| wings | 2 | 0.74 | 0.68 | 0.1106 | 0 | 1283 | 1310 |
| bird_chirp | 4 | 0.96 | 0.68 | 0.1463 | 0 | 2830 | 3373 |
| koel | 2 | 2.45 | 0.68 | 0.2459 | 0 | 655 | 655 |
| crow | 2 | 1.42 | 0.68 | 0.0844 | 0 | 1294 | 1337 |
| parakeet | 2 | 1.14 | 0.68 | 0.1552 | 0 | 2456 | 2476 |
| bark | 2 | 0.88 | 0.68 | 0.0838 | 0 | 736 | 753 |
| frog | 2 | 1.32 | 0.68 | 0.1035 | 0 | 522 | 537 |
| thunder | 3 | 6.8 | 0.68 | 0.0827 | 0 | 127 | 167 |
| rain_start | 2 | 1.65 | 0.68 | 0.1251 | 0 | 3649 | 3660 |
| rain_stop | 2 | 1.82 | 0.68 | 0.0876 | 0 | 3376 | 3387 |
| plane | 2 | 4.2 | 0.68 | 0.1111 | 0 | 593 | 601 |
| engine_pass | 2 | 2.8 | 0.68 | 0.1407 | 0 | 649 | 654 |
| horn | 2 | 0.58 | 0.68 | 0.1748 | 0 | 571 | 596 |
| bus_horn | 2 | 0.94 | 0.68 | 0.1697 | 0 | 324 | 330 |
| truck_pass | 2 | 3.4 | 0.68 | 0.137 | 0 | 458 | 458 |
| ship | 2 | 3.7 | 0.68 | 0.1699 | 0 | 145 | 149 |
| ttball | 2 | 0.21 | 0.68 | 0.0793 | 0 | 1312 | 1318 |
| shuttle | 2 | 0.24 | 0.68 | 0.065 | 0 | 2699 | 2730 |
| sizzle | 2 | 1.2 | 0.68 | 0.0858 | 0 | 4804 | 4873 |
| blender | 2 | 1.85 | 0.68 | 0.1372 | 0 | 1005 | 1011 |
| clippers | 2 | 1.3 | 0.68 | 0.1591 | 0 | 312 | 312 |
| plates | 2 | 0.79 | 0.68 | 0.1036 | 0 | 1221 | 1793 |
| pour | 2 | 1.54 | 0.68 | 0.1149 | 0 | 1976 | 2045 |
| eat | 2 | 0.55 | 0.68 | 0.0976 | 0 | 1209 | 1269 |
| chair | 2 | 0.7 | 0.68 | 0.0692 | 0 | 390 | 395 |
| book | 2 | 0.36 | 0.68 | 0.0853 | 0 | 459 | 473 |
| paper | 2 | 0.45 | 0.68 | 0.1093 | 0 | 3448 | 3476 |
| page | 2 | 0.53 | 0.68 | 0.1122 | 0 | 2384 | 2424 |
| switch | 2 | 0.14 | 0.68 | 0.0975 | 0 | 2231 | 2253 |
| tap | 2 | 0.66 | 0.68 | 0.117 | 0 | 2001 | 2111 |
| flush | 2 | 2.6 | 0.68 | 0.1288 | 0 | 1034 | 1083 |
| cheer | 2 | 1.68 | 0.68 | 0.1522 | 0 | 846 | 869 |
| clap | 2 | 0.21 | 0.68 | 0.0781 | 0 | 2032 | 2140 |
| applause | 2 | 2.12 | 0.68 | 0.1122 | 0 | 2167 | 2167 |
| chalk | 2 | 0.68 | 0.68 | 0.1042 | 0 | 2405 | 2414 |
| discover | 2 | 0.97 | 0.68 | 0.1274 | 0 | 538 | 538 |
| discover_food | 2 | 0.97 | 0.68 | 0.1284 | 0 | 707 | 707 |
| discover_sports | 2 | 0.97 | 0.68 | 0.1287 | 0 | 629 | 629 |
| discover_academic | 2 | 0.97 | 0.68 | 0.1281 | 0 | 508 | 508 |
| discover_hostel | 2 | 0.97 | 0.68 | 0.1319 | 0 | 442 | 442 |
| step_asphalt | 4 | 0.29 | 0.68 | 0.0823 | 0 | 1097 | 1219 |
| step_wet_asphalt | 4 | 0.34 | 0.68 | 0.0832 | 0 | 953 | 1559 |
| step_paver | 4 | 0.29 | 0.68 | 0.0689 | 0 | 635 | 787 |
| step_wet_paver | 4 | 0.34 | 0.68 | 0.0706 | 0 | 848 | 1416 |
| step_grass | 4 | 0.29 | 0.68 | 0.0759 | 0 | 316 | 329 |
| step_wet_grass | 4 | 0.34 | 0.68 | 0.081 | 0 | 861 | 1236 |
| step_dirt | 4 | 0.29 | 0.68 | 0.0775 | 0 | 635 | 832 |
| step_wet_dirt | 4 | 0.34 | 0.68 | 0.0759 | 0 | 966 | 1243 |
| step_soil | 4 | 0.29 | 0.68 | 0.0641 | 0 | 374 | 513 |
| step_wet_soil | 4 | 0.34 | 0.68 | 0.0865 | 0 | 628 | 1136 |
| step_stone | 4 | 0.29 | 0.68 | 0.0831 | 0 | 758 | 960 |
| step_wet_stone | 4 | 0.34 | 0.68 | 0.0765 | 0 | 1228 | 1327 |
