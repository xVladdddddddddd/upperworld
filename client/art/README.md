# Art sources

Vector sources for sprites the game loads as PNGs from `client/public`.
Edit the SVG (any text editor, or Inkscape/Figma), then export a PNG with the
same name into `client/public/animals/` at the SVG's own size.

- `animals/bull.svg`, `wolf.svg`, `lizard.svg`, `scorpion.svg`: drawn for the
  remake to match the five concept-art animals (flat fills, `#494947`
  outlines 12px thick, facing down). Hostile animals have angry eyebrows.

How big a sprite is drawn in game is the `width` in `SPRITES` in
`client/src/render/animals.ts` (a multiple of the animal's hit radius).
