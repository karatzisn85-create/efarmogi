'use strict';

const { test, expect } = require('./helpers/real-app.cjs');
const { expandCategory } = require('./helpers/actions.cjs');

async function openProskliseis(window) {
  await expandCategory(window, 'Διαδικασίες Έργων');
  await window.locator('[data-user-guide="nav-proskliseis"]').click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toBeVisible();
}

test('P3-07 ενεργές: ανοιχτές με ισχύουσα λήξη, όχι ληγμένες ή υποβληθείσες', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-expired')).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-submitted')).toHaveCount(0);
});

test('P3-08 καρτέλες ληγμένων και υποβληθεισών', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('tab', { name: /Ληγμένες/ }).click();
  await expect(window.getByTestId('psk-card-psk-expired')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-schools')).toHaveCount(0);
  await window.getByRole('tab', { name: /Υποβληθείσες/ }).click();
  await expect(window.getByTestId('psk-card-psk-submitted')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-expired')).toHaveCount(0);
});

test('P3-09 λήγουν σύντομα κρύβει τη μακρινή', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Λήγουν σύντομα' }).click();
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
});

test('P3-10 χωρίς έργο δείχνει μόνο όσες δεν έχουν σύνδεση', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Χωρίς έργο' }).click();
  await expect(window.getByTestId('psk-card-psk-far')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-schools')).toHaveCount(0);
});

test('P3-11 αναζήτηση μόνο με τρέχοντα κωδικό / τίτλο', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByPlaceholder(/Αναζήτηση/).fill('PSK-100');
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await window.getByPlaceholder(/Αναζήτηση/).fill('μακρινή');
  await expect(window.getByTestId('psk-card-psk-far')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-schools')).toHaveCount(0);
});

test('P3-12 τροποποίηση λήξης: μετράει η νέα ημερομηνία, όχι η παλιά', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
  await window.getByRole('tab', { name: /Ληγμένες/ }).click();
  await expect(window.getByTestId('psk-card-psk-modded')).toHaveCount(0);
});

test('P3-13 μηχανικός και απλός χρήστης δεν βλέπουν Νέα Πρόσκληση', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await expect(window.getByTestId('btn-new-prosklisi')).toBeVisible();
  await app.loginAsRole('ENGINEER');
  await openProskliseis(window);
  await expect(window.getByTestId('btn-new-prosklisi')).toHaveCount(0);
  await app.loginAsRole('USER');
  await openProskliseis(window);
  await expect(window.getByTestId('btn-new-prosklisi')).toHaveCount(0);
});

test('P3-14 η καρτέλα Ενεργές μετράει όσες φαίνονται, όχι τις άλλες καρτέλες', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await expect(window.getByTestId('psk-stat-total')).toHaveText('6');
  await expect(window.getByTestId('psk-stat-visible')).toHaveText('3');
  await expect(window.getByTestId('psk-stat-filtered-all')).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
});

test('P3-15 εξαγωγή προεπιλογή: όσες βλέπω στις Ενεργές, όχι τις ληγμένες', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('btn-export-proskliseis').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('3');
  await window.getByTestId('psk-export-scope-all').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('6');
  await window.getByRole('button', { name: 'Ακύρωση' }).click();
});

test('P3-16 λήγουν σύντομα: μόνο ανοιχτές εντός 30 ημερών, όχι ήδη ληγμένες', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Λήγουν σύντομα' }).click();
  await expect(window.getByTestId('psk-stat-visible')).toHaveText('2');
  await expect(window.getByTestId('psk-stat-filtered-all')).toHaveText('3');
  await expect(window.getByTestId('psk-filter-chip-expiringSoon')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
  await window.getByRole('tab', { name: /Ληγμένες/ }).click();
  await expect(window.getByTestId('psk-card-psk-expired')).toHaveCount(0);
  await window.getByRole('tab', { name: /Ενεργές/ }).click();
  await window.getByTestId('btn-export-proskliseis').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('2');
  await window.getByTestId('psk-export-scope-all').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('3');
  await window.getByRole('button', { name: 'Ακύρωση' }).click();
});

test('P3-17 ετικέτα φίλτρου αφαιρεί μόνο εκείνο το φίλτρο', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Λήγουν σύντομα' }).click();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await window.getByTestId('psk-filter-chip-expiringSoon').click();
  await expect(window.getByTestId('psk-filter-chip-expiringSoon')).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-far')).toBeVisible();
});

test('P3-18 προηγμένα: λίστα άξονα, χωρίς δεύτερη κατάσταση, φιλτράρει σωστά', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Προηγμένα φίλτρα' }).click();
  await expect(window.getByTestId('psk-advanced-filters')).toBeVisible();
  await expect(window.getByText('Κατάσταση (επιπλέον φίλτρο)')).toHaveCount(0);
  await window.getByTestId('psk-filter-axis').selectOption('Εκπαίδευση');
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await expect(window.getByTestId('psk-filter-chip-axis')).toBeVisible();
});

test('P3-19 ταξινόμηση κατά λήξη δεν μετράει ως φίλτρο', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Κατά λήξη' }).click();
  await expect(window.getByTestId('psk-filters-badge')).toHaveCount(0);
  await expect(window.getByTestId('psk-filter-chips')).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
});

test('P3-20 προϋπολογισμός με ελληνικές χιλιάδες, όχι ως 100 ευρώ', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Προηγμένα φίλτρα' }).click();
  await window.getByTestId('psk-filter-min-budget').fill('90.000');
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-modded')).toHaveCount(0);
  await expect(window.getByTestId('psk-filter-chip-minBudget')).toBeVisible();
});

test('P3-21 φίλτρο συσχετισμένου έργου, όχι τίτλου πρόσκλησης', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Προηγμένα φίλτρα' }).click();
  await window.getByTestId('psk-filter-linked-project').selectOption('Οδικό δίκτυο Αρχανών');
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await expect(window.getByTestId('psk-filter-chip-linkedProject')).toBeVisible();
  await window.getByRole('button', { name: 'Χωρίς έργο' }).click();
  await expect(window.getByTestId('psk-filter-chip-linkedProject')).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-far')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-schools')).toHaveCount(0);
});

