// Long-lived headless Edge that every visual check connects to (one GPU process, fast page opens).
// usage: node tools/browser.mjs            -> starts and keeps running, writes its address to .cache/ws.txt, where the other tools find it
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
const cache = path.resolve(import.meta.dirname, '../.cache'); fs.mkdirSync(cache, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  headless: true,
  userDataDir: path.join(cache, 'edge-profile'),
  args: ['--enable-unsafe-webgpu', '--enable-features=WebGPUDeveloperFeatures', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: null,
});
fs.writeFileSync(path.join(cache, 'ws.txt'), browser.wsEndpoint());
console.log('ready', browser.wsEndpoint());
browser.on('disconnected', () => process.exit(0));
process.on('SIGTERM', async () => { await browser.close(); process.exit(0); });
await new Promise(() => {});
