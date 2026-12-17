# stemloom

**A song as a grid of loops, tracks × sections, in the browser: compose it from a library, generate what is missing with ElevenLabs, and have ElevenMusic play the whole thing again.**

**[Try the demo](https://aleclofabbro.github.io/stemloom/)** · [Watch the video (1:50)](https://youtu.be/Op7f7E9ur6g) · [User guide](docs/guide.md) · nothing to install (though it can be, as an app), no account; a key only for generation

<a href="https://youtu.be/Op7f7E9ur6g"><img src="docs/images/video-thumbnail.jpg" alt="Play the stemloom video on YouTube (1:50)" width="640"></a>

![The grid while it plays: four tracks, four sections, a library beside it](docs/images/grid.png)

| Render with ElevenMusic | On a phone |
|---|---|
| ![The Render dialog: what will be sent, what it costs, what the model does](docs/images/render.png) | <img src="docs/images/phone.png" alt="The same song at 375 px: the library is a sheet at the foot of the page" width="260"> |

**In 30 seconds**: open the demo, press **Compose a starting point**, press **Play**. Twelve demo loops are synthesised in your browser and laid out as a random song; nothing is sent anywhere. Press **Reshuffle** until it is worth editing by hand, then **Render with ElevenMusic** for the free preview of the last step.

## What it does

- **A grid, not a DAW.** Rows are tracks, columns are sections. Each section has its own bars, tempo and key; every loop in it is time-stretched and transposed to fit, live, by [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/).
- **Nested sections.** A cell can hold a whole grid of its own: zoom in, build a longer phrase, and outside it plays as one loop.
- **Repeats ×N, duplicate, move.** A section can play N times in a row and stay one section to edit.
- **A library with honest metadata.** Tempo, bars, meter, key, instrument and genre are each *declared* (and by whom: you, the file, the brief, the demo pack…), *estimated* (from the loop's length, or from what the generator said, marked `~`), or *unknown*. Pointing at a value says where it comes from; the cell says what it is playing by, in amber when it is a guess. On import, the tags inside the file (the ACID chunk of a WAV, the ID3 frames of an MP3) are read first, then names such as `Drill 90BPM 4Bars Sub Loop Am.wav`.
- **Lengths that add up.** Bars × beats per bar at a tempo make a length; when the measured one disagrees, a chip on the row says by how much. A loop a few percent long is stretched to its declared bars as it is fitted, in the same pass; further off, nothing is stretched and the row offers what would make it agree: the tempo its bars give, half or double the tempo, or the bars it really lasts.
- **Tags and collections.** Tags are free words with a colour, grouped by a slash (`mood/dark`, `pack/lofi vol1`); rows are tagged one at a time or selected and tagged together, and a dropped folder tags its files `pack/<folder>`. The filters (text, genre, instrument, tempo, key, meter, kind, tags that every row has, any of, or none) can be saved as a collection, one press away. Renaming a tag renames it in the collections too.
- **Random composition.** A seeded generator lays out a song from the loops the library's filter lets through (one filter for both: what the library shows is what a song is made of), with density and variety. Same seed, same song.
- **A song's tempo and key, and sections that follow them.** The toolbar sets the song's tempo and key; a section follows them until it sets its own, and a nested grid follows its section the same way.
- **Tweaks.** A cell can move its loop by some semitones, keep it in its own key, play it at half or double time, and make it louder or softer; a clip has a level of its own in every cell, and can keep its formants when it is shifted. A loop stretched or moved too far to sound like itself is marked in its cell.
- **Generation with ElevenLabs.** Loops from Sound Effects, sections from the music model through a guided brief, stems in 2 or 6 parts. A section comes with what the model says of it: its genres are offered as tags and its title as a name, each one press away.
- **Render with ElevenMusic.** The mechanical mix goes up, and the model plays the song again with generated transitions across the joints.
- **One transport.** A fragment, a section or the song: one thing plays at a time, edits are heard while it plays, the space bar stops and restarts, shift+click plays from any point of a cell, the overview or a waveform. A cell drags with Alt held.
- **Undo for everything**, WAV export, project export to a `.zip`, a layout for phones, one-line tips that show once, the video a press away under **?**.
- **Installable as an app** (a PWA): from the browser's install button, it opens in its own window and, once visited, without a network.

Everything except generation works without a key.

## How it uses the ElevenLabs API

Five calls, all made by `fetch` from the browser with the user's key. No SDK: the official one targets Node, and typed `fetch` with hand-written parsing keeps the bundle small and the contracts visible in [one file](src/adapters/api/elevenLabsGeneration.ts).

| What | Call | Why this way |
|---|---|---|
| A music **section** | `POST /v1/music/detailed` with `prompt`, `music_length_ms`, `force_instrumental`, model `music_v2_5` | A guided brief (style, instruments, mood, BPM, key, bars, optional lyrics) writes the prompt, so tempo and key are known when the audio arrives and are stored as *declared*. Length is asked in bars and converted. The multipart reply carries the audio and a JSON part (title, description, genres, the model's plan), read byte for byte. Where nothing is declared, its first genre and what its styles say of tempo and key are read as estimates; its other genres and its title are offered on the row, applied only when pressed. |
| A **loop** | `POST /v1/sound-generation` with `loop: true`, `duration_seconds` | Sound Effects returns a seamless loop of a length you choose: the bars asked for, at the tempo asked for, converted to seconds. That is what a grid of loops needs. |
| **Stems** | `POST /v1/music/stem-separation` with `stem_variation_id` `two_stems_v1` or `six_stems_v1` | The reply is a zip, unpacked in the browser. Each stem becomes a fragment that remembers its parent. Silent stems (the vocals of an instrumental) are detected and left out, and the user is told. |
| **Upload** for Render | `POST /v1/music/upload` | Returns `song_id` in the JSON body, which a browser can read (see [Product notes](#product-notes-and-suggestions)). |
| **Render** | `POST /v1/music` with `composition_plan` | Chunks that keep the inside of each section (`{song_id, range}`) alternate with generated 3 s transitions (`{text, duration_ms, positive_styles, negative_styles, context_adherence}`) across each joint, written from the genre, tempo and key of the two sections. |

Details that mattered:

- `output_format` is always explicit (`mp3_44100_128`): on the v2 music models the default asks for a bitrate that lower plans do not have.
- A plan holds at most 30 chunks, so one request bridges at most 14 joints. [The plan is a pure function](src/domain/songRender.ts): joints where tempo, key or genre change go first, and the dialog names the ones left as they are.
- Errors are values. Each status and error body maps to a named case (`bad_prompt` with the API's own suggestion one press away, `quota_exhausted`, `rate_limited`, `not_available_on_plan`, …) and each has its own words in the UI.
- A fake client implements the same port. It runs the tests, the dev mode, and the **free preview** of Render when no key is in use.

## API key and threat model

stemloom has no server. The key is the user's own, typed by them, and the browser calls `api.elevenlabs.io` directly.

**ElevenLabs advises against this**: their docs say not to expose a key in client-side code. That advice is right for the common case, an app that ships *its own* key to every visitor. Here the choice is deliberate and narrower: no key is shipped, each user brings theirs, and the alternative (a relay server) would see every user's key and audio. The risk that remains is the one below, and the app is built to shrink it.

**The threat**: any script that runs in the page can read the key. So:

- **No third-party script, font or analytics.** Everything is served from the app's origin; the font is self-hosted.
- **One third-party frame, only on request.** The video under **?** plays in an iframe from `youtube-nocookie.com`. The invitation to it and its poster are files of the app, and the frame is added to the page only when the user presses play: until then nothing is asked of YouTube. A frame is another origin, so the same-origin policy keeps it away from this page, its storage and the key; it is sandboxed so that it cannot navigate the page either, and `frame-src` in the policy below allows that one host and no other. It is the one place where a referrer is sent, because YouTube's player refuses to play without one: the app's origin, never the full address. Once it plays, YouTube sees the visit as it would on any site that embeds a video.
- **A Content Security Policy** ([`index.html`](index.html)) with `connect-src 'self' https://api.elevenlabs.io`: even injected code could not send the key elsewhere by `fetch`, XHR or WebSocket. `script-src` is `'self'` plus `'wasm-unsafe-eval'` for the stretcher: no inline script, no `eval`. (`style-src` allows inline styles, which the build tool needs in development.)
- **In memory by default.** The key lives in the tab and is gone when it closes. It is written to `localStorage` only if the user ticks *Remember on this device*; *Forget key* removes it.
- **Never in the project.** The exported `.zip` and the IndexedDB log hold audio and facts, not the key.
- **The service worker keeps the app's files only.** It stores the files of the build so the app opens offline, and never touches a request to another origin: nothing of the API, the key included, passes through it or its cache ([`src/sw`](src/sw/serviceWorker.ts)).
- **No referrer** (`<meta name="referrer" content="no-referrer">`; the video's frame, above, is the one exception), and the key travels in a request header, never in a URL.

What this does not cover: a malicious browser extension, a compromised device, or a supply-chain attack on a dependency (five at runtime, pinned by the lockfile). A meta CSP cannot set `frame-ancestors` either, and GitHub Pages sets no headers.

**Use a restricted key.** In *Developers → API Keys → Create*:

1. **Restrict Key**: give access to **Music Generation** and **Sound Effects** only.
2. Set a **credit limit** for the key.
3. Set an **expiry** (**Expire After**).
4. Turn on **Auto-disable if leaked**.

A key like this can only make music and sound effects, up to a ceiling, until a date.

## Product notes and suggestions

Things observed while building against the API from a browser, offered as feedback.

- **Single-use tokens for music.** Short-lived, single-use tokens exist for speech endpoints. The same for `/v1/music` and `/v1/sound-generation` would let client-side apps work without ever holding a long-lived key, and would make the restricted-key recipe above unnecessary.
- **`song-id` where a browser can read it.** A generation returns its song id in a response header, but the API sends no `Access-Control-Expose-Headers`, so browser code cannot read it; inpainting a generated song from a browser needs a detour. Either `Access-Control-Expose-Headers: song-id` or a `song_id` field in the JSON of `/v1/music/detailed` would fix it. The upload endpoint already does the right thing, and that is why Render works here.
- **The same for `Retry-After`.** Rate-limit headers are not exposed either, so a browser client can only back off blindly.
- **What a render costs.** No response says how many credits it took. The dialog shows an estimate, and says it is one. Upload and composition appear to be billed separately, each at about the per-minute rate of music.
- **Upload then compose re-synthesises everything.** In a composition plan, a chunk that keeps a range of an uploaded song comes back with its timbre and rhythm, but not its samples: the waveform is new and timing drifts by tens of milliseconds. So Render is "the model plays your song again", and the app says so before spending, instead of promising "your mix with the joints fixed". A pass-through mode for kept chunks would make joint-only repair possible.
- **Transitions work better unconditioned.** With `conditioning_ref` pointing at the audio around a joint, the model reproduces the cut it is asked to bridge. Without it, and with styles written from the two sections, it plays a real transition: a break and a hit on the downbeat, like a fill.
- **Stems of instrumentals.** `two_stems_v1` on music without a voice returns a silent vocal stem and a near copy of the input. The app detects the silence; a hint in the reply would be cheaper.
- **The Sounds catalogue is not in the API.** The app links out to it and reads pack file names on import, which works well because the names carry tempo, bars and key.

## Architecture

```
src/
  domain/     pure TypeScript: grid, bars, tempo, keys, facts, composition, render plans
  app/        use cases: import, generate, edit the grid, undo, export, render
  adapters/   api (ElevenLabs fetch, fake client) · audio (Web Audio, stretch, WAV) · storage (IndexedDB, zip) · pwa (service worker)
  ui/         Preact components and hooks
  sw/         the service worker: the app's own files, offline
```

- **A pure domain, adapters at the edge.** `domain/` imports no browser API, no UI and no adapter; ESLint and a separate `tsconfig` without the DOM library enforce it. Use cases receive their [ports](src/app/ports.ts) (store, audio measuring, ids, clock, generation) as arguments, so the tests wire in-memory stand-ins and run in Node.
- **A log of facts.** The project is an append-only [log](src/domain/facts.ts): *fragment imported*, *section generated*, *grid edited*, *step undone*. The library and the song are not stored; they are what the facts add up to. Undo and redo are facts too, so a reload finds the project where it was left, and every fragment keeps its provenance. The log is never rewritten: facts written by an earlier version are read into today's shape by the decoder, and project files of the first version still open.
- **Provenance as one type.** Every field of a fragment's metadata is a [`Known<T>`](src/domain/known.ts): `declared` (by whom), `estimated` (how, and how sure), or `unknown`. A fact records only the fields that change, and a stem knows its parent's values as its parent's.
- **Unions for everything that has cases.** A fragment's origin, what is known of a value, how a loop's length agrees with its bars (`exact | conformed | loose | guessed | untimed`), a cell (`empty | loop | section`), the outcome of a call (`Result` with named errors, never an exception), the player, each request in the UI. `switch` statements are exhaustive, so a new case is a compile error until every screen handles it.
- **Levels of abstraction.** A function reads as the steps of the level below it; names belong to the level they are called from. The comments at the top of each file say what the file is for.
- **Plan, then schedule.** How a grid plays is first a [pure value](src/domain/renderPlan.ts): for every cell, which audio, at what rate, shifted by how many semitones, repeating every how many bars; a nested grid is planned first and then fitted like any loop. An [adapter executes the plan](src/adapters/audio/gridRenderer.ts) on sample boundaries, and the [player](src/adapters/audio/songPlayer.ts) schedules the result on the audio clock. The cells, the playhead, the WAV export and the Render request all read the same plan.

Stack: TypeScript (strict), Preact, Vite, Vitest. Five runtime dependencies.

## Design system

Dark and quiet, with the waveform as the main visual. The look is a relative of ElevenMusic's, not a copy: its own accent, an open font, no ElevenLabs logo, colours or components. Every value comes from [CSS variables](src/ui/tokens.css); components never use raw values.

Colour has three jobs and no other: mint for what you act on and what is playing, amber for what was guessed, and a thread colour per track.

| Token | Value | Used for |
|---|---|---|
| `--color-bg` | `#0a0b0d` | The page |
| `--color-surface-1` … `-3` | `#121418` `#1a1d22` `#252930` | Surfaces, told apart by fill, not by outlines |
| `--color-text`, `-muted`, `-subtle` | `#eef0f3` `#a9b0ba` `#8a919c` | Text, each level AA on every surface |
| `--color-accent` | `#5be0b8` | What you act on and what is playing |
| `--color-guess` | `#f0c36a` | Estimated or unknown values, muted tracks |
| `--color-danger` | `#ff7a70` | Problems |
| `--color-thread-1` … `-5` | `oklch(≈0.8 ≈0.08 h)`, five hues | One per track: same lightness, little chroma |
| `--space-1` … `-7` | 4, 8, 12, 16, 24, 32, 48 px | Spacing |
| `--radius-xs` … `-lg`, `-pill` | 3, 6, 10, 14, 999 px | Corners |
| `--font-sans` | Inter Variable, self-hosted | Text; tabular figures for BPM, bars and semitones |
| `--text-2xs` … `-xl` | 11, 12, 13, 14, 16, 24 px | Type scale |
| `--duration-fast`, `-normal` | 120, 200 ms | Motion; 0 with `prefers-reduced-motion` |
| `--control-height` | 30 px, 36 px for a finger | Controls grow under `pointer: coarse` |

## Run locally

Needs Node 24 and pnpm.

```bash
pnpm install
pnpm dev        # the app, with a fake generator switch in the header
pnpm check      # typecheck, lint and tests
pnpm build      # static site in dist/
pnpm preview    # serve the build
```

To try the real API from Node (three short calls; spends credits):

```bash
cp .env.example .env    # then put your key in ELEVENLABS_API_KEY
pnpm try-api            # audio goes to tmp/, which git ignores
```

`.env` is read only by that script, never by the app, and is git-ignored.

## Credits and licence

Built on the ElevenLabs Music API. stemloom is an independent project, not an ElevenLabs product.

Time-stretching and pitch-shifting by [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (MIT). Typeface: [Inter](https://rsms.me/inter/) (SIL Open Font License).

[MIT](LICENSE)
