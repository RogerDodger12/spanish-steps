# Spanish Steps

English-to-Spanish flashcards in three levels, built from the most common Spanish words and phrases (Latin American Spanish):

1. **Essentials** - the highest-frequency words, greetings, core verbs, numbers, everyday things.
2. **Everyday** - more words, connecting words, was/had (imperfect), "going to", commands, daily-life sentences.
3. **Conversational** - the past tense (preterite), would/could, opinions, telling a story, work, health, sayings.

The level buttons are at the top of the home screen. Search covers all three levels.

## Hosting (GitHub Pages)
Upload every file in this folder to the repo root (keep `audio.bin` and `audio_slow.bin` as they are), then enable Pages for the main branch.

## Files
- `index.html`, `style.css`, `app.js` - the app
- `deck.js` - all cards and levels
- `audio.bin` + `audio_map.js` - normal-speed Spanish audio
- `audio_slow.bin` + `slow_map.js` - slower, clearer audio (loaded the first time Slow or Medium is used)
- `pron.js` - the "Say it like" pronunciation lines
- `sw.js` - offline cache. Change `VERSION` whenever any file changes.
