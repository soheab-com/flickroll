# Changelog

All notable changes to this package are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). Before 1.0 the API can still change.

## [Unreleased]

## [0.2.0] - 2026-12-30

### Fixed

- Preserve viewer, filters, player and menu layout under a plain element reset.
- Give viewer details their own configurable padding and default heading and paragraph styles.
- Stack the viewer above a fixed Liquid Glass Navbar and below a Liquid Glass Sheet.

## [0.1.0] - 2026-12-25

### Added

- A grid you can pinch, from dates by the year down to one picture that opens, as squares or as whole pictures in rows. Only pictures near the screen exist, so thousands are fine.
- Selecting by holding, swiping across, dragging a box, or with Shift, Ctrl and Command.
- A menu for holding or right-clicking a picture, where you can slide on to a choice and let go.
- A viewer whose pictures grow out of the grid and shrink back into it: swipe, pull down to close, pull up for details, zoom, and a filmstrip to scrub along. Each can be turned off.
- Two looks, Liquid Glass and Material Expressive, and room for a see-through details panel (`infoUnder`, `onInfo`).
- Deleting that asks first and lets the picture fall into the bin.
- Players for videos and GIFs: scrubbing, single frames, speed, repeat, picture in picture and saving a frame.
- `@soheab-com/flickroll/files`: text, code, CSV and PDF files that open like pictures, without running anything in them.
- `@soheab-com/flickroll/locks`: screens for choosing who can open something, and for visitors who can't yet.
- A header with filters, dates that fit the zoom, and `readQuery`, which understands a search written as a sentence.
- Swiping back from anywhere on a page, as iPhones or Android do it.
- The place, zoom, filters and open picture come back after a reload.
- Ticks under the finger on Android and iPhones, and a status bar that shows the pictures' blur or colour.
- `watchUnder`, for floating glass that bends the pictures under it in Safari.
- Support for the keyboard, screen readers, Reduce Motion and Reduce Transparency.

[0.2.0]: https://github.com/soheab-com/flickroll/releases/tag/v0.2.0
[0.1.0]: https://github.com/soheab-com/flickroll/releases/tag/v0.1.0
