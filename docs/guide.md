# stemloom user guide

stemloom builds a song as a grid of loops. This guide lists the usual tasks, step by step, with the words the app uses.

- [Words used in the app](#words-used-in-the-app)
- [Start from a random song](#start-from-a-random-song)
- [Listen](#listen)
- [Put a loop in a cell](#put-a-loop-in-a-cell)
- [Shape the sections](#shape-the-sections)
- [Tweak a cell or a clip](#tweak-a-cell-or-a-clip)
- [Build a section inside a cell](#build-a-section-inside-a-cell)
- [Bring your own loops](#bring-your-own-loops)
- [Import loops from ElevenMusic Sounds](#import-loops-from-elevenmusic-sounds)
- [Declared, estimated, unknown](#declared-estimated-unknown)
- [When a loop is off its bars](#when-a-loop-is-off-its-bars)
- [Tags, filters and collections](#tags-filters-and-collections)
- [Generate with ElevenLabs](#generate-with-elevenlabs)
- [Render with ElevenMusic](#render-with-elevenmusic)
- [Undo, export and keep your work](#undo-export-and-keep-your-work)
- [Install it as an app](#install-it-as-an-app)
- [Shortcuts](#shortcuts)
- [Tips](#tips)

![The grid: tracks down the side, sections along the top](images/grid.png)

## Words used in the app

- **Library**: every sound you have. Each item is a **fragment**, with a badge for where it came from: **DEMO**, **IMPORTED**, **LOOP**, **SECTION**, **STEM** or **RENDER**.
- **Song**: a grid. Rows are **tracks**, columns are **sections**. The song has a **BPM** and a **key**; each section has its own **bars**, and follows the song's tempo and key until it sets its own.
- **Cell**: one track in one section. It is empty, holds a loop, or holds a **Nested section** (a grid of its own).
- A loop in a cell repeats for the whole section, stretched to the section's tempo and moved to its key.
- **Tag**: a word put on fragments to find them, like `drums` or `mood/dark`. **Collection**: a filter of the Library saved under a name.

## Start from a random song

1. On the start screen, press **Compose a starting point**. Twelve demo loops, synthesised in your browser, land in the Library, and a random song of 4 tracks × 4 sections appears. No key and no network are needed.
2. Press **Play**. Press **Reshuffle** for another song.
3. To steer the dice, set **Genre**, **Tracks** and **Sections** in the Compose panel. **More** opens **BPM** (lowest and highest), **Key**, **Nesting**, **Density** (how many cells sound) and **Variety** (how often a track changes loop). Changes apply at the next **Reshuffle**.
4. Compose draws from what the Library shows: its **Genre**, **BPM** and **Key** are the Library's own filters, and every other filter of the Library (search, instrument, meter, tags, a collection) counts too. A line in the panel says the whole filter and how many loops it lets through. Only loops go in: no one-shot, no section or whole song.
5. To get a song back, type its **Seed** under **More** and press **Use seed**: the same seed and settings always give the same song.
6. If you edited the song by hand, Reshuffle asks first: **Keep it** or **Replace**.

With loops of your own in the Library, the start screen offers **Compose from your library** instead. **Start with an empty grid** skips the dice.

## Listen

1. **Play** plays every section in order and becomes **Stop**. The clock shows where you are: `0:12 / 1:09`. The grid follows the playhead.
2. The ▶ in a section header plays that section alone. With ↻ on (the default) it goes round until stopped.
3. The ▶ on a Library row previews that fragment.
4. Only one thing plays at a time: starting one stops the other.
5. On a track, **M** mutes, **S** solos and the slider sets the volume. All three work while the song plays, and so does every edit of the grid.
6. The strip above the grid is the whole song at a glance: press a block to bring that section into view.
7. **Shift+click** plays from a point, wherever time runs across: a cell (its waveform or anywhere on it, empty cells and the small map of a nested section included), a block of the strip above the grid, the waveform of a Library row, the waveform of a rendered song. While the grid plays, the sound jumps there and goes on, round the loop when a section loops; shift+click in another section while one section plays on its own switches to that one. Stopped, the grid keeps a still line where you clicked and **Play** (or Space) starts from there; **Home** takes it back to the start. In the Library and the Render dialog, shift+click plays at once from that point.

## Put a loop in a cell

Three ways, all of them work with a mouse, a finger or the keyboard:

- **From the Library**: press **To grid** on a fragment, then press the cells it goes in (**Put here**, or **Replace** on a full one). The loop stays in hand for as many cells as you like; **Done** or Escape ends it.
- **From the cell**: press **+ Loop** on an empty cell. The Library comes up; press **Use** on a fragment.
- **By dragging**: drag a fragment from the Library onto any cell.

Then:

- **×** on a cell clears it.
- **⋯** on a cell has **Tweak…** (see [Tweak a cell or a clip](#tweak-a-cell-or-a-clip)), **Move to…** and **Copy to…**: for a move or a copy, choose one, then press the cell it goes to. Dragging a cell onto another with **Alt** held moves it; with Ctrl held as well when you drop it, it copies. Without Alt a cell does not drag: a plain press and move does nothing.
- **+ Track** adds a row, **+ Section** a column. Their names are fields: click one to rename it.

Under the waveform, a cell says how its loop is fitted: `2 bars` is one pass of the loop, `×0.90` its speed in this section, `+4 st` its shift in semitones. Press the line to read it in words. A speed beyond ×0.75 or ×1.33, or a shift of more than 5 semitones, shows in amber: the loop still plays, but it no longer quite sounds like itself. A loop off its bars shows the same mark as its Library row (see [When a loop is off its bars](#when-a-loop-is-off-its-bars)).

## Shape the sections

1. The song's **BPM** and key are in the bar above the grid, beside the clock. Every section follows them until it sets its own.
2. In a section header, set **bars** (1 to 256), **BPM** (20 to 400) and the key. Press Enter or click away to confirm. A value the section follows is drawn faint, and pointing at it says where it comes from; typing a tempo or picking a key gives the section its own, which stays when the song's changes.
3. Every loop in the section follows: stretched to the new tempo and moved to the new key by the shortest interval. Drums are never transposed. With **No key**, nothing is.
4. **⋯** in the header has the rest:
   - **Follow the song**, on a section with a tempo or key of its own: it takes the song's again, and changes with them.
   - **Duplicate**: an independent copy right after the section.
   - **Repeat ×2** (then ×3, up to ×16): the section plays that many times in a row and stays one section to edit. The count shows in the header, where you can type it. **Play once** takes it back.
   - **Move left** and **Move right**.
   - **Export WAV**: this section alone, once through.
   - **Remove section**.

## Tweak a cell or a clip

A few turns on top of how the section fits a loop. Each change is a step, undone like the others; **Reset** takes the whole tweak back.

- **One cell**: **⋯** on the cell → **Tweak…**. **Semitones** moves the loop up or down (up to 12) on top of the move to the section's key; **Keep original key** leaves it in its own key, so only those semitones move it; **Time** plays it at **Half time** or **Double time**; **Gain** makes it louder or softer, in dB. Other cells that hold the same loop stay as they are. What a cell changes shows on its line: `½ time`, `own key`, `+2 st`, `−3 dB`.
- **A clip, everywhere it plays**: **⋯** on its Library row → **Tweak…**. **Gain** sets its level in every cell, before a cell's own gain; **Keep formants when shifted** keeps a voice sounding like a voice when it is moved to another key.

A nested section can be tweaked like a loop.

## Build a section inside a cell

![Inside a nested section: the path at the top leads back](images/nested.png)

1. On an empty cell, press **Nest a section**. The cell becomes a **Nested section** with one track and one section, ready for a loop.
2. Press **Open** on it to zoom in. The path at the top says where you are: **Song / Verse / Bass**.
3. Inside, work as usual: tracks, sections, loops, and **Compose**, which fills only this section.
4. Play, the clock, **Export WAV** and **Render** refer to the level in view.
5. To go back up, press a step of the path, press Escape, or use the browser's Back button. The level is in the address, so a reload stays where you were.
6. Outside, the nested section plays as one loop, fitted to the tempo and key of the section that holds it. Inside, its tempo and key (in the bar above the grid) follow that section until you set its own; **Follow** beside them takes them back. If it is longer than its cell, only the first bars play there, and the line under the path says so.

## Bring your own loops

1. Press **Import**, or drop MP3 or WAV files on the Library. A dropped folder brings every file in it, each tagged `pack/<folder name>`.
2. What the files say of themselves is read for you. First the tags written inside them: the ACID chunk of a WAV (tempo, beats, meter) and the ID3 frames of an MP3 (tempo, key, genre). Then the name: `Drill 90BPM 4Bars Sub Loop Am.wav` gives 90 BPM, 4 bars, A minor, the genre drill and the instrument sub. Where the two disagree, the tags win. A file already in the Library is not imported twice.
3. On the fragment's row, check tempo, key, instrument, bars and meter. Click the tempo to type another (Enter confirms, Escape keeps the old one); **÷2** and **×2** fix one read at half or double. Choose the key and the meter from their menus, and type a genre in the field beside the name. Pointing at a value says where it comes from.
4. **⋯** on the row has **Tags…**, **Tweak…**, **Rename**, **Split into stems…** and **Delete**. Deleting a fragment empties the cells that play it, and says how many; **Undo** brings everything back.
5. The search box finds every word a row shows: name, badge, instrument, genre, key, tempo, bars, meter, tags; and where it came from (file name, brief) and what the generator said of it.

## Import loops from ElevenMusic Sounds

The ElevenLabs API has no endpoint for the Sounds catalogue, so stemloom cannot search it for you. The way in is a download:

1. Press **Find more on ElevenMusic Sounds ↗** under the Library (it also shows when a search finds nothing). The site opens in a new tab.
2. Download the loops you want there.
3. Drop the files on the Library, or press **Import**.
4. Pack names such as `Drill 90BPM 4Bars Sub Loop Am.wav` carry tempo, bars, key, instrument and genre, so the fragments arrive with their values **declared** and fit any section at once. If a name says less, set what is missing on the row (see below).

## Declared, estimated, unknown

Every value of a fragment (tempo, bars, meter, key, instrument, genre) says how much it can be trusted, and pointing at it says who says so: "Declared by the file name.", "Estimated from the generator: likely."

| State | How it shows | Where it comes from | What the grid does |
|---|---|---|---|
| **Declared** | plain figures: `90 BPM`, `Am`, `4/4` | you, the tags in the file, the file name, the brief of a generation, the demo pack; a stem takes the values of the fragment it was separated from | stretches and transposes exactly |
| **Estimated** | `~` before it in the Library; in a cell, in amber: `~90 BPM` | what the music model said of a section it made (see [Generate](#generate-with-elevenlabs)); the bars its length lasts at a tempo you typed; or a fragment of unknown tempo placed in a section: its length is read as the 1, 2, 4, 8 or 16 bars closest to it at that section's tempo | stretches by the guess, and flags the cell |
| **Unknown** | in the Library: `?`, `Key?`, a meter of `4/4?` (read as 4/4); in a cell: `key?`, or **Tempo unknown** | nothing to go by: nothing in the file's tags or name, or a length no loop has (a one-shot, a whole song) | plays a loop of unknown key untransposed; a cell whose tempo cannot even be guessed stays silent and says why |

To settle it, set the value on the fragment's row in the Library: it becomes declared by you, and every cell that plays the fragment follows. An estimate never replaces a declared value. Drums and percussion need no key: they are never transposed.

## When a loop is off its bars

Bars, beats per bar and tempo make a length: 4 bars of 4/4 at 90 BPM last 10.67 s. When the length of the audio does not agree with what is declared, the row says so with a chip, and the cells that play the loop show the same mark.

| Chip | What it means | What happens |
|---|---|---|
| none | within 1 % of its bars, or up to 12 % short (its end was silence) | plays as it is |
| `↔ +5 %` | 1 to 12 % longer than its bars: a cut a little long | stretched to last its bars exactly, as it is fitted to its section |
| `+5 % kept`, in amber | the same, kept as cut | what overruns its bars is cut off |
| `+30 % off`, in amber | further off: its tempo or its bars are likely wrong | nothing is stretched |
| `= 90 BPM` | only its bars are declared: they give this tempo | plays at that tempo |

Press the chip for the choices, each one step: **Stretch to its bars** or **Keep as cut**, the tempo its bars give, half or double the tempo, or the bars it really lasts. Only what would make it agree is offered.

## Tags, filters and collections

**Tags**

- Tags are words put on fragments, as many as you like: `drums`, `favourites`, `mood/dark`. A slash groups them, like a folder that a fragment does not have to be in alone: `mood/dark` and `mood/warm` sort together. Each tag has a colour, picked from its name until you pick another.
- On a row, press its tags (or **⋯** → **Tags…**) to open the editor: type a tag and press **Add**, **×** takes one off, **Colour** picks its colour, **Rename** renames it on every fragment that has it, and in the collections that ask for it.
- To tag many rows at once, press **Select** above the Library. Tick the rows (**All** and **None** act on those in view), type a tag, then **Tag** or **Untag**.
- A folder dropped on the Library tags its files `pack/<folder name>`. The demo loops come tagged with what they play (`role/groove`, `role/harmony`, `role/melody`) and how they feel (`mood/…`).

**Filters**

Under the search box: genre, instrument, tempo (lowest and highest), key, meter and kind (**Loops**, **One-shots**, or **Long** for sections and songs, read from the length). **Filter by tag…** adds a tag, with a rule before it: **has** (every row shown has it), **any of** (each row shown has one of these) or **not** (no row shown has it). **Clear** takes every filter off. The same filters are the ones Compose draws from.

**Collections**

With some filters on, **Save as collection** keeps them under a name. The collection's button, at the head of the Library, puts them back with one press, and is pressed while they are the ones in use; **×** removes it, and its fragments stay. A fragment joins a collection by matching it, for example by being tagged, not by being put in it.

## Generate with ElevenLabs

Everything above works without a key. Generating needs your own ElevenLabs API key.

1. Press **API key**, paste the key and press **Use key**. Use a restricted key: Music Generation and Sound Effects only, with a credit limit and an expiry. The key stays in the tab's memory; tick **Remember on this device** only if you want it next time, and **Forget key** removes it. It is sent to `api.elevenlabs.io` and nowhere else.
2. Press **Generate** in the Library.
3. **Loop** tab: describe the **Sound**, set **BPM**, **Key** and **Bars**, press **Generate loop**. It is made by Sound Effects as a seamless loop.
4. **Section** tab: fill **Style**, **Instruments**, **Mood**, **BPM**, **Key** and **Bars**; tick **Vocals** for a voice, with **Language** and **Lyrics**. **Prompt** shows the text that will be sent. Press **Generate section**.
5. The new fragment lands in the Library with the tempo and key you asked for, declared. A section also comes with what the model says of it: its first genre becomes the section's genre, as an estimate, unless one is declared; under the row, **Generator says** offers its other genres as tags and its title as a name, each put on with one press. Pointing there reads the model's description, and the search box finds its title and description.
6. **Split into stems…**, in a fragment's **⋯** menu, separates it into **Vocals + instrumental** or into six parts, one new fragment per part. Silent parts are left out, and the row says which. It spends credits.

## Render with ElevenMusic

![The Render dialog, without a key: a free preview](images/render.png)

The grid plays your loops glued end to end. **Render with ElevenMusic** hands the song to the music model for a performance of it.

**What it does**

1. Exports the mix of the grid in view, as you hear it (muted tracks left out).
2. Uploads it to ElevenLabs.
3. Asks the model to compose it again from a plan: the inside of each section is kept, and a 3-second transition is generated across each joint between sections, in the style of the two sections it joins.
4. Gives you the result to **Play** (shift+click on its waveform plays from that point) and **Download**, and adds it to the Library with a **RENDER** badge and its provenance.

Before anything is sent, the dialog shows the length, the number of transitions and the estimated cost in credits, and waits for your press.

**What it does not do**

- It does not return your mix with only the joints retouched. The model plays the whole song again: sounds and rhythm are kept, the audio itself is new from the first bar to the last.
- It does not bridge more than 14 joints in one request. The joints where tempo, key or genre change go first; the dialog names the ones left as they are.
- It does not know the exact cost: the figure is an estimate, counted once for the upload and once for the composition.
- It does not change the grid. The render is a new fragment; your song stays as it was.

**Without a key** the same button makes a **free preview** in your browser: your mix, faded at each joint. Nothing is sent and nothing is spent. It shows how the feature works; it is not the model.

## Undo, export and keep your work

- Every change of the grid and every correction in the Library (a value, a tag, a colour, a collection, a tweak) is a step. **Undo** and **Redo** are the two arrows in the header. A composed song is undone in one step. Fragments coming into the Library are not steps: undo never takes audio away.
- Whatever takes something away (a section, a track, a cell, a fragment, **New song**) says so in a notice with its own **Undo**.
- **Export WAV**, beside Play, saves the mix of the grid in view.
- **Project → Export** saves everything (fragments, audio, the song and its history) in a `.zip`. **Project → Open** loads one in place of the current project; this is the one thing that cannot be undone, so it asks first.
- The project lives in this browser and survives a reload, but a browser may clear it. Export it to keep a copy.

## Install it as an app

stemloom can be installed from the browser, like an app: the install button in the address bar (Chrome, Edge), **Add to Home Screen** (Safari on iPhone and iPad), **Install** in the browser's menu (Android). It then opens in its own window, and once it has been opened online it opens without a network too: everything works offline but what needs ElevenLabs (generation, Render) and the video. Online, it always opens the latest version.

## Shortcuts

| Key | What it does |
|---|---|
| Space | Stops what plays, or plays again the last thing played: the song, a section or a Library fragment |
| Ctrl+Z (⌘Z on a Mac) | Undo |
| Ctrl+Shift+Z or Ctrl+Y (⌘⇧Z) | Redo |
| Home | Takes the cursor back to the start of the grid: the next Play starts there, and a grid playing jumps there |
| Shift+click | Plays from that point: a cell, the strip above the grid, a waveform in the Library or the Render dialog |
| Escape | Steps back from the nearest thing: puts back the loop being placed, then closes Compose, then goes up one level; closes an open menu, panel or dialog |
| Arrow keys | While placing a loop: move among the cells it can go in |
| Enter | Confirms a field; in a cell being offered, puts the loop there |
| Alt while dragging a cell | Drags it: a cell does not drag without Alt |
| Ctrl while dropping a cell (Alt held) | Copies instead of moving |
| Browser Back | Goes up one level from a nested section |

In a field you are typing in, keys type: Space, Ctrl+Z and Escape keep their usual meaning there.

## Tips

The app shows a one-line tip the first time each of a few moments comes: your first song, your first Play, your first edit. A tip never blocks anything; **Got it** sends it away. **?** in the header has **Show tips again** and a link to this guide.

The first time you open the app, the start screen also invites you to a [1:50 video](https://youtu.be/Op7f7E9ur6g) of the whole thing. **Not now**, or starting a song, sends the invitation away for good; **?** → **Watch the video** opens it at any time. The video plays from YouTube, inside the app, and nothing is loaded from YouTube until you press play.
