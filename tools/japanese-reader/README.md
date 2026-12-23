# Japanese page reader

A small, optional program that reads the text on scanned Japanese magazine pages. It runs on the
processor and sends nothing to an outside service. Squirrelcade works without it, and doesn't use it yet.

**Not tried yet:** the Docker image, and running on Linux.

## Run it

It needs Node 22 or newer.

```sh
npm ci --ignore-scripts
npm run models   # downloads the two models once, about 31 MB, and checks them
npm start
```

- `GET /health` says it's up.
- `POST /read` takes a page image as the body and answers with `width`, `height`, `seconds` and `lines`. Each line has its `text`, a `score` from 0 to 1, and its `box` (left, top, right, bottom, in the image's pixels).

It has no sign-in, so keep it on a private network that only Squirrelcade can reach.

## Settings

Each is an environment variable.

| Name | What it does | Default |
| --- | --- | --- |
| `HOST` | The address it listens on | `127.0.0.1` (`0.0.0.0` in the Docker image) |
| `PORT` | The port it listens on | `8090` |
| `THREADS` | How many processor threads a page may use; 0 lets it choose | `0` |
| `MODELS_DIR` | Where the models are kept | `models`, beside this file |

## Test it

`npm test` checks the parts that need no model.

## The models

PP-OCRv6 small, by PaddlePaddle (Apache License 2.0), downloaded from Hugging Face at a fixed version.
They aren't kept in this repository.
