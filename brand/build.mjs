// Draws the icon and the social banner: `npm run build:brand`. PW_CHROMIUM_PATH picks a Chromium, if Playwright's isn't there.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';

const fast = process.argv.includes('--fast');
const inline = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`;
const photo = (id) => inline(`demo/photos/${id}.webp`, 'image/webp');

// The small icon is flat: the same roll, with a colour for every picture.
const colors = ['#ffc247', '#ff7a59', '#f7a8b8', '#8fd0ee', '#5fc9a8', '#fff3dc'];
const [cx, cy, radius, thick, gap] = [226, 206, 116, 104, 12];
const at = (degrees) => {
  const angle = (degrees * Math.PI) / 180;
  return `${(cx + radius * Math.cos(angle)).toFixed(1)} ${(cy + radius * Math.sin(angle)).toFixed(1)}`;
};
const space = (gap / radius / Math.PI) * 180;
const bottom = cy + radius;
const turn = 288 / 4;
const line = (d, color) => `<path d="${d}" stroke="${color}"/>`;
const marks = [
  line(`M520 ${bottom}H${386 + gap}`, colors[1]),
  line(`M386 ${bottom}H${cx}`, colors[0]),
  ...[0, 1, 2, 3].map((i) =>
    line(`M${at(90 + space + i * turn)}A${radius} ${radius} 0 0 1 ${at(90 + (i + 1) * turn)}`, colors[i + 2]),
  ),
].join('');
writeFileSync(
  'demo/icon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><clipPath id="c"><rect width="512" height="512" rx="116"/></clipPath><g clip-path="url(#c)"><rect width="512" height="512" fill="#12393d"/><g fill="none" stroke-width="${thick}">${marks}</g></g></svg>\n`,
);

const { outputFiles } = await build({ entryPoints: ['brand/scene.js'], bundle: true, format: 'iife', write: false });
const executablePath = process.env.PW_CHROMIUM_PATH;
const browser = await chromium.launch({
  ...(executablePath && { executablePath }),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
/** Draw a scene behind some HTML and save it in every size asked for. */
async function shoot(width, height, scene, html, files) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (error) => console.error(error.message));
  await page.setContent(html);
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(
    async (options) => {
      const canvas = await window.draw(options);
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:-1';
      document.body.append(canvas);
      await document.fonts.ready;
    },
    { width: width * 2, height: height * 2, passes: fast ? 6 : 48, ...scene },
  );
  await page.screenshot({ path: files[0].path, ...files[0].options });
  await page.close();
}
const base =
  '*{margin:0;box-sizing:border-box}html,body{width:100%;height:100%;overflow:hidden}body{position:relative;isolation:isolate;';

const roll = { turns: 6, inner: 0.34, outer: 0.78 };
const icon = {
  photos: ['autumn-11', 'coast-02', 'coast-05', 'autumn-07', 'coast-01'].map(photo),
  ground: '#021013',
  view: [0.75, 3.6, 6.2],
  look: [0.5, 0.42, 0.1],
  fov: 23,
  roll,
  strip: { aspect: 1, length: 4, swing: 0.2, pace: 2.3, phase: 0.2, lean: 0.1 },
  first: 0.62,
};
const teal = 'background:radial-gradient(120% 110% at 28% 12%,#2f8486 0%,#1a5a5f 42%,#0d3337 100%)}';
await shoot(512, 512, icon, `<style>${base}${teal}</style>`, [{ path: 'demo/icon-512.png' }]);
const small = await browser.newPage({ viewport: { width: 180, height: 180 } });
await small.setContent(
  `<style>${base}}img{width:100%;display:block}</style><img src="${inline('demo/icon-512.png', 'image/png')}">`,
);
await small.screenshot({ path: 'demo/icon-180.png' });
await small.close();
await shoot(
  1200,
  630,
  {
    photos: ['coast-01', 'autumn-07', 'autumn-11', 'coast-05', 'coast-02', 'night-02'].map(photo),
    ground: '#021013',
    view: [2.2, 2.7, 7.6],
    look: [2.15, 0.98, 0],
    fov: 27,
    roll,
    strip: { aspect: 1.45, length: 9, swing: 0.34, pace: 1.55, phase: 0.2, lean: 0.05 },
    first: 0.75,
  },
  `<style>
@font-face{font-family:Anybody;src:url(${inline('demo/fonts/anybody.woff2', 'font/woff2')});font-weight:100 900;font-stretch:50% 150%}
@font-face{font-family:Instrument;src:url(${inline('demo/fonts/instrument-sans.woff2', 'font/woff2')});font-weight:400 700}
${base}color:#fff;padding:44px 0 0 60px;background:radial-gradient(90% 120% at 22% 0%,#2f8486 0%,#1a5a5f 45%,#0d3337 100%)}
h1{font:800 168px/.95 Anybody;font-stretch:126%;letter-spacing:-.045em;margin-left:-8px;white-space:nowrap}
p{font:500 38px/1.2 Instrument;margin-top:10px}
</style><h1>Flickroll</h1><p>Flick through your camera roll.</p>`,
  [{ path: 'demo/social.jpg', options: { type: 'jpeg', quality: 90 } }],
);
await browser.close();
