# Third-party notices

## Pixelarticons

The interface icons in `src/api/ui/icons.ts` include path data from
[Pixelarticons](https://github.com/halfmage/pixelarticons).

MIT License

Copyright (c) 2019 Gerrit Halfmann

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Geist typefaces

The files `public/fonts/geist-*.woff2` are unmodified subsets of Geist and Geist Mono as published
by [Fontsource](https://fontsource.org), licensed under the SIL Open Font License 1.1. They are not
covered by the MIT License of this repository. The full license is in
[public/fonts/Geist-OFL.txt](public/fonts/Geist-OFL.txt), and a running instance serves it at
`/assets/fonts/Geist-OFL.txt`.

Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font.git)

## Pixeloid typefaces

`public/fonts/craftlogin-*.woff2` are fonts based on Pixeloid by
[GGBotNet](https://ggbot.net/fonts/), licensed under the SIL Open Font License 1.1. They are not
covered by the MIT License of this repository. The full license and copyright notice are in
[public/fonts/OFL.txt](public/fonts/OFL.txt), and a running instance serves them at
`/assets/fonts/OFL.txt`.

Copyright © 2020-2025 GGBotNet (https://ggbot.net/fonts/), with Reserved Font Name "Pixeloid".

CraftLogin changed a few letters that were hard to tell apart, so all three files are Modified
Versions of Pixeloid 1.0. They are distributed under the same license and have their own names
because "Pixeloid" is reserved.

| File                                  | Name                 | Made from          | Redrawn glyphs             |
| ------------------------------------- | -------------------- | ------------------ | -------------------------- |
| `craftlogin-mono-b94a3e3d.woff2`      | CraftLogin Mono      | Pixeloid Mono      | `l`, `i`, `j`, `m` and `@` |
| `craftlogin-sans-b2d68c53.woff2`      | CraftLogin Sans      | Pixeloid Sans      | `@`                        |
| `craftlogin-sans-bold-4ef1f611.woff2` | CraftLogin Sans Bold | Pixeloid Sans Bold | `V` and `@`                |

The fonts differ from the originals only in these points:

- The glyphs above are redrawn on the original grid of 204 units per cell, as shown below. The left
  side bearing of `l`, `i` and `j` follows the new shape, and the bold `V` is two cells wider. Every
  other advance width, the vertical metrics, the character map and all other glyphs are unchanged.
- The name table carries the new family, full and PostScript names, the note about the modification,
  the CraftLogin project as the vendor, and the original copyright and license notices.
- The modification date in the font header is updated.

```text
l      i      j      m      @       @ bold   V bold
.#...  ..#..  ...#.  .....  .###.   .####.   ##....##
.#...  .....  .....  .....  #...#   ##...#   ##....##
.#...  .##..  ..##.  ####.  #.###   ##.###   .##..##.
.#...  ..#..  ...#.  #.#.#  #.#.#   ##.#.#   .##..##.
.#...  ..#..  ...#.  #.#.#  #.##.   ##.##.   .##..##.
.#...  ..#..  ...#.  #.#.#  #....   ##....   ..####..
..##.  .###.  ...#.  #.#.#  .####   .#####   ...##...
              ...#.
              .##..
```

The first seven rows reach from the cap height to the baseline. The `@` of CraftLogin Sans has the
same shape as in CraftLogin Mono. The source files are in the history of this repository:

| Source file in `public/fonts/`      | SHA-256                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| `pixeloid-mono-2f3ecf92.woff2`      | `2f3ecf922260dd97c8997308d1a24846a8f4ec8d1e102c55d8de4ed1c54f09bd` |
| `pixeloid-sans-3a54c9da.woff2`      | `3a54c9da02bf2d1b0504c2b7e88d1c167cd94744552e793685742b6d3420c2c2` |
| `pixeloid-sans-bold-ac1b42f3.woff2` | `ac1b42f3bfc75e0ed7eea243f7c014d9dcbdc33e095027c2c4af47a7a77a2074` |