test('P3-22 εξαγωγή αποθηκεύει αρχείο με όσες φαίνονται στην καρτέλα', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const { window } = app;
  await openProskliseis(window);
  const dest = path.join(app.testDir, 'εξαγωγή-προσκλήσεων.xls');
  await window.getByTestId('btn-export-proskliseis').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('3');
  await app.queueSavePath(dest);
  await window.getByTestId('psk-export-confirm').click();
  await expect.poll(() => fs.existsSync(dest), { timeout: 15000 }).toBe(true);
  const xml = fs.readFileSync(dest, 'utf8');
  expect(xml).toContain('Πρόσκληση σχολείων');
  expect(xml).toContain('Πρόσκληση μακρινή');
  expect(xml).toContain('Πρόσκληση με τροποποίηση λήξης');
  expect(xml).not.toContain('Πρόσκληση που έληξε');
  expect(xml).not.toContain('Πρόσκληση υποβληθείσα');
});

function dateKeyFromToday(offset) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

function formatDateEl(iso) {
  const [y, m, day] = String(iso).split('-');
  return `${day}/${m}/${y}`;
}

test('P3-23 με τροποποιήσεις δείχνει μόνο όσες έχουν αλλαγή λήξης', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-filter-with-modifications').click();
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-schools')).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await expect(window.getByTestId('psk-filter-chip-withModifications')).toBeVisible();
});

test('P3-24 ΑΔΑ Διαύγειας και σχετική ένταξη', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Προηγμένα φίλτρα' }).click();
  await window.getByTestId('psk-filter-diavgeia').selectOption('yes');
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-modded')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await expect(window.getByTestId('psk-filter-chip-diavgeiaAda')).toBeVisible();
  await window.getByTestId('psk-filter-chip-diavgeiaAda').click();
  await window.getByTestId('psk-filter-related-entaxi').selectOption('yes');
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
  await expect(window.getByTestId('psk-filter-chip-relatedEntaxi')).toBeVisible();
});

test('P3-25 εξαγωγή γράφει αρχική και ισχύουσα λήξη μετά την τροποποίηση', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-filter-with-modifications').click();
  const dest = path.join(app.testDir, 'εξαγωγή-τροποποίησης.xls');
  await window.getByTestId('btn-export-proskliseis').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('1');
  await app.queueSavePath(dest);
  await window.getByTestId('psk-export-confirm').click();
  await expect.poll(() => fs.existsSync(dest), { timeout: 15000 }).toBe(true);
  const xml = fs.readFileSync(dest, 'utf8');
  expect(xml).toContain('Πρόσκληση με τροποποίηση λήξης');
  expect(xml).toContain('Αρχική λήξη');
  expect(xml).toContain('Ημ. τελευταίας τροποποίησης');
  expect(xml).toContain(formatDateEl(dateKeyFromToday(-400)));
  expect(xml).toContain(formatDateEl(dateKeyFromToday(8)));
  expect(xml).not.toContain('Πρόσκληση σχολείων');
});

async function readPdfText(filePath) {
  const fs = require('fs');
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  const data = new Uint8Array(fs.readFileSync(filePath));
  const doc = await pdfjs.getDocument({
    data,
    disableWorker: true,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;
  let text = '';
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((item) => item.str).join(' ');
    text += '\n';
  }
  return text;
}

test('P3-26 PDF: ίδιες προσκλήσεις και λήξεις με την οθόνη', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-filter-with-modifications').click();
  await window.getByTestId('btn-export-proskliseis').click();
  await window.getByTestId('psk-export-format-pdf').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('1');
  const dest = path.join(app.testDir, 'εξαγωγή-προσκλήσεων.pdf');
  await app.queueSavePath(dest);
  await window.getByTestId('psk-export-confirm').click();
  await expect.poll(() => fs.existsSync(dest), { timeout: 45000 }).toBe(true);
  const header = fs.readFileSync(dest).subarray(0, 4).toString('utf8');
  expect(header).toBe('%PDF');
  const text = await readPdfText(dest);
  expect(text).toContain('Πρόσκληση με τροποποίηση λήξης');
  expect(text).toContain(formatDateEl(dateKeyFromToday(-400)));
  expect(text).toContain(formatDateEl(dateKeyFromToday(8)));
  expect(text).not.toContain('Πρόσκληση σχολείων');
});

test('P3-55 κλικ στην κάρτα ανοίγει λεπτομέρειες με τροποποίηση λήξης', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-modded').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId('psk-detail-title')).toHaveText('Πρόσκληση με τροποποίηση λήξης');
  await expect(detail.getByTestId('psk-detail-code')).toContainText('PSK-500');
  await expect(detail.getByTestId('psk-detail-mod-count')).toHaveText('1');
  await expect(detail.getByTestId('psk-detail-deadline')).toContainText(formatDateEl(dateKeyFromToday(8)));
  await expect(detail.getByTestId('psk-detail-original-deadline')).toContainText(formatDateEl(dateKeyFromToday(-400)));
  await expect(detail.getByTestId('psk-detail-mod-1')).toContainText('Ημ. Λήξης');
  await expect(detail.getByTestId('psk-detail-mod-1')).toContainText(formatDateEl(dateKeyFromToday(-400)));
  await expect(detail.getByTestId('psk-detail-mod-1')).toContainText(formatDateEl(dateKeyFromToday(8)));
  await expect(detail.getByRole('button', { name: 'Επεξεργασία', exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Επίσημη τροποποίηση' })).toBeVisible();
  await detail.getByTestId('psk-detail-close').click();
  await expect(detail).toHaveCount(0);
});

test('P3-56 απλός χρήστης βλέπει λεπτομέρειες χωρίς επεξεργασία', async ({ app }) => {
  const { window } = app;
  await app.loginAsRole('USER');
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId('psk-detail-title')).toHaveText('Πρόσκληση σχολείων');
  await expect(detail.getByTestId('psk-detail-orimanthi')).toContainText('Ανακατασκευή οδού Αρχανών');
  await expect(detail.getByTestId('psk-detail-projects')).toContainText('Οδικό δίκτυο Αρχανών');
  await expect(detail.getByRole('button', { name: 'Επεξεργασία' })).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Επίσημη τροποποίηση' })).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Αρχεία' })).toBeVisible();
  await expect(detail.getByTestId('psk-detail-export')).toBeVisible();
});

