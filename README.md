# Opening Studio

Tools for building, recording and sharing a chess opening repertoire as `.copen` files.

| Part | What it is |
| --- | --- |
| `apps/studio` | Desktop editor and 9:16 Reel recorder (Tauri v2; also runs in a browser) |
| `apps/viewer` | Read-only viewer for any `.copen` file |
| `apps/store` | Static catalog of the files in `Openings/` |
| `packages/copen-format` | File format: types, validation, codec, legality check |
| `packages/chess-ui` | Shared design tokens, board, move tree, notes |
| `Openings/` | The only source of published files: `<Opening_Slug>/<line_slug>.copen` |

## Easiest way to start on Windows

Install Node.js LTS from https://nodejs.org, then double-click `Start Opening Studio.bat`.

## Commands

Needs Node 22+ and pnpm 10.

```bash
pnpm install
pnpm sync:openings   # rebuild the published copies and openings-index.json
pnpm test
pnpm typecheck
pnpm build           # all three apps
```

```bash
pnpm start           # all three at once
pnpm dev:studio      # http://localhost:5173
pnpm dev:viewer      # http://localhost:5174
pnpm dev:store       # http://localhost:5175
```

## Publishing an opening

1. Save the study in Studio. Started with `pnpm start` or the Windows start file, it saves straight into `Openings/` in any
   browser and refreshes the local store. The desktop app asks for the folder once.
2. Add a changelog line under **Details**.
3. Run `pnpm build:site` and upload `apps/store/dist` to any static host. It contains the store, with the viewer at `/viewer/`.

To swap a file, save over it and build again. The date, changelog and download link follow the file. Generated copies under
`apps/*/public` are not committed. If one file is damaged, the sync names it and changes nothing.

To host the viewer elsewhere, build the store with `VITE_VIEWER_URL=https://viewer.example.com/` and let that origin fetch
the store's files (CORS).

## Viewer website

GitHub Pages serves `docs/`, a built copy of the viewer, at https://vedanthnayak.github.io/opening-studio/. After changing
the viewer, run `pnpm publish:viewer`, commit and push.

## Desktop app

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system, then:

```bash
pnpm tauri dev
```

```bash
pnpm tauri build
```

The app saves studies in `Documents/Opening Studio` unless another folder is chosen.

To build the Windows installer on Debian or Ubuntu, run `sudo apt install mingw-w64 nsis`,
`rustup target add x86_64-pc-windows-gnu`, then `pnpm tauri build --target x86_64-pc-windows-gnu --bundles nsis`.

Installers land in `apps/studio/src-tauri/target/release/bundle/`. Each system builds only its own installers. The `.copen`
association is registered when the app is **installed**, not by `tauri dev`.

- **Windows:** install Visual Studio C++ Build Tools and WebView2. Run the generated `.msi` or `-setup.exe`. Unsigned
  installers show a SmartScreen warning.
- **macOS:** run `xcode-select --install`. Drag the app from the `.dmg` to Applications and open it once. If another app
  claims `.copen`, use Get Info, Open with, Change All. To give it to others, sign and notarize it with an Apple Developer ID.
- **Debian and Ubuntu:**
  `sudo apt install libwebkit2gtk-4.1-dev librsvg2-dev libxdo-dev libssl-dev build-essential`, build, then install the
  `.deb` with `sudo apt install ./<file>.deb`. If files do not open, run
  `xdg-mime default "Opening Studio.desktop" application/x-copen`.

Recording depends on the system web view. Where it cannot record, Reel mode says so; use Studio in Chrome or Edge instead.

## The `.copen` format

`COPEN01`, a version byte (`1`), a flags byte (bit 0: gzip), then UTF-8 JSON. The schema is in
`packages/copen-format/src/schema.ts`. Files are not encrypted or locked. Unknown keys are dropped on save, so engine lines
cannot end up in a file. A move can name a sound effect; the author's own clips are stored under `sounds`. Scores are centipawns from White's side.

## Third-party work

- [Stockfish.js](https://github.com/nmrugg/stockfish.js), **GPL-3.0**. Its license is copied next to the engine. Anyone who
  distributes a Studio build must meet the GPL's terms for it.
- Chess pieces by Colin M.L. Burnett, CC BY-SA 3.0, recoloured.
- Wood sounds by [Kenney](https://kenney.nl/assets/impact-sounds) and effects from the
  [SFX Kit by Wyzowl](https://github.com/wyzowl/sfx-kit), CC0. Clips that authors add stay in their own files.
- Book positions from the [Lichess openings list](https://github.com/lichess-org/chess-openings), CC0.
- [Figtree](https://github.com/erikdkennedy/figtree), OFL-1.1.
