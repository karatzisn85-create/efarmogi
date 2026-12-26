/**
 * Σελιδοποιεί το ενημερωτικό IT / ασφάλειας / GDPR του ERGOHUB σε PDF (1 σελίδα A4).
 * Τρέξιμο: node scripts/render-it-gdpr-brief.cjs
 */
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const kit = path.join(root, 'Παρουσίαση', 'Κιτ Εξόδου');
const htmlPath = path.join(
  kit,
  'Πηγές κιτ (εργασία)',
  '11 - Ενημερωτικό IT Ασφάλεια GDPR',
  'index.html'
);
const outPath = path.join(
  kit,
  'PDF για παρουσίαση και πώληση',
  '11 - Ενημερωτικό IT Ασφάλεια GDPR ERGOHUB.pdf'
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
    const pages = document.querySelectorAll('.page');
    const p = pages[0];
    const sheet = p.querySelector('.sheet');
    const last = sheet && sheet.lastElementChild;
    const pr = p.getBoundingClientRect();
    const lr = last.getBoundingClientRect();
    return {
      pages: pages.length,
      pageH: pr.height,
      lastBottom: lr.bottom - pr.top,
      overflow: lr.bottom > pr.bottom + 0.5,
    };
  });
  console.log('fit', fit);
  if (fit.pages !== 1 || fit.overflow) {
    throw new Error('Το έντυπο δεν χωράει καθαρά σε 1 σελίδα A4');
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
