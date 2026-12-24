# Shoebox

Use the [code map](README.md#code-map) to find things.

## Behaviour to preserve

- While something follows a finger, only `transform`, `opacity` and `clip-path` change.
- Movement goes through springs that a new touch can catch. Timed transitions are for colours and fades.
- Touch events keep going to the element they started on. Tiles come and go, so a gesture that outlives a tile must listen on the touched element itself.
- Nothing in here knows about an app: no routing, no fetching, no text about locks or accounts.
- Whatever a mount or open adds has to be gone after `destroy()` or `close()`.

## Verify

`npm run check`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build`. Test gestures with real touch input, not synthetic events.

## Commits

One change per commit, a one-line message, no attribution trailers.
