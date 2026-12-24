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
  /** When it was taken. The header shows it while scrolling. */
  date?: Date;
  /** Shown in the corner, such as "0:14". */
  duration?: string;
  /** An element shown in the other corner, such as a lock. Called for each tile. */
  badge?: () => Element;
  /** Draw something else than a picture, such as a document. Called for the grid and the viewer. */
  render?: (place: 'grid' | 'viewer') => Element;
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
  run: (item: T, viewer: { close(): void }) => void;
}

export interface ViewerOptions<T extends Photo> {
  index: number;
  look?: Look;
  /** Two short lines at the top. */
  title?: (item: T, index: number, total: number) => { title: string; detail?: string };
  /** The details, shown by swiping up or with the button. Leave out for no details. */
  info?: (item: T) => Element;
  /** Show the details beside the picture from the start on wide screens. */
  infoOpen?: boolean;
  actions?: readonly ViewerAction<T>[];
  spring?: SpringOptions;
  /** Offer to save the frame of a video or GIF that is on screen. */
  onCapture?: (frame: Blob, item: T) => void;
  onIndex?: (index: number, item: T) => void;
  onClose?: () => void;
}