test('P3-57 επεξεργασία παλιάς τροποποίησης γεμίζει τίτλο και νέα λήξη', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-modded').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Επεξεργασία τροποποίησης' }).click();
  const form = window.getByTestId('psk-mod-form');
  await expect(form).toBeVisible();
  await expect(form.getByTestId('psk-mod-title')).toHaveValue('Πρόσκληση με τροποποίηση λήξης');
  await expect(form.getByTestId('psk-mod-deadline')).toHaveValue(dateKeyFromToday(8));
  await window.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
});

test('P3-58 Escape κλείνει πρώτα τα Αρχεία και μετά τις λεπτομέρειες', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-modded').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(window.getByTestId('psk-files-modal')).toHaveCount(0);
  await expect(detail).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
});

test('P3-59 ΑΔΑ μόνο στην τροποποίηση φαίνεται στην κάρτα', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  const card = window.getByTestId('psk-card-psk-modded');
  await expect(card.getByTestId('psk-card-ada')).toContainText('ΨΜΟΔ7ΛΚ-8ΦΤ');
  await card.click();
  await expect(window.getByTestId('psk-detail-ada')).toContainText('ΨΜΟΔ7ΛΚ-8ΦΤ');
});

test('P3-60 σχετική ένταξη ανοίγει τις εντάξεις', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  const chip = window.getByTestId('psk-card-entaxi-ent-road');
  await expect(chip).toBeVisible({ timeout: 15000 });
  await chip.click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toBeHidden();
  await expect(window.getByText('Εντάξεις Έργων').first()).toBeVisible();
  await expect(window.getByTestId('ent-detail-modal')).toBeVisible();
  await expect(window.getByTestId('ent-detail-subject')).toContainText('Ανάπλαση γέφυρας');
});

test('P3-61 επεξεργασία αφαιρεί παλιά συσχέτιση έργου', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Επεξεργασία', exact: true }).click();
  const form = window.getByTestId('psk-form');
  await expect(form).toBeVisible();
  await form.getByTestId('psk-unlink-project-proj-road').click();
  await form.getByRole('button', { name: /Αποθήκευση/ }).click();
  await expect(form).toHaveCount(0);
  await expect(window.getByTestId('psk-card-psk-schools')).toContainText('Χωρίς σύνδεση');
});

test('P3-62 Escape κλείνει τη φόρμα νέας πρόσκλησης', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('btn-new-prosklisi').click();
  const form = window.getByTestId('psk-form');
  await expect(form).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toBeVisible();
});

test('P3-63 συσχέτιση ωρίμανσης ανοίγει το έργο και το πίσω επιστρέφει στην πρόσκληση', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByTestId('psk-detail-orimanthi-a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('orimanthi-tab-files')).toBeVisible({ timeout: 15000 });
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
  await window.getByTestId('orimanthi-back').click();
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
  const back = window.getByTestId('psk-detail-modal');
  await expect(back).toBeVisible({ timeout: 15000 });
  await expect(back.getByTestId('psk-detail-title')).toHaveText('Πρόσκληση σχολείων');
});

test('P3-64 συσχέτιση ένταξης ανοίγει την ένταξη και το κλείσιμο επιστρέφει στην πρόσκληση', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByTestId('psk-detail-entaxi-ent-road').click();
  await expect(window.getByTestId('ent-detail-modal')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('ent-detail-subject')).toContainText('Ανάπλαση γέφυρας');
  await window.getByTestId('ent-detail-close').click();
  await expect(window.getByTestId('ent-detail-modal')).toHaveCount(0);
  const back = window.getByTestId('psk-detail-modal');
  await expect(back).toBeVisible({ timeout: 15000 });
  await expect(back.getByTestId('psk-detail-title')).toHaveText('Πρόσκληση σχολείων');
});

test('P3-65 συσχέτιση έργου ανοίγει την κάρτα και το κλείσιμο επιστρέφει στην πρόσκληση', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByTestId('psk-detail-project-proj-road').click();
  const card = window.getByTestId('read-panel');
  await expect(card).toBeVisible({ timeout: 15000 });
  await expect(card.getByTestId('read-project-title')).toContainText('Οδικό δίκτυο Αρχανών');
  await window.getByTestId('sub-detail-close').click();
  await expect(card).toHaveCount(0);
  const back = window.getByTestId('psk-detail-modal');
  await expect(back).toBeVisible({ timeout: 15000 });
  await expect(back.getByTestId('psk-detail-title')).toHaveText('Πρόσκληση σχολείων');
});

