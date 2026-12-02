/* global console, process */
import { readdir, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const inputDir = path.join(root, 'design-src/deployments');
const outputDir = path.join(root, 'public/impact/deployments');
const webpLimit = 220 * 1024;

const variants = [
  { suffix: '640.webp', width: 640, format: 'webp', quality: 72 },
  { suffix: '1200.webp', width: 1200, format: 'webp', quality: 75, limit: true },
  { suffix: '1200.jpg', width: 1200, format: 'jpeg', quality: 78 },
];

async function writeVariant(input, name, { suffix, width, format, quality }) {
  const dest = path.join(outputDir, `${name}-${suffix}`);
  const pipeline = sharp(input).rotate().resize({ width, withoutEnlargement: true });
  if (format === 'webp') await pipeline.webp({ quality }).toFile(dest);
  else await pipeline.jpeg({ quality, mozjpeg: true }).toFile(dest);
  const info = await stat(dest);
  const meta = await sharp(dest).metadata();
  return {
    file: path.basename(dest),
    bytes: info.size,
    quality,
    width: meta.width ?? 0,
    height: meta.height ?? 0,
  };
}

const names = (await readdir(inputDir))
  .filter((file) => file.toLowerCase().endsWith('.jpg'))
  .map((file) => file.slice(0, -4))
  .sort();

if (names.length === 0) {
  throw new Error('No jpg files in design-src/deployments');
}

await mkdir(outputDir, { recursive: true });

const outputs = [];
for (const name of names) {
  const input = path.join(inputDir, `${name}.jpg`);
  for (const variant of variants) {
    let quality = variant.quality;
    let written = await writeVariant(input, name, { ...variant, quality });
    if (variant.limit) {
      while (written.bytes > webpLimit && quality > 30) {
        quality -= 3;
        written = await writeVariant(input, name, { ...variant, quality });
      }
      if (written.bytes > webpLimit) {
        throw new Error(`${written.file} is ${written.bytes} bytes, above 220 KB`);
      }
    }
    outputs.push(written);
  }
}

console.log('file\tbytes\tKB\tquality\twidth\theight');
for (const output of outputs) {
  console.log(
    `${output.file}\t${output.bytes}\t${(output.bytes / 1024).toFixed(1)}\tq${output.quality}\t${output.width}\t${output.height}`,
  );
}
