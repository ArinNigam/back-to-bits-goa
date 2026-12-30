# Wingmates

The phone frame, campus sunset, contact portraits, handset, friends and chat icons are original SVG and CSS for Back to BITS Goa. The other controls use the game's existing UI icons. The five fictional contacts, outfits and dialogue build on the game's own lines.json and NPC models. Status messages, group chat and new reactions are original writing. No external assets or personal data.

The plugin uses the existing NPC and nav services. The phone uses core input capture and remains usable when the UI plugin is filtered out. Active contact IDs live in sessionStorage for this tab. A reload calls the group back to the current location. Chat messages are scripted by campus time.

Run the Playwright check with the existing dev server. Use one browser at a time.

```sh
caffeinate -dimsu node tests/npc_check.mjs all
SHOTS=1 caffeinate -dimsu node tests/npc_check.mjs bg
```

The performance comparison samples the friends and NPC systems over 120 frames at Central Lawns before and after the walk. Ambient NPCs and scenery vary between samples.