test('P3-66 επίσημη τροποποίηση καταγράφει νέα λήξη και νέο εύρος προϋπολογισμού', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const { window } = app;
  const oldDeadline = dateKeyFromToday(5);
  const newDeadline = dateKeyFromToday(21);
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Επίσημη τροποποίηση' }).click();
  const form = window.getByTestId('psk-mod-form');
  await expect(form).toBeVisible();
  await form.getByTestId('psk-mod-deadline').fill(newDeadline);
  await form.getByTestId('psk-mod-budget').fill('250.000 - 300.000');
  await form.getByTestId('psk-mod-doc-date').fill(dateKeyFromToday(0));
  await form.getByTestId('psk-mod-description').fill('Παράταση λήξης και αύξηση εύρους προϋπολογισμού');
  await expect(form.getByTestId('psk-mod-changes')).toBeVisible();
  await expect(form.getByTestId('psk-mod-change-deadline')).toContainText(formatDateEl(oldDeadline));
  await expect(form.getByTestId('psk-mod-change-deadline')).toContainText(formatDateEl(newDeadline));
  await expect(form.getByTestId('psk-mod-change-budgetRange')).toContainText('100.000 - 200.000');
  await expect(form.getByTestId('psk-mod-change-budgetRange')).toContainText('250.000 - 300.000');
  await form.getByRole('button', { name: /Αποθήκευση τροποποίησης/ }).click();
  await expect(form).toHaveCount(0);

  const card = window.getByTestId('psk-card-psk-schools');
  await expect(card).toContainText(formatDateEl(newDeadline));
  await expect(card).toContainText('250.000 - 300.000');
  await card.getByRole('button', { name: /Προβολή τροποποιήσεων/ }).click();
  await expect(card).toContainText('Ημ. Λήξης');
  await expect(card).toContainText(formatDateEl(oldDeadline));
  await expect(card).toContainText('Εύρος Π/Υ');
  await expect(card).toContainText('100.000 - 200.000');

  await card.getByText('Πρόσκληση σχολείων').click();
  const after = window.getByTestId('psk-detail-modal');
  await expect(after).toBeVisible();
  await expect(after.getByTestId('psk-detail-mod-1')).toContainText('Ημ. Λήξης');
  await expect(after.getByTestId('psk-detail-mod-1')).toContainText(formatDateEl(oldDeadline));
  await expect(after.getByTestId('psk-detail-mod-1')).toContainText(formatDateEl(newDeadline));
  await expect(after.getByTestId('psk-detail-mod-1')).toContainText('100.000 - 200.000');
  await expect(after.getByTestId('psk-detail-mod-1')).toContainText('250.000 - 300.000');
  await expect(after.getByTestId('psk-detail-mod-1')).toContainText('Παράταση λήξης και αύξηση εύρους προϋπολογισμού');

  const stored = JSON.parse(fs.readFileSync(
    path.join(app.testDir, 'ΠΡΟΣΚΛΗΣΕΙΣ', 'psk-schools', 'modifications.json'),
    'utf8'
  ));
  expect(stored).toHaveLength(1);
  expect(stored[0].changes.deadline.original).toBe(oldDeadline);
  expect(stored[0].changes.deadline.current).toBe(newDeadline);
  expect(stored[0].changes.budgetRange.original).toBe('100.000 - 200.000');
  expect(stored[0].changes.budgetRange.current).toBe('250.000 - 300.000');
});

test('P3-67 τροποποίηση μόνο ποσού δεν αλλάζει την ισχύουσα λήξη', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-modded').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId('psk-detail-deadline')).toContainText(formatDateEl(dateKeyFromToday(8)));
  await detail.getByRole('button', { name: 'Επίσημη τροποποίηση' }).click();
  const form = window.getByTestId('psk-mod-form');
  await expect(form).toBeVisible();
  await form.getByTestId('psk-mod-budget').fill('90.000 - 130.000');
  await form.getByTestId('psk-mod-doc-date').fill(dateKeyFromToday(-1));
  await form.getByTestId('psk-mod-description').fill('Μείωση εύρους προϋπολογισμού χωρίς αλλαγή λήξης');
  await expect(form.getByTestId('psk-mod-change-budgetRange')).toBeVisible();
  await expect(form.getByTestId('psk-mod-change-deadline')).toHaveCount(0);
  await form.getByRole('button', { name: /Αποθήκευση τροποποίησης/ }).click();
  await expect(form).toHaveCount(0);
  await window.getByTestId('psk-card-psk-modded').click();
  const after = window.getByTestId('psk-detail-modal');
  await expect(after).toBeVisible();
  await expect(after.getByTestId('psk-detail-deadline')).toContainText(formatDateEl(dateKeyFromToday(8)));
  await expect(after.getByTestId('psk-detail-original-deadline')).toContainText(formatDateEl(dateKeyFromToday(-400)));
  await expect(after.getByTestId('psk-detail-mod-count')).toHaveText('2');
  await expect(after.getByTestId('psk-detail-mod-2')).toContainText('90.000 - 130.000');
  await expect(after.getByTestId('psk-detail-mod-2')).not.toContainText('Ημ. Λήξης');
});

test('P3-68 εξαγωγή Excel με ωρίμανση συσχετισμένων έργων', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const XLSX = require('xlsx-js-style');
  const { window } = app;
  await openProskliseis(window);
  const dest = path.join(app.testDir, 'εξαγωγή-προσκλήσεων-ωρίμανση.xlsx');
  await window.getByTestId('btn-export-proskliseis').click();
  await expect(window.getByTestId('psk-export-count')).toHaveText('3');
  await window.getByTestId('psk-export-include-orimanthi').check();
  await expect(window.getByTestId('psk-export-orimanthi-col-actionResponsible')).toBeVisible();
  await expect(window.getByTestId('psk-export-orimanthi-block-studies')).toBeVisible();
  await expect(window.getByTestId('psk-export-orimanthi-block-permits')).toBeVisible();
  await expect(window.getByTestId('psk-export-orimanthi-subprojects')).toBeVisible();
  await expect(window.getByTestId('psk-export-keep-whole-invitations')).toBeVisible();
  await expect(window.getByTestId('psk-export-keep-whole-invitations')).toBeChecked();
  await app.queueSavePath(dest);
  await window.getByTestId('psk-export-confirm').click();
  await expect.poll(() => fs.existsSync(dest), { timeout: 20000 }).toBe(true);
  const wb = XLSX.readFile(dest);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const text = XLSX.utils.sheet_to_csv(sheet);
  expect(text).toContain('ΕΞΑΓΩΓΗ ΠΡΟΣΚΛΗΣΕΩΝ ΜΕ ΩΡΙΜΑΝΣΗ ΕΡΓΩΝ');
  expect(text).toContain('ΠΡΟΣΚΛΗΣΗ');
  expect(text).toContain('ΩΡΙΜΑΝΣΗ ΕΡΓΩΝ');
  expect(text).toContain('Α/Α έργου');
  expect(text).toContain('Πρόσκληση σχολείων');
  expect(text).toContain('Εκπαίδευση');
  expect(text).toContain('ΕΣΠΑ 2021-2027');
  expect(text).toContain('100.000 - 200.000');
  expect(text).toContain('Ανακατασκευή οδού Αρχανών');
  expect(text).toContain('Υπεύθυνος πράξης');
  expect(text).toContain('Κώστας Αντωνίου');
  expect(text).toContain('ΜΕΛΕΤΕΣ ΕΡΓΟΥ');
  expect(text).toContain('ΑΔΕΙΟΔΟΤΗΣΕΙΣ');
  expect(text).toContain('ΤΟΠΟΓΡΑΦΙΚΑ');
  expect(text).toContain('ΕΦΟΡΕΙΑ ΑΡΧΑΙΟΤΗΤΩΝ');
  expect(text).toContain('Υποέργα');
  expect(text).toContain('1. Υποέργο οδοποιίας Α');
  expect(text).toContain('2. Υποέργο ηλεκτροφωτισμού');
  expect(text).toContain('Πρόσκληση μακρινή');
  expect(sheet['!merges'] && sheet['!merges'].length).toBeGreaterThan(0);
});

