# Japanese page reader

A small, optional program that reads the text on scanned Japanese magazine pages. It runs on the
processor and sends nothing to an outside service. Squirrelcade works without it.
To use it, put its address in Settings > Magazines > The Japanese reader's address.

## Run it

In Docker, beside Squirrelcade: [the setup guide](../../docs/guide/connect.md#japanese-magazines-optional) has the lines for the compose file.

Without Docker, it needs Node 22 or newer. For Squirrelcade on another computer to reach it, set `HOST` to
`0.0.0.0`, and `RESTART_AFTER` to `0` unless something starts it again:

```sh
npm ci --ignore-scripts
npm run models   # downloads the two models once, about 31 MB, and checks them
npm start
```

- `GET /health` says it's up, and names the reader and its version.
- `POST /read` takes a page image as the body and answers with `width`, `height`, `seconds` and `lines`. Each line has its `text`, a `score` from 0 to 1, and its `box` (left, top, right, bottom, in the image's pixels).

It has no sign-in, so keep it on a private network that only Squirrelcade can reach.

## Settings

Each is an environment variable.

| Name | What it does | Default |
| --- | --- | --- |
| `HOST` | The address it listens on | `127.0.0.1` (`0.0.0.0` in the Docker image) |
| `PORT` | The port it listens on | `8090` |
| `THREADS` | How many processor threads a page may use; 0 lets it choose. In a container with a processor limit, set it to that limit | `0` |
| `RESTART_AFTER` | It stops after reading this many pages, to give memory back, and has to be started again: in Docker, use the restart policy `unless-stopped` (it stops without an error, so `on-failure` won't do). 0 never stops, for `npm start` on its own | `50` |
| `MODELS_DIR` | Where the models are kept | `models`, beside this file |

## Test it

`npm test` checks the parts that need no model.

## The models

PP-OCRv6 small, by PaddlePaddle (Apache License 2.0), downloaded from Hugging Face at a fixed version.
They aren't kept in this repository.

## Licences

- The models: Apache 2.0, from their pages on Hugging Face.
- ONNX Runtime, which runs them: MIT.
- sharp, which opens the images: Apache 2.0. The libvips library it uses, unchanged: LGPL 3.0 or later.
- The smaller packages they need: MIT, Apache 2.0, BSD 3-Clause, ISC or 0BSD.

All of them allow using the reader and building the image yourself. `licenses/` has the licence texts the packages don't
bring themselves, and goes into the image. Its README lists everything in the image, and what's still to do before a
built image could be published for others.
