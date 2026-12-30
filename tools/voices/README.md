# The spoken lines

Voices are AI-generated. The game plays `public/voices/<key>.mp3`; a line without a clip is only a bubble.

1. `node tools/voices/list.mjs takes` writes `lines.json` (every fixed line, who speaks it, priority 1 to 3) and, into `tmp/voices/takes/`, what still has no clip as timed rows: one voice and at most 170 s per file, 2.2 s of silence between lines.
2. Make one WAV per file with the speech tool and the saved voice of that name. The rows are the timed transcript (`start`, `end`, `text`). The words may be respelled for the pronunciation (Devanagari); the `key` must stay.
3. `node tools/voices/cut.mjs <take.wav> <rows.json>` cuts it, evens the loudness, writes the clips and the index. If the pieces and the rows do not match, it writes nothing and prints what it found (`dry` only prints).
4. Listen. A bad clip: delete the file, run `node tools/voices/cut.mjs index`, and it is back in the list of step 1.

The key is a short hash of the voice and the words (`src/plugins/voice/cast.ts`), so a line that is changed in the game falls silent until it has a new clip, and step 3 names the clips nobody uses any more. Who gets which voice is decided in the same file. If somebody writes a new list of lines in the code, step 1 stops and says so when the call holds the text itself; a new constant has to be added to `SOURCES` in `list.mjs`.

Test: `tmp/browser_queue.sh node tests/voice_check.mjs`.