test('P3-69 διαγραφή της τροποποίησης λήξης επαναφέρει την αρχική ημερομηνία', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const { window } = app;
  const originalDeadline = dateKeyFromToday(-400);
  await openProskliseis(window);

  // Δεύτερη τροποποίηση που αλλάζει μόνο το εύρος προϋπολογισμού
  await window.getByTestId('psk-card-psk-modded').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Επίσημη τροποποίηση' }).click();
  const form = window.getByTestId('psk-mod-form');
  await expect(form).toBeVisible();
  await form.getByTestId('psk-mod-budget').fill('95.000 - 140.000');
  await form.getByTestId('psk-mod-doc-date').fill(dateKeyFromToday(-1));
  await form.getByTestId('psk-mod-description').fill('Αλλαγή μόνο εύρους προϋπολογισμού');
  await form.getByRole('button', { name: /Αποθήκευση τροποποίησης/ }).click();
  await expect(form).toHaveCount(0);

  // Διαγραφή της τροποποίησης που είχε δώσει τη νέα λήξη
  await window.getByTestId('psk-card-psk-modded').click();
  const again = window.getByTestId('psk-detail-modal');
  await expect(again).toBeVisible();
  await expect(again.getByTestId('psk-detail-deadline')).toContainText(formatDateEl(dateKeyFromToday(8)));
  await expect(again.getByTestId('psk-detail-mod-count')).toHaveText('2');
  const deadlineMod = again.getByTestId('psk-detail-mod-1');
  await expect(deadlineMod).toContainText('Ημ. Λήξης');
  await deadlineMod.getByRole('button', { name: 'Διαγραφή τροποποίησης' }).click();
  await window.getByTestId('confirm-yes').click();
  await expect(again.getByTestId('psk-detail-mod-count')).toHaveText('1', { timeout: 15000 });
  await expect(again.getByTestId('psk-detail-deadline')).toContainText(formatDateEl(originalDeadline));
  await again.getByTestId('psk-detail-close').click();

  // Η πρόσκληση γυρίζει στην παλιά λήξη, άρα και στις ληγμένες
  await expect(window.getByTestId('psk-card-psk-modded')).toHaveCount(0);
  await window.getByRole('tab', { name: /Ληγμένες/ }).click();
  const card = window.getByTestId('psk-card-psk-modded');
  await expect(card).toBeVisible();
  await expect(card).toContainText(formatDateEl(originalDeadline));

  const stored = JSON.parse(fs.readFileSync(
    path.join(app.testDir, 'ΠΡΟΣΚΛΗΣΕΙΣ', 'psk-modded', 'data.json'),
    'utf8'
  ));
  expect(stored.deadline).toBe(originalDeadline);
});

test('P3-65 οι τρεις συσχετίσεις φαίνονται πάντα, ακόμα και χωρίς σύνδεση', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  const card = window.getByTestId('psk-card-psk-far');
  await expect(card.getByText('Έργα:')).toBeVisible();
  await expect(card.getByText('Ωρίμανση:')).toBeVisible();
  await expect(card.getByText('Εντάξεις:')).toBeVisible();
  await expect(card.getByText('Χωρίς σύνδεση')).toHaveCount(3);
});

test('P3-66 νέα ένταξη από την κάρτα πρόσκλησης ανοίγει τη φόρμα με την πρόσκληση', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-new-entaxi-psk-schools').click();
  await expect(window.getByTestId('ent-form-prosklisi-selected')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('ent-form-prosklisi-selected')).toContainText('Πρόσκληση σχολείων');
  await expect(window.getByTestId('ent-form-prosklisi-selected')).toContainText('PSK-100');
  await window.getByTestId('ent-form-prosklisi-clear').click();
  await expect(window.getByTestId('ent-form-prosklisi-selected')).toHaveCount(0);
  await window.getByTestId('ent-form-prosklisi-search').fill('PSK-100');
  await window.getByTestId('ent-form-prosklisi-option-psk-schools').click();
  await expect(window.getByTestId('ent-form-prosklisi-selected')).toContainText('Πρόσκληση σχολείων');
  await window.getByTestId('ent-form-prosklisi-search').fill('ΨΜΟΔ7ΛΚ-8ΦΤ');
  await expect(window.getByTestId('ent-form-prosklisi-option-psk-modded')).toBeVisible({ timeout: 15000 });
  await window.getByTestId('ent-form-close').click();
  await expect(window.getByTestId('psk-card-new-entaxi-psk-schools')).toBeVisible({ timeout: 15000 });
  await window.getByTestId('psk-card-new-entaxi-psk-schools').click();
  await expect(window.getByTestId('ent-form-prosklisi-search')).toHaveValue('');
  await expect(window.getByTestId('ent-form-prosklisi-results')).toHaveCount(0);
  await window.getByTestId('ent-form-close').click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
});

