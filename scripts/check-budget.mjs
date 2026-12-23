import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const limit = 1_500_000;
const source = await readFile('public/models/pizza-sorrento.glb');
if (source.length < 24 || source.toString('ascii', 0, 4) !== 'glTF' || source.readUInt32LE(4) !== 2
  || source.readUInt32LE(8) !== source.length || source.length >= limit) {
  throw new Error('Expected a valid GLB 2.0 below 1 500 000 bytes: ' + source.length);
}
const jsonLength = source.readUInt32LE(12);
if (source.readUInt32LE(16) !== 0x4e4f534a || jsonLength > source.length - 20) throw new Error('Invalid GLB JSON chunk');
const asset = JSON.parse(source.toString('utf8', 20, 20 + jsonLength));
for (const extension of ['KHR_draco_mesh_compression', 'EXT_texture_webp']) {
  if (!asset.extensionsUsed?.includes(extension)) throw new Error('Asset is missing ' + extension);
}
if (!asset.images?.length || asset.images.some((image) => image.mimeType !== 'image/webp' || image.uri)) {
  throw new Error('Textures must be embedded WebP');
}
const built = await readFile('dist/client/models/pizza-sorrento.glb');
if (!source.equals(built)) throw new Error('Stale SSR build. Run npm run build first.');
const decoder = await readFile('dist/client/models/draco/draco_decoder.wasm');
if (decoder.readUInt32LE(0) !== 0x6d736100) throw new Error('Missing valid local Draco decoder');
console.log('Pizza GLB: ' + source.byteLength + ' / ' + limit + ' bytes; ' + asset.images.length +
  ' embedded WebP; Draco; local decoder ' + decoder.byteLength + ' bytes; SHA-256 ' + createHash('sha256').update(source).digest('hex'));
