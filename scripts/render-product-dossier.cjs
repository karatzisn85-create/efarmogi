/**
 * Σελιδοποιεί τον φάκελο προϊόντος ERGOHUB σε PDF.
 * Τρέξιμο: node scripts/render-product-dossier.cjs
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const kit = path.join(root, 'Παρουσίαση', 'Κιτ Εξόδου');
const dir = path.join(kit, 'Πηγές κιτ (εργασία)', '05 Υλικό παρουσίασης', 'φακελος');
const htmlPath = path.join(dir, 'index.html');
const outPath = path.join(kit, 'PDF για παρουσίαση και πώληση', '05 - Φάκελος προϊόντος ERGOHUB.pdf');
const previewDir = path.join(dir, '_preview');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({
    viewport: { width: 794, height: 1123 },
    deviceScaleFactor: 2,
  });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => ({
    sans: document.fonts.check('16px "Source Sans 3"'),
    serif: document.fonts.check('600 16px "Source Serif 4"'),
    serifItalic: document.fonts.check('italic 16px "Source Serif 4"'),
  }));
  console.log('fonts', fonts);
  if (!fonts.sans || !fonts.serif || !fonts.serifItalic) {
    throw new Error('Οι γραμματοσειρές δεν φορτώθηκαν');
  }

  await page.emulateMedia({ media: 'print' });
  fs.mkdirSync(previewDir, { recursive: true });
  const pages = await page.$$('.page');
  for (let i = 0; i < pages.length; i++) {
    const file = path.join(previewDir, `${String(i + 1).padStart(2, '0')}.png`);
    await pages[i].screenshot({ path: file });
  }

  await page.pdf({
    path: outPath,
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
  });
  await browser.close();
  console.log('pages', pages.length);
  console.log(outPath);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
