/**
 * Σελιδοποιεί το σχέδιο τεχνικών προδιαγραφών ERGOHUB σε PDF.
 * Τρέξιμο: node scripts/render-tech-specs.cjs
 */
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const kit = path.join(root, 'Παρουσίαση', 'Κιτ Εξόδου');
const htmlPath = path.join(
  kit,
  'Πηγές κιτ (εργασία)',
  '10 - Σχέδιο Τεχνικών Προδιαγραφών',
  'index.html'
);
const outPath = path.join(
  kit,
  'PDF για παρουσίαση και πώληση',
  '10 - Σχέδιο Τεχνικών Προδιαγραφών ERGOHUB.pdf'
);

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
  }));
  console.log('fonts', fonts);
  if (!fonts.sans || !fonts.serif) {
    throw new Error('Οι γραμματοσειρές δεν φορτώθηκαν');
  }

  await page.emulateMedia({ media: 'print' });

  const fit = await page.evaluate(() => {
    const pages = [...document.querySelectorAll('.page')];
    return pages.map((p, i) => {
      const sheet = p.querySelector('.sheet');
      const last = sheet && sheet.lastElementChild;
      const pr = p.getBoundingClientRect();
      const lr = last.getBoundingClientRect();
      return {
        page: i + 1,
        pageH: pr.height,
        lastBottom: lr.bottom - pr.top,
        overflow: lr.bottom > pr.bottom + 0.5,
      };
    });
  });
  console.log('fit', fit);
  if (fit.some((f) => f.overflow) || fit.length < 1 || fit.length > 2) {
    throw new Error('Το έντυπο δεν χωράει καθαρά σε 1–2 σελίδες A4');
  }

  await page.pdf({
    path: outPath,
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
  });
  await browser.close();
  console.log(outPath);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