test('P3-67 προηγμένο φίλτρο έργου ωρίμανσης', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByRole('button', { name: 'Προηγμένα φίλτρα' }).click();
  await window.getByTestId('psk-filter-linked-orimanthi').selectOption('Ανακατασκευή οδού Αρχανών');
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await expect(window.getByTestId('psk-card-psk-far')).toHaveCount(0);
});

test('P3-70 μετονομασία αρχείου μένει μετά την αποθήκευση στοιχείων', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('psk-files-upload').click();
  await window.getByTestId('file-choice-none').click();
  await expect(window.getByText(/προστέθηκε επιτυχώς|Προστέθηκαν/i)).toBeVisible({ timeout: 20000 });
  await window.getByTestId('file-rename-σχέδιο.pdf').click();
  await expect(window.getByTestId('file-rename-modal')).toBeVisible();
  await window.getByTestId('file-rename-input').fill('όροι πρόσκλησης.pdf');
  await window.getByTestId('file-rename-save').click();
  await expect(window.getByText('όροι πρόσκλησης.pdf', { exact: true }).first()).toBeVisible();
  await expect(window.getByText('όροι πρόσκλησης.pdf.pdf', { exact: true })).toHaveCount(0);
  await window.keyboard.press('Escape');
  await expect(window.getByTestId('psk-files-modal')).toHaveCount(0);
  await detail.getByRole('button', { name: 'Επεξεργασία', exact: true }).click();
  const form = window.getByTestId('psk-form');
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: /Αποθήκευση/ }).click();
  await expect(form).toHaveCount(0);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await expect(window.getByText('όροι πρόσκλησης.pdf', { exact: true }).first()).toBeVisible();
  await expect(window.getByText('σχέδιο.pdf', { exact: true })).toHaveCount(0);
  await expect(window.getByText('όροι πρόσκλησης.pdf.pdf', { exact: true })).toHaveCount(0);
});

test('P3-72 συνδεδεμένο δικαιολογητικό ωρίμανσης εμφανίζεται και αφαιρείται', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  const linkedSection = window.getByTestId('psk-linked-orimanthi-files');
  await expect(linkedSection).toBeVisible();
  await expect(linkedSection.getByText('ΜΕΛΕΤΕΣ ΕΡΓΟΥ', { exact: true })).toBeVisible();
  await expect(linkedSection.getByText('ωρίμανση', { exact: true }).first()).toBeVisible();
  await linkedSection.getByRole('button', { name: /ΜΕΛΕΤΕΣ ΕΡΓΟΥ/ }).click();
  await expect(linkedSection.getByText('ΤΟΠΟΓΡΑΦΙΚΑ', { exact: true })).toBeVisible();
  await linkedSection.getByRole('button', { name: /ΤΟΠΟΓΡΑΦΙΚΑ/ }).click();
  await expect(linkedSection.getByText('τοπογραφικο.pdf', { exact: true })).toBeVisible();
  // Αφαίρεση συνδέσμου από την πλευρά της πρόσκλησης
  await window.getByTestId('psk-linked-remove-τοπογραφικο.pdf').click();
  await window.getByTestId('confirm-yes').click();
  await expect(window.getByText(/αφαιρέθηκε από την πρόσκληση/i)).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('psk-linked-orimanthi-files')).toHaveCount(0);
});

test('P3-71 μετονομασία ομαδοποιημένου αρχείου πρόσκλησης', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await app.queueFolderPick({
    success: true,
    files: [{ filePath: path.join(sampleUpload, 'σχέδιο.pdf'), fileName: 'σχέδιο.pdf' }],
    folderName: 'Όροι',
    fileCount: 1,
  });
  await window.getByRole('button', { name: /Προσθήκη Φακέλου/ }).click();
  await expect(window.getByText(/Προστέθηκε ο φάκελος «Όροι»/)).toBeVisible({ timeout: 20000 });
  await window.getByRole('button', { name: /Όροι/ }).click();
  await window.getByTestId('file-rename-σχέδιο.pdf').click();
  await expect(window.getByTestId('file-rename-modal')).toBeVisible();
  await window.getByTestId('file-rename-input').fill('όροι.pdf');
  await window.getByTestId('file-rename-save').click();
  await expect(window.getByText('όροι.pdf', { exact: true }).first()).toBeVisible();
  await expect(window.getByText('σχέδιο.pdf', { exact: true })).toHaveCount(0);
});

