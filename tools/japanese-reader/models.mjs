// Downloads the two reading models (PaddleOCR's PP-OCRv6 small, Apache 2.0), each at a fixed
// version and checked against its known checksum. A file that's already there and right is kept.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const FROM = 'https://huggingface.co/PaddlePaddle';
const FILES = [
  ['det', 'inference.onnx', '28fe5895c24fd108c19eb3e8479f4ab385fbfc62', 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e'],
  ['rec', 'inference.onnx', 'b8f84f0b80c529de40b4fbb3544b84fa7233a513', '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634'],
  ['rec', 'inference.yml', 'b8f84f0b80c529de40b4fbb3544b84fa7233a513', 'ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1'],
];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const root = process.env.MODELS_DIR || path.join(import.meta.dirname, 'models');

for (const [kind, name, revision, want] of FILES) {
  const file = path.join(root, `PP-OCRv6_small_${kind}`, name);
  const have = await readFile(file).catch(() => null);
  if (have && sha(have) === want) continue;
  const res = await fetch(`${FROM}/PP-OCRv6_small_${kind}_onnx/resolve/${revision}/${name}`);
  if (!res.ok) throw new Error(`${kind}/${name}: the download answered ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (sha(bytes) !== want) throw new Error(`${kind}/${name}: not the expected file (checksum differs)`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.part`, bytes);
  await rename(`${file}.part`, file);
  console.log(`${kind}/${name}: ${bytes.length} bytes`);
}
