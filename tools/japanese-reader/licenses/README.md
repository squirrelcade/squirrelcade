# Licences of what the Japanese reader's image contains

The reader's own code is part of Squirrelcade: AGPL 3.0, https://github.com/squirrelcade/squirrelcade/blob/main/LICENSE.
Everything else in the image is other people's work, used unchanged:

| What | Version | Licence | Where its text is |
| --- | --- | --- | --- |
| PP-OCRv6 small, the two reading models, by PaddlePaddle | fixed in `models.mjs` | Apache 2.0 | `apache-2.0.txt` |
| ONNX Runtime (`onnxruntime-node`, `onnxruntime-common`), by Microsoft | 1.31.1 | MIT | `onnxruntime.txt`; the parts it's made of: `onnxruntime-parts.txt` |
| sharp (`sharp`, `@img/sharp-*`), by Lovell Fuller and others | 0.35.6 | Apache 2.0 | `apache-2.0.txt` |
| libvips and the libraries built into it (`@img/sharp-libvips-*`, and inside `@img/sharp-wasm32`) | 1.3.5 (libvips 8.18.8) | LGPL 3.0 or later; its parts have their own | `lgpl-3.0.txt`, which adds to `gpl-3.0.txt`; the parts: `libvips-parts.md` |
| The smaller npm packages | `package-lock.json` | MIT, Apache 2.0, BSD 3-Clause, ISC or 0BSD | in each one's folder in `node_modules` |
| Node.js | 22 | MIT; its parts have their own | `/usr/local/LICENSE` in the image |
| Debian, the base system | 12 | each package has its own | `/usr/share/doc/<package>/copyright` in the image |

libvips is a separate file that sharp loads, so it can be replaced with another build of it. Its source, and the
scripts that build this version: https://github.com/lovell/sharp-libvips/tree/v1.3.5 and https://github.com/libvips/libvips.

Building the image for yourself asks for nothing more. Before a built image is published for others:

- `libvips-parts.md` names the licence of each library inside libvips, but for most it only links to the text or gives
  the licence's name. Add their texts, with their copyright lines.
- Offer the source of the LGPL parts at the same versions, not only links to other people's pages.

When a package or a model changes version, check this table and its files again.
