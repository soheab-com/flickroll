import type { MenuSection } from './menu.js';
import type { SpringOptions } from './spring.js';

export interface Photo {
  /** Stable and unique. */
  id: string;
  /** The full picture. For a video, its still. */
  src: string;
  /** A small version for the grid and the filmstrip. Defaults to `src`. */
  thumb?: string;
  /** Sizes to choose from in the grid, as in `<img srcset>` with `w` widths. */
  srcset?: string;
  width: number;
  height: number;
  /** What the picture shows, for screen readers. Also its name when there is no `label`. */
  alt?: string;
  /** Shown while it loads. Any CSS colour. */
  color?: string;
  /** A tiny picture shown while it loads. */
  placeholder?: string;
  /** The video to play in the viewer. */
  video?: string;
  /** The animated GIF to play in the viewer. `src` is its still. */
  gif?: string;
  /** A short, silent and small video that plays when the pointer rests on it in the grid. */
  preview?: string;
  /** Frames of the video or GIF side by side in one picture, shown behind the scrubber. */
  frames?: { src: string };
  /**
   * Show a document in the viewer, such as `textFile()` or `pdfFile()` from `@soheab-com/flickroll/files`. Called when
   * the item is near, so nothing is loaded before that. Give it a `render` for the grid.
   */
  document?: (look: Look) => DocumentView;
  /** When it was taken. The header shows it while scrolling. */
  date?: Date;
  /** Shown in the corner, such as "0:14". */
  duration?: string;
  /** An element shown in the other corner, such as a lock. Called for each tile. */
  badge?: () => Element | null;
  /** Draw something else than a picture, such as a document. Called for the grid and the viewer. */
  render?: (place: 'grid' | 'viewer') => Element;
}

/** Something to read. It scrolls by itself and brings its own controls. */
export interface DocumentView {
  readonly element: HTMLElement;
  readonly controls?: HTMLElement;
  /** It's the one on screen now. */
  show?(): void;
  /**
   * The viewer sets this. Call it while two fingers make the file smaller than its usual size, with how much smaller
   * (0 to 1) and where they are, and with null when they lift. It then shrinks back into the grid, as a picture does.
   */
  squeeze?: (scale: number | null, at?: { x: number; y: number }) => void;
  destroy(): void;
}

export type Shape = 'square' | 'whole';
export type Look = 'glass' | 'material';

export interface GridOptions<T extends Photo> {
  items: readonly T[];
  label?: string;
  look?: Look;
  /** Squares, or whole pictures in rows. */
  shape?: Shape;
  /** Space between pictures, in px. Defaults to 2, or 4 for the Material look. */
  gap?: number;
  /** The zoom steps for a grid of this width, largest pictures first. */
  steps?: { square?: (width: number) => readonly number[]; whole?: (width: number) => readonly number[] };
  /** Which step to start at. Defaults to the second. */
  step?: number;
  selectable?: boolean;
  /**
   * What holding a picture or right-clicking it offers. It gets the whole selection when the picture is part of one.
   * The finger can slide on to a choice
   * and let go there. Without this, holding starts a selection right away.
   */
  menu?: (items: T[], tile: HTMLElement) => MenuSection[];
  /**
   * Say where a new day, week, month or year begins. Which one depends on how far it's zoomed out. Only shown while the
   * items are in order of `date`.
   */
  dates?: boolean | { locale?: string };
  /**
   * Keep zooming in at the largest size until one picture is left, which then opens. False stops at the largest size.
   * Default true.
   */
  zoomToOpen?: boolean;
  /** Pinching, or Ctrl and the wheel, changes the size of the pictures. Default true. The + and - keys always do. */
  pinch?: boolean;
  spring?: SpringOptions;
  onOpen?: (index: number, item: T) => void;
  onSelect?: (state: { selecting: boolean; items: T[] }) => void;
  /** Called while scrolling with the items on screen. */
  onView?: (items: T[]) => void;
}

export interface ViewerAction<T extends Photo> {
  id: string;
  label: string;
  /** An `<svg>` as text. */
  icon: string;
  /** Which group of the toolbar. Defaults to `middle`. */
  place?: 'start' | 'middle' | 'end';
  /** For something that is on or off, such as a favourite. Its icon fills when it's on. */
  on?: (item: T) => boolean;
  /** Leave it out for some items, such as a download that isn't allowed. */
  shown?: (item: T) => boolean;
  /** A key that does the same, such as `f` or `Delete`. */
  key?: string;
  run: (
    item: T,
    viewer: {
      close(): void;
      float(): Promise<boolean>;
      canFloat: boolean;
      /**
       * Take the current item away: it falls into the button and the next one comes in. `commit` has to give the grid
       * its new items. Closes only when nothing is left.
       */
      remove(commit: () => void): Promise<void>;
    },
    button: HTMLElement,
  ) => void;
}

export interface ViewerOptions<T extends Photo> {
  index: number;
  /** Be there at once instead of growing out of the grid, for going back to a picture after a reload. */
  instant?: boolean;
  look?: Look;
  /** Two short lines at the top. */
  title?: (item: T, index: number, total: number) => { title: string; detail?: string };
  /** The details, shown by swiping up or with the button. Leave out for no details. */
  info?: (item: T) => Element;
  /** Show the details beside the picture from the start on wide screens. */
  infoOpen?: boolean;
  /**
   * How far the picture reaches under the details on phones, in pixels, for details on see-through glass. By default it
   * stays above them.
   */
  infoUnder?: number;
  /** The details on a phone moved: their panel, and how far it is open, from 0 to 1. For dressing it up. */
  onInfo?: (panel: HTMLElement, open: number) => void;
  actions?: readonly ViewerAction<T>[];
  /**
   * Pinch a picture or file smaller to put it back in the grid. False springs back to the whole picture instead.
   * Default true.
   */
  zoomToClose?: boolean;
  /** Pull a picture down to put it back in the grid. Default true. */
  pullToClose?: boolean;
  /** Swiping past the last or first picture goes back to the grid. False only gives a little there. Default true. */
  swipeToClose?: boolean;
  /** How many times its size a picture can be zoomed in to. 1 turns zooming in off. Default 4. */
  maxZoom?: number;
  /** Play videos and GIFs as soon as they're on screen. Default true. */
  autoplay?: boolean;
  /** The strip of small pictures along the bottom. Default true. */
  filmstrip?: boolean;
  /** What holding the picture or right-clicking it offers. Files keep the browser's own menu, for copying text. */
  menu?: (item: T) => MenuSection[];
  spring?: SpringOptions;
  /**
   * Allow pictures, GIFs and documents to float over other apps, like a video. Off by default. Start it with
   * `viewer.float()` from an action. The floating picture follows what you open next.
   */
  float?: boolean;
  /** Offer to save the frame of a video or GIF that is on screen. */
  onCapture?: (frame: Blob, item: T) => void;
  onIndex?: (index: number, item: T) => void;
  onClose?: () => void;
}
