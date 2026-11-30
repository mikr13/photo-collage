import { readFile, stat } from 'node:fs/promises';

const path = new URL('../public/sw.js', import.meta.url);
const [info, contents] = await Promise.all([
  stat(path),
  readFile(path, 'utf8'),
]);

if (info.size === 0 || !contents.includes('precacheAndRoute')) {
  throw new Error('PWA verification failed: public/sw.js is missing a Workbox precache manifest');
}

console.log(`PWA service worker verified (${info.size} bytes)`);

const manifest = JSON.parse(await readFile(new URL('../public/site.webmanifest', import.meta.url), 'utf8'));
if (manifest.id !== '/' || manifest.start_url !== '/' || manifest.scope !== '/' || manifest.display !== 'standalone') {
  throw new Error('PWA manifest must launch the root app in standalone mode with a stable root identity and scope');
}
for (const icon of manifest.icons) {
  if (!icon.src.startsWith('/') || icon.src.startsWith('//')) throw new Error('PWA icons must be served by the app');
  const image = await readFile(new URL(`../public${icon.src}`, import.meta.url));
  const [width, height] = icon.sizes.split('x').map(Number);
  if (image.toString('hex', 0, 8) !== '89504e470d0a1a0a' || image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height) {
    throw new Error(`PWA icon dimensions do not match the manifest: ${icon.src}`);
  }
}
const appleIcon = await readFile(new URL('../public/apple-touch-icon.png', import.meta.url));
if (appleIcon.readUInt32BE(16) !== 180 || appleIcon.readUInt32BE(20) !== 180) {
  throw new Error('The Apple touch icon must be 180x180');
}
if (!contents.includes('url:"/"')) throw new Error('PWA start URL must be precached for offline launch');
console.log('PWA manifest, install icons, and offline start URL verified');
