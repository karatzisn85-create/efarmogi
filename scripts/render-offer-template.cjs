/**
 * Σελιδοποιεί το πρότυπο οικονομικής προσφοράς ERGOHUB σε PDF.
 * Τρέξιμο: node scripts/render-offer-template.cjs
 *
 * Παραμετροποίηση προσφέροντος — άλλαξε εδώ ΑΦΜ / ΔΟΥ
 * όταν οριστικοποιηθεί το εταιρικό σχήμα τιμολόγησης.
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const OFFERER = {
  afm: '114262770',
  doy: 'Ηρακλείου',
};

const root = path.join(__dirname, '..');
const kit = path.join(root, 'Παρουσίαση', 'Κιτ Εξόδου');
const htmlDir = path.join(kit, 'Πηγές κιτ (εργασία)', '03 - Πρότυπο προσφοράς');
const htmlPath = path.join(htmlDir, 'index.html');
const tmpPath = path.join(htmlDir, '_render.tmp.html');
const outPath = path.join(kit, 'PDF για παρουσίαση και πώληση', '03 - Πρότυπο προσφοράς ERGOHUB.pdf');

(async () => {
  let html = fs.readFileSync(htmlPath, 'utf8');
  html = html
    .replace(/\{\{OFFERER_AFM\}\}/g, OFFERER.afm)
    .replace(/\{\{OFFERER_DOY\}\}/g, OFFERER.doy);
  fs.writeFileSync(tmpPath, html, 'utf8');

  try {
    const browser = await chromium.launch({ channel: 'msedge' });
    const page = await browser.newPage({
      viewport: { width: 794, height: 1123 },
      deviceScaleFactor: 2,
    });
    await page.goto(pathToFileURL(tmpPath).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => ({
      sans: document.fonts.check('16px "Source Sans 3"'),
      serif: document.fonts.check('600 16px "Source Serif 4"'),
    }));
    console.log('fonts', fonts);
    if (!fonts.sans || !fonts.serif) {
      throw new Error('Οι γραμματοσειρές δεν φορτώθηκαν');
    }

    await page.emulateMedia({ media: 'print' });
    await page.pdf({
      path: outPath,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    await browser.close();
    console.log(outPath);
  } finally {
    try { fs.unlinkSync(tmpPath); } catch (_) { /* ignore */ }
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
