/* global console, process */
import { mkdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const name = process.argv[2];
if (!name || name.startsWith('-')) {
  console.error('Usage: node scripts/optimise-hero.mjs <name>');
  console.error('Example: node scripts/optimise-hero.mjs impact');
  process.exit(1);
}

const root = process.cwd();
const publicDir = path.join(root, 'public/images', name);
const publicSource = path.join(publicDir, `${name}-hero-source.jpg`);
const designDir = path.join(root, 'design-src');
const designSource = path.join(designDir, `${name}-hero-source.jpg`);
const webpLimit = 250 * 1024;

const variants = [
  { suffix: '2560.webp', width: 2560, format: 'webp', quality: 75, limit: true },
  { suffix: '1600.webp', width: 1600, format: 'webp', quality: 75 },
  { suffix: '960.webp', width: 960, format: 'webp', quality: 72 },
  { suffix: '1600.jpg', width: 1600, format: 'jpeg', quality: 78 },
];

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function writeVariant(input, { suffix, width, format, quality }) {
  const dest = path.join(publicDir, `${name}-hero-${suffix}`);
  const pipeline = sharp(input).rotate().resize({ width, withoutEnlargement: true });
  if (format === 'webp') await pipeline.webp({ quality }).toFile(dest);
  else await pipeline.jpeg({ quality, mozjpeg: true }).toFile(dest);
  const info = await stat(dest);
  return { file: path.basename(dest), bytes: info.size, quality };
}

const input = (await exists(publicSource)) ? publicSource : (await exists(designSource)) ? designSource : null;
if (!input) {
  throw new Error(`Missing ${name}-hero-source.jpg in public/images/${name} or design-src`);
}

await mkdir(publicDir, { recursive: true });
await mkdir(designDir, { recursive: true });

const meta = await sharp(input).metadata();
console.log(`source ${meta.width}x${meta.height}`);

const outputs = [];
for (const variant of variants) {
  let quality = variant.quality;
  let written = await writeVariant(input, { ...variant, quality });
  if (variant.limit) {
    while (written.bytes > webpLimit && quality > 50) {
      quality -= 3;
      written = await writeVariant(input, { ...variant, quality });
    }
    if (written.bytes > webpLimit) {
      throw new Error(`${written.file} is ${written.bytes} bytes, above 250 KB`);
    }
  }
  outputs.push(written);
}

if (input === publicSource) await rename(publicSource, designSource);

for (const output of outputs) {
  console.log(
    `${output.file}\t${output.bytes} bytes\t${(output.bytes / 1024).toFixed(1)} KB\tq${output.quality}`,
  );
}
