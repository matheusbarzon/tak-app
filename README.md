# Tak

**English** · [Português](README.pt-BR.md)

A PWA for playing Tak against the computer at your own pace, with a move-by-move review at the end of each game.

- Boards from 3×3 to 8×8.
- 10 levels. Your rating goes up or down after every game and picks the level of the next one.
- Review: accuracy, inaccuracies, mistakes and blunders, with the move the engine preferred.
- Everything runs on the device: the engine is [Taktician](https://github.com/nelhage/taktician) compiled to WebAssembly, and games are stored in IndexedDB. There is no server.

## Install on your phone

It's an installable web app (PWA). Open the link once and add it to your home screen:

- **Android (Chrome):** menu ⋮ → **Install app**.
- **iPhone (Safari):** Share → **Add to Home Screen**.

Once installed it opens full screen and works offline. The network is only used to download updates.

### Where your data lives

Games, rating and level are stored only in the device's browser. Each device and each browser has its own history, and app updates don't erase it. Clearing the browser's data does, so use **Export** now and then, and **Import** to restore it or move it to another device. On iPhone, install it to the home screen so Safari doesn't delete the data after days without use.

## Requirements

- Go 1.22+
- Node 20+

## Commands

```sh
npm install
npm run engine       # builds engine/ → public/engine.wasm
npm run dev          # development server (reachable on the local network)
npm run build        # engine + typecheck + dist/
npm run preview      # serves dist/
npm run test:engine  # Go tests
```

## Layout

```
engine/            Go wrapper around Taktician (rules, levels, evaluation) + JS bridge
public/            engine worker, service worker, manifest, icons
src/engine.ts      worker client
src/board.ts       board, move input, stack side view
src/woodboard.ts   hybrid wooden board
src/analysis.ts    move classification
src/rating.ts      levels and rating
src/store.ts       IndexedDB, backup
src/main.ts        screens
```

## Levels

Defined in `engine/engine.go` (`Levels`). Each level combines three Taktician settings:

- maximum search depth;
- a cap on evaluated positions;
- a randomization window, which makes the bot pick among moves almost as good as the best one.

None of these limits is time based, so a level plays at the same strength on any device.

## Credits

- **Engine:** [Taktician](https://github.com/nelhage/taktician) by Nelson Elhage (MIT). It provides the rules and the AI; this project only adds a wrapper in `engine/` and compiles it to WebAssembly.
- **Go:** the standard library and `wasm_exec.js` come from [Go](https://go.dev) (BSD).
- The license texts are in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md), which is also published with the site as `licenses.txt`.

Tak was designed by James Ernest and Patrick Rothfuss and is published by Cheapass Games. This is a fan project with no affiliation to them.

## License

[MIT](LICENSE).