test('P3-76 εξαγωγή πρόσκλησης: φάκελοι, αρχεία και αναφορά σε όλες τις καρτέλες', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const { window } = app;
  await openProskliseis(window);

  await expect(window.getByTestId('psk-card-export-psk-schools')).toBeVisible();
  await window.getByRole('tab', { name: /Ληγμένες/ }).click();
  await expect(window.getByTestId('psk-card-export-psk-expired')).toBeVisible();
  await window.getByRole('tab', { name: /Υποβληθείσες/ }).click();
  await expect(window.getByTestId('psk-card-export-psk-submitted')).toBeVisible();
  await window.getByRole('tab', { name: /Ενεργές/ }).click();
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();

  const dest = path.join(app.testDir, 'εξαγωγή-πρόσκλησης');
  fs.mkdirSync(dest, { recursive: true });
  await app.queueOpenFiles([dest]);
  await window.getByTestId('psk-card-export-psk-schools').click();
  await expect(window.getByText('Η εξαγωγή ολοκληρώθηκε')).toBeVisible({ timeout: 20000 });

  const exportRoot = path.join(dest, 'Πρόσκληση σχολείων');
  const wordPath = path.join(exportRoot, 'Αναφορά πρόσκλησης.doc');
  await expect.poll(() => fs.existsSync(wordPath), { timeout: 15000 }).toBe(true);
  expect(fs.existsSync(path.join(exportRoot, 'πρόσκληση-όροι.pdf'))).toBe(true);
  expect(fs.existsSync(path.join(exportRoot, 'Φάκελος μελετών', 'μελέτη.pdf'))).toBe(true);
  expect(fs.existsSync(path.join(exportRoot, 'Δικαιολογητικά', 'βεβαίωση.pdf'))).toBe(true);
  expect(fs.existsSync(path.join(exportRoot, 'Αρχεία πρόσκλησης'))).toBe(false);
  expect(fs.existsSync(path.join(exportRoot, 'Επισυναπτόμενα Αρχεία Υποβολής'))).toBe(false);
  expect(fs.existsSync(path.join(
    exportRoot,
    'Αρχεία από την ωρίμανση',
    'ΜΕΛΕΤΕΣ ΕΡΓΟΥ',
    'ΤΟΠΟΓΡΑΦΙΚΑ',
    'τοπογραφικο.pdf'
  ))).toBe(true);
  const word = fs.readFileSync(wordPath, 'utf8');
  expect(word).toContain('Πρόσκληση σχολείων');
  expect(word).toContain('PSK-100');
  expect(word).toContain('πρόσκληση-όροι.pdf');
  expect(word).toContain('τοπογραφικο.pdf');
  expect(word).toContain('Οδικό δίκτυο Αρχανών');
});

test('P3-77 ανέβασμα αρχείου πρόσκλησης με νέα ομάδα', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('psk-files-upload').click();
  await window.getByTestId('file-choice-new').click();
  await window.getByTestId('file-new-title').fill('Τεχνικά');
  await window.getByTestId('file-confirm-new').click();
  await expect(window.getByText(/προστέθηκε επιτυχώς|Προστέθηκαν/i)).toBeVisible({ timeout: 20000 });
  await window.getByRole('button', { name: /Τεχνικά/ }).click();
  await expect(window.getByTestId('psk-file-row-σχέδιο.pdf')).toBeVisible();
});

test('P3-78 υποομάδα μέσα σε υπάρχουσα ομάδα πρόσκλησης', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await app.queueOpenFiles([path.join(sampleUpload, 'παράρτημα.pdf')]);
  await window.getByTestId('psk-files-upload').click();
  await window.getByTestId('file-choice-subgroup').click();
  await window.getByTestId('file-subgroup-parent').selectOption('fg-justif');
  await window.getByTestId('file-subgroup-title').fill('Φορολογικά');
  await window.getByTestId('file-confirm-subgroup').click();
  await expect(window.getByText(/προστέθηκε επιτυχώς|Προστέθηκαν/i)).toBeVisible({ timeout: 20000 });
  await window.getByRole('button', { name: /Δικαιολογητικά/ }).click();
  await window.getByRole('button', { name: /Φορολογικά/ }).click();
  await expect(window.getByTestId('psk-file-row-παράρτημα.pdf')).toBeVisible();
});

test('P3-79 μαζική διαγραφή επιλεγμένων αρχείων πρόσκλησης', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await app.queueOpenFiles([path.join(sampleUpload, 'σημείωμα.pdf')]);
  await window.getByTestId('psk-files-upload').click();
  await window.getByTestId('file-choice-none').click();
  await expect(window.getByText(/προστέθηκε επιτυχώς|Προστέθηκαν/i)).toBeVisible({ timeout: 20000 });
  await window.getByTestId('psk-file-check-σημείωμα.pdf').check();
  await window.getByTestId('psk-files-bulk-delete').click();
  await window.getByTestId('confirm-yes').click();
  await expect(window.getByText(/διαγράφηκε|Διαγράφηκαν/i)).toBeVisible({ timeout: 20000 });
  await expect(window.getByTestId('psk-file-row-σημείωμα.pdf')).toHaveCount(0);
});

test('P3-80 η πράξη δηλώνεται υποβληθείσα και η πρόσκληση μένει ανοιχτή', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  const files = window.getByTestId('psk-files-modal');
  await expect(files).toBeVisible();
  await expect(files.getByTestId('psk-invitation-file-πρόσκληση-όροι.pdf')).toBeVisible();
  await expect(files.getByRole('button', { name: /Δικαιολογητικά/ })).toBeVisible();
  await expect(files.getByText('Υποβλήθηκαν 0 από 1')).toBeVisible();
  const cardKey = 'orimanthi:a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  await expect(files.getByTestId(`psk-submission-status-${cardKey}`)).toHaveText('Εκκρεμεί η υποβολή');
  await files.getByTestId(`psk-submission-mark-${cardKey}`).click();
  await files.getByTestId(`psk-submission-date-${cardKey}`).fill('2026-11-13');
  await files.getByTestId(`psk-submission-confirm-${cardKey}`).click();
  await expect(files.getByText('Υποβλήθηκε 13/11/2026')).toBeVisible({ timeout: 15000 });
  await expect(files.getByText('Υποβλήθηκαν 1 από 1')).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(files).toHaveCount(0);
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal').getByText('Υποβλήθηκε 13/11/2026')).toBeVisible();
  await window.keyboard.press('Escape');
  await window.getByTestId('psk-detail-close').click();
  await expect(window.getByTestId('psk-card-psk-schools')).toBeVisible();
  await window.getByRole('tab', { name: /Υποβληθείσες/ }).click();
  await expect(window.getByTestId('psk-card-psk-schools')).toHaveCount(0);
});

