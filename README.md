![Flickroll: flick through your camera roll](site/social.jpg)

# Flickroll

**Flick through your camera roll.**

A photo library for the web that works like the one on your phone. A grid you can pinch, swipe across to select, and a viewer you can throw around. Plain TypeScript and CSS with no dependencies, so it works with any framework or none.

It comes in two looks: Liquid Glass, after iOS, and Material Expressive, after Android. Each brings its own way to go back.

**[Start page](https://soheab.com/flickroll/)**, **[demo](https://soheab.com/flickroll/demo/)**, **[docs you can play with](https://soheab.com/flickroll/docs/)** and a **[builder](https://soheab.com/flickroll/builder/)** that writes the code for you

> Not on npm yet. The API can still change.

## Quick start

```sh
npm install github:soheab-com/flickroll#v0.2.0
```

```ts
import { mountGrid, openViewer } from '@soheab-com/flickroll';
import '@soheab-com/flickroll/flickroll.css';

const grid = mountGrid(document.querySelector('#photos')!, {
  items: [{ id: '1', src: '/1.jpg', thumb: '/1-small.jpg', width: 3000, height: 2000, alt: 'A boat at sea' }],
  selectable: true,
  onOpen: (index) => openViewer(grid, { index, info: (photo) => describe(photo) }),
});
```

## What it does

**Grid**
- Pinch, or Ctrl and the wheel: pictures follow your fingers and blend into the next size. Zoom in until one picture is left and it opens (`zoomToOpen: false` turns that off). The page itself never zooms.
- Squares, or whole pictures in rows.
- Select by holding, swiping across, dragging a box, or with Shift, Ctrl and Command.
- Holding a picture lifts it and opens your `menu`; right-clicking opens it at the pointer. You can slide on to a choice and let go there; letting go anywhere else closes it.
- Only pictures near the screen exist, so thousands are fine.

**Viewer**
- Pictures grow out of the grid and shrink back into it.
- Swipe from anywhere on the screen, not only on the picture. Past the last one you go back.
- Pull down to close, up for details that follow your finger, double-tap or pinch to zoom, scrub along the filmstrip. Pinch a picture or file smaller and it goes back into the grid.
- Every one of those can be turned off: `zoomToClose`, `pullToClose`, `swipeToClose`, `maxZoom`, `autoplay` and `filmstrip`.
- An action can be left out for some items with `shown`, such as a download that isn't allowed.
- `remove()` lets the picture fall into the button that was pressed, opens the bin for it and goes on to the next. `confirmFrom` asks first, from the same button. A selection in the grid falls in the same way with `toss()`.
- Every movement is a spring you can catch midway.

**Locks**
- `@soheab-com/flickroll/locks` has the screens for locked pictures: a form for what a lock asks for (`mountLockEditor`), with saved locks to choose from, and the page for who isn't let in yet (`mountGate`). A password, Discord people, a Discord server and your own devices are ready to use, and you can add kinds of your own.
- Only the screens. Whether someone may pass is for your server to check, or a lock is just for show.

**Videos and GIFs**
- Play, scrub over a strip of frames, step one frame at a time, 0.25× to 2×, sound, repeat, picture in picture, and save the frame on screen. Hold the picture for double speed.
- GIFs get the same controls, through a small decoder of its own. Browsers can't pause a GIF.
- In the grid a video plays silently when the pointer rests on it, if you give it a `preview`.

**Files** (`@soheab-com/flickroll/files`)
- Text and code with colours for about 60 kinds of files: line numbers, finding, wrapping, copying, tidied JSON, and CSV as a table. PDF pages through Mozilla's [pdf.js](https://github.com/mozilla/pdf.js), which you install yourself and which loads when the first PDF opens.
- Nothing in a file runs. Text goes on the page as text, never as HTML, and scripts, forms and links in a PDF are never loaded.

**Picture in picture** for pictures, GIFs and files, if you turn on `float`. It follows what you open next.

**Header, filters and search**
- `mountHeader` floats over the pictures: a title with how many there are, or from when they are while you scroll. Its letters turn light over dark pictures.
- Says a day, a week, months or years, whichever fits what is on screen. With `dates` the grid also labels where a new one begins, and zooming out goes from days to years.
- A tap on the title goes back to the top.
- Filters add up. Their menus show how many pictures each choice leaves and stay open while you choose. The row steps aside when you scroll down.
- `readQuery` turns a sentence such as "videos from last month over 5 mb" into filters, a date and a size, and hands back the words it didn't use. English only for now.

**On a phone**
- `tick()` gives a small tick under the finger, and Flickroll uses it for its own buttons. On Android it also ticks while selecting, scrubbing and pinching. iPhones allow one tick per tap or as the finger lets go, and ticks along something that doesn't scroll, like the scrubber or an open picture. In a grid they can't tick while the finger is down, because that keeps the page from scrolling. How it works there isn't official and can stop with an update; the ideas come from [ios-haptics](https://github.com/tijnjh/ios-haptics) and [vibration](https://github.com/ilyassesalama/vibration), both MIT. `setHaptics(false)` turns it off.
- `watchUnder` tells which pictures lie under a floating bar and makes light copies of them, for glass that bends in Safari. It fits the `refractionSources` and `refractionCopy` of [Liquid Glass Navbar](https://github.com/soheab-com/liquid-glass-navbar).
- `edges` decides what the status bar shows while pictures scroll under it: blurred pictures, their colour, or nothing. Safari ignores `theme-color`, so this works through what touches the edge of the page. `edgeColor()` reads the colour of a picture's edge, for a page that starts with one.

**Remembering**
- `recallPlace` and `keepPlace` bring someone back after a reload: the same picture at the top, zoom, filters, sort, and the picture that was open. The grid also keeps its place when a phone is turned.

**Going back**
- `mountBackGesture` adds a swipe back to any page, from anywhere on it. `slide` is how iPhones do it, `predictive` is Android's, with the shrinking page and the arrow.
- `snapshot` makes the picture of the previous page that shows behind it.

Keyboard, screen readers, Reduce Motion and Reduce Transparency are supported.

## Going back

```ts
import { mountBackGesture, snapshot } from '@soheab-com/flickroll';

// When leaving a page:
previous = snapshot(page);

mountBackGesture({
  page,
  style: 'slide',
  preview: () => previous,
  onBack: () => router.back(),
});
```

Mark bars that are fixed to the screen with `data-flickroll-fixed`, and sticky ones with `data-flickroll-fixed="sticky"`, so they stay in place while the page moves.

Swipes that start within 20 pixels of the edge are left to the browser: iOS Safari and Android have their own gesture there and don't let a website replace it.

## Files

```ts
import { filePreview, pdfFile, textFile } from '@soheab-com/flickroll/files';

const items = [
  {
    id: 'a', src: '', width: 3, height: 4, alt: 'thumbs.py',
    render: () => filePreview('thumbs.py', firstLines),
    document: textFile({ url: '/files/thumbs.py', name: 'thumbs.py' }),
  },
  {
    id: 'b', src: '', width: 3, height: 4, alt: 'guide.pdf',
    render: () => filePreview('guide.pdf'),
    document: pdfFile({
      url: '/files/guide.pdf', name: 'guide.pdf',
      load: () => import('pdfjs-dist'), worker: '/pdf.worker.min.mjs',
    }),
  },
];
```

Flickroll never contacts anyone by itself: it only loads the addresses you give it.

## Styling

Set these on any ancestor: `--flk-surface`, `--flk-ink`, `--flk-soft`, `--flk-raised`, `--flk-accent`, `--flk-on-accent`, `--flk-glass`, `--flk-blur`, `--flk-rim`, `--flk-panel`, `--flk-scrim` (over the picture while the details are open), `--flk-page`, `--flk-quick`, `--flk-z-index`, `--flk-menu-z-index`. For Material also `--flk-tonal`, `--flk-bar`, `--flk-key`, `--flk-selected`, `--flk-arrow` and `--flk-arrow-armed`, each with an `--flk-on-…` text colour where it has text. The viewer stacks at `950` by default, above a Liquid Glass Navbar at `900` and below a Liquid Glass Sheet at `1000`. Flickroll menus stack at `1000` so they can open above the viewer.

The details panel pads the element returned by `info` and gives headings and paragraphs simple defaults. Its `--flk-info-padding` defaults to `12px 18px 20px`. Set it to `0` on an ancestor or on `.flk-info-body` if your details supply their own padding.

The `flickroll` cascade layer holds the layout and appearance. Structural spacing is protected against element resets. Use custom properties to change it, including `--flk-top-padding`, `--flk-bottom-padding`, `--flk-tools-padding`, `--flk-group-padding`, `--flk-title-padding`, `--flk-filters-padding`, `--flk-filters-margin` and `--flk-player-padding`. Use your own scoped classes for colours, type and content styling.

## Code map

| File | What it does |
| --- | --- |
| `src/layout.ts` | Where every picture goes, and which one is where. No DOM |
| `src/grid.ts` | Tiles, zooming, selecting, keyboard |
| `src/viewer.ts` | The viewer: gestures, details, filmstrip |
| `src/toss.ts` | Falling into the bin |
| `src/memory.ts` | The place to come back to after a reload |
| `src/haptics.ts`, `src/edges.ts` | Ticks, and the colour of the browser's bars |
| `src/film.ts` | The strip of small pictures under the viewer |
| `src/player.ts`, `src/gif.ts` | Video and GIF players, their controls, and reading GIF files |
| `src/header.ts`, `src/filters.ts`, `src/menu.ts` | The top of a library |
| `src/dates.ts` | Days, weeks, months and years |
| `src/files/` | Reading text and PDF files, and colouring code |
| `src/float.ts` | Picture in picture for things that aren't videos |
| `src/search.ts` | Understanding a search. No DOM |
| `src/back.ts` | Going back, the arrow, snapshots |
| `src/spring.ts` | Springs, the rubber band, finger speed |

## Website

`site/` has the start page, the docs and the builder, `demo/` a whole app built on Flickroll: a library, albums, access, share links, stats, trash and settings. It has sample files, and what visitors do stays in their own browser. The option tables in the docs are made from the types in `src/`.

`npm run build:site` builds it all into `site/dist`. soheab.com serves that folder as it is, so this puts it live. `node scripts/site.mjs scratch/site` builds it somewhere else to try first.

The photos come from Unsplash and the clips from the Blender Foundation; their names are in `demo/photos.json` and on the start page. `demo/vendor` has builds of liquid-glass-navbar and liquid-glass-sheet (MPL-2.0) and Google's material-color-utilities (Apache-2.0). Fonts are under the OFL, icons are Lucide (ISC).

`npm run build:brand` draws the icon and the social banner again from `brand/scene.js`, a small three.js scene. It takes a few minutes.

## Developing

```sh
npm install
npm run demo       # http://127.0.0.1:4173/examples/
npm run check && npm run lint && npm test
npm run test:e2e   # real touch input in Chromium
npm run build
```

## Disclaimer

Not affiliated with Apple or Google. iOS, Android and Material Design are trademarks of their owners.

## License

[MPL-2.0](LICENSE)