test('P3-81 η πράξη μένει ανοιχτή και το αρχείο μένει πάνω της', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByRole('tab', { name: /Ληγμένες/ }).click();
  await window.getByTestId('psk-card-psk-expired').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  const files = window.getByTestId('psk-files-modal');
  await expect(files).toBeVisible();
  const card = files.getByTestId('psk-submission-orimanthi:b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e');
  await card.getByRole('button', { name: /Δίκτυο ύδρευσης Παρανύμφων/ }).click();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await card.getByRole('button', { name: 'Προσθήκη αρχείων' }).click();
  await window.getByTestId('file-choice-none').click();
  await expect(window.getByText(/προστέθηκε επιτυχώς|Προστέθηκαν/i)).toBeVisible({ timeout: 20000 });
  await expect(files.getByTestId('psk-file-row-σχέδιο.pdf')).toBeVisible();
  await expect(files.getByTestId('psk-invitation-file-σχέδιο.pdf')).toHaveCount(0);
  await expect(files.getByRole('button', { name: 'Δήλωσε υποβολή' })).toBeVisible();
});

test('P3-82 φάκελος με πιασμένο όνομα δεν γίνεται έγγραφο της πρόσκλησης', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  const files = window.getByTestId('psk-files-modal');
  await expect(files).toBeVisible();
  await app.queueFolderPick({
    success: true,
    files: [{ filePath: path.join(sampleUpload, 'σημείωμα.pdf'), fileName: 'σημείωμα.pdf' }],
    folderName: 'Δικαιολογητικά',
    fileCount: 1,
  });
  await files.getByRole('button', { name: /Προσθήκη Φακέλου/ }).click();
  await expect(window.getByText(/Υπάρχει ήδη ομάδα με αυτό το όνομα/)).toBeVisible({ timeout: 15000 });
  await expect(files.getByTestId('psk-invitation-file-σημείωμα.pdf')).toHaveCount(0);
  await expect(files.getByTestId('psk-file-row-σημείωμα.pdf')).toHaveCount(0);
});

test('P3-85 προσθήκη φακέλου κρατά τους υποφακέλους του', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  const files = window.getByTestId('psk-files-modal');
  await expect(files).toBeVisible();
  await app.queueFolderPick({
    success: true,
    folderName: 'Πακέτο μελέτης',
    fileCount: 3,
    directories: ['Άδειες', 'Άδειες/Τοπογραφικά', 'Άδειες/Κενός'],
    files: [
      { filePath: path.join(sampleUpload, 'σημείωμα.pdf'), fileName: 'εξώφυλλο.pdf', relativeDir: '' },
      { filePath: path.join(sampleUpload, 'παράρτημα.pdf'), fileName: 'άδεια.pdf', relativeDir: 'Άδειες' },
      { filePath: path.join(sampleUpload, 'σχέδιο.pdf'), fileName: 'σχέδιο.pdf', relativeDir: 'Άδειες/Τοπογραφικά' },
    ],
  });
  await files.getByRole('button', { name: /Προσθήκη Φακέλου/ }).click();
  await expect(window.getByText(/μαζί με τους υποφακέλους του/)).toBeVisible({ timeout: 15000 });
  await files.getByRole('button', { name: /Πακέτο μελέτης/ }).click();
  await files.getByRole('button', { name: 'Άδειες' }).click();
  await expect(files.getByRole('button', { name: 'Τοπογραφικά' })).toBeVisible();
  await expect(files.getByRole('button', { name: 'Κενός' })).toBeVisible();
  await files.getByRole('button', { name: 'Τοπογραφικά' }).click();
  await expect(files.getByTestId('psk-file-row-σχέδιο.pdf')).toBeVisible();
  await expect(files.getByTestId('psk-invitation-file-εξώφυλλο.pdf')).toHaveCount(0);
});

test('P3-83 διαγραφή φακέλου πρόσκλησης σβήνει και τα αρχεία του', async ({ app }) => {
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  const files = window.getByTestId('psk-files-modal');
  await expect(files).toBeVisible();
  await files.getByTestId('psk-group-delete-fg-justif').click();
  await window.getByTestId('confirm-yes').click();
  await expect(files.getByTestId('psk-group-fg-justif')).toHaveCount(0);
  await expect(files.getByTestId('psk-file-row-βεβαίωση.pdf')).toHaveCount(0);
  await expect(files.getByTestId('psk-invitation-file-βεβαίωση.pdf')).toHaveCount(0);
});

test('P3-84 λήψη φακέλου πρόσκλησης κρατά τα αρχεία μέσα του', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const os = require('os');
  const { window } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  const files = window.getByTestId('psk-files-modal');
  await expect(files).toBeVisible();
  const dest = path.join(os.tmpdir(), `psk-folder-${Date.now()}.zip`);
  await app.queueSavePath(dest);
  await files.getByTestId('psk-group-download-fg-justif').click();
  await expect(window.getByText('Ο φάκελος λήφθηκε μαζί με τα αρχεία του')).toBeVisible({ timeout: 15000 });
  const packed = fs.readFileSync(dest);
  expect(packed.includes(Buffer.from('βεβαίωση.pdf'))).toBe(true);
  await expect(files.getByTestId('psk-group-fg-justif')).toBeVisible();
});

test('P3-86 σύμπτυξη κρατά το όνομα που γράφτηκε στη μετονομασία', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openProskliseis(window);
  await window.getByTestId('psk-card-psk-schools').click();
  await window.getByTestId('psk-detail-modal').getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('psk-files-upload').click();
  await window.getByTestId('file-choice-none').click();
  await expect(window.getByText(/προστέθηκε επιτυχώς|Προστέθηκαν/i)).toBeVisible({ timeout: 20000 });
  await window.getByTestId('file-rename-σχέδιο.pdf').click();
  const rename = window.getByTestId('file-rename-input');
  await rename.fill('να μείνει το όνομα');
  await expect(window.getByTestId('psk-window-minimize')).toBeVisible();
  await window.getByTestId('psk-window-minimize').click();
  await expect(window.getByTestId('proskliseis-window')).toBeHidden();
  await expect(window.getByTestId('file-rename-modal')).toBeHidden();
  await window.getByTestId('dock-restore-prosklisi').click();
  await expect(rename).toHaveValue('να μείνει το όνομα');
});

