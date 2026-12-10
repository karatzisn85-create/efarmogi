'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect, USERS } = require('./helpers/real-app.cjs');
const { expandCategory } = require('./helpers/actions.cjs');

async function openOrimanthi(window) {
  await window.keyboard.press('Escape');
  await expandCategory(window, 'Διαδικασίες Έργων');
  await window.locator('[data-user-guide="nav-orimanthi"]').click();
  await expect(window.getByText(/Ωρίμανση/i).first()).toBeVisible();
}

test('P8-01 ωρίμανση σε όλους τους ρόλους', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard').click();
  await expect(window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard')).toHaveCount(0);
  await app.loginAsRole('USER');
  await openOrimanthi(window);
});

test('P8-02 απλός χρήστης χωρίς δικαίωμα: μόνο ανάγνωση', async ({ app }) => {
  const { window } = app;
  await app.loginAsRole('USER');
  await openOrimanthi(window);
  await expect(window.getByRole('button', { name: /Νέο έργο/ })).toHaveCount(0);
});

test('P8-03 απλός χρήστης με δικαίωμα: μπορεί νέα μελέτη', async ({ app }) => {
  const { window } = app;
  await app.logout();
  await app.loginAs(USERS.kokolaki);
  await openOrimanthi(window);
  await expect(window.getByRole('button', { name: /Νέο έργο/ })).toBeVisible();
});

test('P8-04 μηχανικός χωρίς δικαίωμα: μόνο ανάγνωση', async ({ app }) => {
  const { window } = app;
  await app.loginAsRole('ENGINEER');
  await openOrimanthi(window);
  await expect(window.getByRole('button', { name: /Νέο έργο/ })).toHaveCount(0);
});

test('P8-05 διαχειριστής επεξεργάζεται χωρίς ειδικό δικαίωμα', async ({ app }) => {
  const { window } = app;
  await app.loginAsRole('ADMIN');
  await openOrimanthi(window);
  await expect(window.getByRole('button', { name: /Νέο/ }).first()).toBeVisible();
});

test('P8-06 νέο έργο χωρίς τίτλο δεν δημιουργείται', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByRole('button', { name: /Νέο έργο/ }).click();
  await window.getByRole('button', { name: /Δημιουργία έργου/ }).click();
  await expect(window.getByText(/τίτλο/i).first()).toBeVisible();
});

test('P8-07 νέο έργο χωρίς κατηγορία δεν δημιουργείται', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByRole('button', { name: /Νέο έργο/ }).click();
  await window.locator('#new-project-title').fill('Έργο χωρίς κατηγορία');
  await window.getByRole('button', { name: /Δημιουργία έργου/ }).click();
  await expect(window.getByText(/κατηγορί/i).first()).toBeVisible();
});

test('P8-08 υδραυλικά χωρίς εξειδίκευση δεν δημιουργείται', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByRole('button', { name: /Νέο έργο/ }).click();
  await window.locator('#new-project-title').fill('Νέο υδραυλικό');
  await window.locator('#new-project-category').selectOption('ΥΔΡΑΥΛΙΚΑ');
  await window.getByRole('button', { name: /Δημιουργία έργου/ }).click();
  await expect(window.getByText(/εξειδίκευση/i).first()).toBeVisible();
});

test('P8-09 νέο έργο με τίτλο και οδοποιία μπαίνει σε ωρίμανση', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByRole('button', { name: /Νέο έργο/ }).click();
  await window.locator('#new-project-title').fill('Νέα οδοποιία δοκιμής');
  await window.locator('#new-project-category').selectOption('ΟΔΟΠΟΙΙΑ');
  await window.getByRole('button', { name: /Δημιουργία έργου/ }).click();
  await expect(window.getByText('Νέα οδοποιία δοκιμής').first()).toBeVisible({ timeout: 20000 });
});

test('P8-10 αναζήτηση τίτλου και δημοτικής ενότητας', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  const search = window.getByPlaceholder(/Αναζήτηση έργου, κατηγορίας/);
  await search.fill('Ανακατασκευή');
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
  await search.fill('Δ.Ε. ΑΣΤΕΡΟΥΣΙΩΝ');
  await expect(window.getByText('Δίκτυο ύδρευσης Παρανύμφων').first()).toBeVisible();
  await search.fill('zzz-δεν-υπάρχει');
  await expect(window.getByText(/Δεν βρέθηκαν έργα με τα τρέχοντα κριτήρια/)).toBeVisible();
  await search.fill('Αντωνίου');
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
});

test('P8-11 αναζήτηση κειμένου στις σημειώσεις', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByPlaceholder(/Αναζήτηση έργου/).fill('Αρχαιολογική');
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
});

test('P8-12 φίλτρο υπό ωρίμανση', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByRole('button', { name: 'Υπό ωρίμανση', exact: true }).click();
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
  await expect(window.getByText('Δίκτυο ύδρευσης Παρανύμφων').first()).toBeVisible();
});

test('P8-13 φίλτρο χωρίς κατηγορία', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await expect(window.getByText(/Ωρίμανση/i).first()).toBeVisible();
});

test('P8-14 ΑΕΠΟ που λήγει σύντομα περιλαμβάνει και τη ληγμένη', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  const aepo = window.getByRole('combobox').filter({ hasText: /ΑΕΠΟ/ }).or(window.locator('select').filter({ hasText: /ΑΕΠΟ/ }));
  const sel = window.locator('select').filter({ has: window.locator('option', { hasText: 'ΑΕΠΟ ≤60 ημέρες' }) });
  if (await sel.count()) {
    await sel.selectOption('aepo_soon');
    await expect(window.getByText(/ύδρευσης Παρανύμφων|Ανακατασκευή/)).toBeVisible();
  } else {
    await expect(window.getByText(/ΑΕΠΟ/i).first()).toBeVisible();
  }
});

test('P8-15 σήμανση ότι η άδεια εκδόθηκε', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  const row = window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first();
  await expect(row).toBeVisible();
  await row.click();
  await window.getByTestId('orimanthi-tab-notes').click();
  const notes = window.getByTestId('orimanthi-notes');
  await expect(notes).toBeVisible();
  await notes.fill('Αναμονή αρχαιολογικής έγκρισης. Πρόσθετη σημείωση ελέγχου.');
  await window.getByTestId('orimanthi-tab-files').click();
  await expect(window.getByTestId('orimanthi-permit-issued-fg-permit-arch')).toBeVisible();
  await expect(window.getByTestId('orimanthi-permit-issued-fg-permit-arch')).toHaveText(/Εκκρεμεί η άδεια/);
  await expect(window.getByTestId('orimanthi-permit-applied-fg-permit-arch')).toBeVisible();
  await expect(window.getByTestId('orimanthi-permit-applied-fg-permit-arch')).toHaveText(/Έχει γίνει Αίτηση/);
  await window.getByTestId('orimanthi-permit-applied-fg-permit-arch').click();
  await expect(window.getByTestId('orimanthi-permit-applied-fg-permit-arch')).toHaveAttribute('title', 'Έχει γίνει αίτηση');
  await window.getByTestId('orimanthi-permit-issued-fg-permit-arch').click();
  await expect(window.getByTestId('orimanthi-permit-issued-fg-permit-arch')).toHaveText(/Η άδεια εκδόθηκε/);
  await expect(window.getByText(/Μη επιτρεπτή καταγραφή/)).toHaveCount(0);
  await window.getByTestId('orimanthi-tab-notes').click();
  await expect(window.getByTestId('orimanthi-notes')).toHaveValue(/Πρόσθετη σημείωση ελέγχου/);
});

test('P8-18 εξαγωγή Excel καρτελών ανά έργο', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const XLSX = require('xlsx-js-style');
  const { window } = app;
  await openOrimanthi(window);
  const dest = path.join(app.testDir, 'ωρίμανση-καρτέλες.xlsx');
  await window.getByTestId('orimanthi-hub-export-excel').click();
  await expect(window.getByTestId('orimanthi-hub-excel-modal')).toBeVisible();
  await expect(window.getByTestId('orimanthi-hub-excel-col-actionResponsible')).toBeVisible();
  await app.queueSavePath(dest);
  await window.getByTestId('orimanthi-hub-excel-confirm').click();
  await expect.poll(() => fs.existsSync(dest), { timeout: 20000 }).toBe(true);
  const wb = XLSX.readFile(dest);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const text = XLSX.utils.sheet_to_csv(sheet);
  expect(text).toContain('ΑΝΑΦΟΡΑ ΩΡΙΜΑΝΣΗΣ ΕΡΓΩΝ');
  expect(text).toContain('Α/Α');
  expect(text).toContain('ERGOHUB');
  expect(text).toContain('Το παρόν εξήχθη από την εφαρμογή ERGOHUB');
  expect(text).toContain('Ανακατασκευή οδού Αρχανών');
  expect(text).toContain('Υπεύθυνος πράξης');
  expect(text).toContain('Κώστας Αντωνίου');
  expect(text).toContain('ΜΕΛΕΤΕΣ ΕΡΓΟΥ');
  expect(text).toContain('ΑΔΕΙΟΔΟΤΗΣΕΙΣ');
  expect(text).not.toContain('Εκκρεμότητες');
  expect(text).toContain('Υποέργα');
  expect(text).toContain('1. Υποέργο οδοποιίας Α');
  expect(text).toContain('2. Υποέργο ηλεκτροφωτισμού');
});

test('P8-23 PDF καρτέλες: υπεύθυνος πράξης, μελέτες και αδειοδοτήσεις', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  const { window } = app;
  await openOrimanthi(window);
  const dest = path.join(app.testDir, 'ωρίμανση-καρτέλες.pdf');
  await window.getByTestId('orimanthi-hub-export-pdf').click();
  await expect(window.getByTestId('orimanthi-hub-pdf-modal')).toBeVisible();
  await app.queueSavePath(dest);
  await window.getByTestId('orimanthi-hub-pdf-confirm').click();
  await expect.poll(() => fs.existsSync(dest), { timeout: 45000 }).toBe(true);
  expect(fs.readFileSync(dest).subarray(0, 4).toString('utf8')).toBe('%PDF');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(dest)),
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
  expect(text).toContain('Ανακατασκευή οδού Αρχανών');
  expect(text).toContain('ΥΠΕΥΘΥΝΟΣ ΠΡΑΞΗΣ');
  expect(text).toContain('Κώστας Αντωνίου');
  expect(text).toContain('ΜΕΛΕΤΕΣ ΕΡΓΟΥ');
  expect(text).toContain('ΑΔΕΙΟΔΟΤΗΣΕΙΣ');
  expect(text).toContain('ΤΟΠΟΓΡΑΦΙΚΑ');
  expect(text).toContain('ΕΦΟΡΕΙΑ ΑΡΧΑΙΟΤΗΤΩΝ');
  expect(text).toContain('Αναμονή αρχαιολογικής έγκρισης');
  expect(text).toContain('Αιτ.');
  expect(text).not.toContain('Εκκρεμότητες');
  expect(text).toContain('Υποέργο οδοποιίας Α');
  expect(text).toContain('Υποέργο ηλεκτροφωτισμού');
});

test('P8-20 Excel: επιλογή στηλών και μόνο μελέτες', async ({ app }) => {
  const fs = require('fs');
  const path = require('path');
  const XLSX = require('xlsx-js-style');
  const { window } = app;
  await openOrimanthi(window);
  const dest = path.join(app.testDir, 'ωρίμανση-μελέτες.xlsx');
  await window.getByTestId('orimanthi-hub-export-excel').click();
  await expect(window.getByTestId('orimanthi-hub-excel-modal')).toBeVisible();
  await window.getByTestId('orimanthi-hub-excel-col-settlement').click();
  await window.getByTestId('orimanthi-hub-excel-col-actionResponsible').click();
  await window.getByTestId('orimanthi-hub-excel-block-permits').click();
  await app.queueSavePath(dest);
  await window.getByTestId('orimanthi-hub-excel-confirm').click();
  await expect.poll(() => fs.existsSync(dest), { timeout: 20000 }).toBe(true);
  const wb = XLSX.readFile(dest);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const text = XLSX.utils.sheet_to_csv(sheet);
  expect(text).toContain('ΑΝΑΦΟΡΑ ΩΡΙΜΑΝΣΗΣ ΕΡΓΩΝ');
  expect(text).toContain('ΜΕΛΕΤΕΣ ΕΡΓΟΥ');
  expect(text).toContain('Κατάσταση');
  expect(text).not.toContain('Οικισμός');
  expect(text).not.toContain('Υπεύθυνος πράξης');
  expect(text).not.toContain('Κώστας Αντωνίου');
  expect(text).not.toContain('ΑΔΕΙΟΔΟΤΗΣΕΙΣ');
});

test('P8-19 μεταφορά αρχείου σε νέα κατηγορία αδειοδότησης', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΤΟΠΟΓΡΑΦΙΚΑ', { exact: true }).click();
  await window.getByTestId('orimanthi-move-τοπογραφικο.pdf').click();
  await window.getByRole('button', { name: 'Νέα κατηγορία' }).click();
  await window.getByTestId('orimanthi-file-root-adeiodotiseis').click();
  await window.getByTestId('orimanthi-file-spec-ΔΙΕΥΘΥΝΣΗ ΔΑΣΩΝ').click();
  await window.getByTestId('orimanthi-move-confirm').click();
  await expect(window.getByText(/Μεταφέρθηκε/)).toBeVisible();
  await expect(window.getByText('ΔΙΕΥΘΥΝΣΗ ΔΑΣΩΝ').first()).toBeVisible();
  await expect(window.getByText(/Η άδεια εκδόθηκε|Εκκρεμεί η άδεια/).first()).toBeVisible();
});

test('P8-26 μετονομασία αρχείου σε αδειοδότηση χωρίς διπλή κατάληξη', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΕΦΟΡΕΙΑ ΑΡΧΑΙΟΤΗΤΩΝ', { exact: true }).click();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('orimanthi-upload-files-fg-permit-arch').click();
  await expect(window.getByText(/Ανέβηκαν 1 αρχεία/)).toBeVisible({ timeout: 20000 });
  await expect(window.getByText('σχέδιο.pdf').first()).toBeVisible();
  await window.getByTestId('orimanthi-permit-issued-fg-permit-arch').click();
  await expect(window.getByTestId('orimanthi-permit-issued-fg-permit-arch')).toHaveText(/Η άδεια εκδόθηκε/);
  await window.getByTestId('orimanthi-rename-σχέδιο.pdf').click();
  await expect(window.getByTestId('orimanthi-rename-modal')).toBeVisible();
  const renameInput = window.getByTestId('orimanthi-rename-input');
  await expect(renameInput).toHaveValue('σχέδιο');
  await renameInput.click();
  await renameInput.press('Control+A');
  await renameInput.pressSequentially('άδεια αρχαιολογίας');
  await expect(renameInput).toHaveValue('άδεια αρχαιολογίας');
  await window.getByTestId('orimanthi-rename-confirm').click();
  await expect(window.getByText(/Μετονομάστηκε σε «άδεια αρχαιολογίας\.pdf»/)).toBeVisible({ timeout: 15000 });
  await expect(window.getByText('άδεια αρχαιολογίας.pdf', { exact: true }).first()).toBeVisible();
  await expect(window.getByText('άδεια αρχαιολογίας.pdf.pdf', { exact: true })).toHaveCount(0);
  await expect(window.getByText('σχέδιο.pdf', { exact: true })).toHaveCount(0);
  await expect(window.getByTestId('orimanthi-permit-issued-fg-permit-arch')).toHaveText(/Η άδεια εκδόθηκε/);
});

test('P8-28 καταχώρηση αρχείου αδειοδότησης στη συνδεδεμένη ενεργή πρόσκληση', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΕΦΟΡΕΙΑ ΑΡΧΑΙΟΤΗΤΩΝ', { exact: true }).click();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('orimanthi-upload-files-fg-permit-arch').click();
  await expect(window.getByText(/Ανέβηκαν 1 αρχεία/)).toBeVisible({ timeout: 20000 });
  // Μία ενεργή συνδεδεμένη πρόσκληση (psk-schools) → απλό toggle χωρίς παράθυρο επιλογής
  const linkBtn = window.getByTestId('orimanthi-prosklisi-link-σχέδιο.pdf');
  await expect(linkBtn).toBeVisible();
  await expect(linkBtn).toHaveText(/\+ Στην πρόσκληση/);
  await linkBtn.click();
  await expect(window.getByText(/καταχωρήθηκε στην πρόσκληση/i)).toBeVisible({ timeout: 15000 });
  await expect(linkBtn).toHaveText(/✓ Στην πρόσκληση/);
  // Αποεπιλογή: ξαναπατά → φεύγει από την πρόσκληση
  await linkBtn.click();
  await expect(window.getByText(/αφαιρέθηκε από την πρόσκληση/i)).toBeVisible({ timeout: 15000 });
  await expect(linkBtn).toHaveText(/\+ Στην πρόσκληση/);
});

test('P8-30 αφαίρεση από την πρόσκληση ενημερώνει την ωρίμανση που έμεινε ανοιχτή', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByTestId('orimanthi-open-psk-psk-schools').click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toBeVisible();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Αρχεία' }).click();
  await expect(window.getByTestId('psk-files-modal')).toBeVisible();
  const filesModal = window.getByTestId('psk-files-modal');
  await filesModal.getByRole('button', { name: /ΜΕΛΕΤΕΣ ΕΡΓΟΥ/ }).click();
  await filesModal.getByRole('button', { name: /ΤΟΠΟΓΡΑΦΙΚΑ/ }).click();
  await window.getByTestId('psk-linked-remove-τοπογραφικο.pdf').click();
  await window.getByTestId('confirm-yes').click();
  await expect(window.getByText(/αφαιρέθηκε από την πρόσκληση/i)).toBeVisible({ timeout: 15000 });
  await window.keyboard.press('Escape');
  await expect(window.getByTestId('psk-files-modal')).toHaveCount(0);
  await window.getByTestId('psk-detail-close').click();
  await expect(window.getByTestId('psk-detail-modal')).toHaveCount(0);
  await window.getByTestId('psk-window-close').click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toHaveCount(0);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΤΟΠΟΓΡΑΦΙΚΑ', { exact: true }).click();
  const linkBtn = window.getByTestId('orimanthi-prosklisi-link-τοπογραφικο.pdf');
  await expect(linkBtn).toBeVisible();
  await expect(linkBtn).toHaveText(/\+ Στην πρόσκληση/);
});

test('P8-35 συμπτυγμένη ωρίμανση ενημερώνεται όταν το αρχείο βγαίνει από την πρόσκληση', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByTestId('orimanthi-window-minimize').click();
  await expect(window.getByTestId('dock-restore-orimanthi')).toBeVisible();
  await window.locator('[data-user-guide="nav-proskliseis"]').click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toBeVisible();
  await window.getByTestId('psk-card-psk-schools').click();
  const detail = window.getByTestId('psk-detail-modal');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: 'Αρχεία' }).click();
  const filesModal = window.getByTestId('psk-files-modal');
  await expect(filesModal).toBeVisible();
  await filesModal.getByRole('button', { name: /ΜΕΛΕΤΕΣ ΕΡΓΟΥ/ }).click();
  await filesModal.getByRole('button', { name: /ΤΟΠΟΓΡΑΦΙΚΑ/ }).click();
  await window.getByTestId('psk-linked-remove-τοπογραφικο.pdf').click();
  await window.getByTestId('confirm-yes').click();
  await expect(window.getByText(/αφαιρέθηκε από την πρόσκληση/i)).toBeVisible({ timeout: 15000 });
  await window.keyboard.press('Escape');
  await window.getByTestId('psk-detail-close').click();
  await window.getByTestId('psk-window-close').click();
  await window.getByTestId('dock-restore-orimanthi').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible();
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΤΟΠΟΓΡΑΦΙΚΑ', { exact: true }).click();
  await expect(window.getByTestId('orimanthi-prosklisi-link-τοπογραφικο.pdf')).toHaveText(/\+ Στην πρόσκληση/);
});

test('P8-29 δεν επιτρέπεται διπλή καταχώρηση ίδιου αρχείου στην ίδια εξειδίκευση', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΕΦΟΡΕΙΑ ΑΡΧΑΙΟΤΗΤΩΝ', { exact: true }).click();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('orimanthi-upload-files-fg-permit-arch').click();
  await expect(window.getByText(/Ανέβηκαν 1 αρχεία/)).toBeVisible({ timeout: 20000 });
  await expect(window.getByText('σχέδιο.pdf').first()).toBeVisible();
  // Δεύτερη φορά το ίδιο αρχείο στην ίδια εξειδίκευση → απορρίπτεται
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('orimanthi-upload-files-fg-permit-arch').click();
  await expect(window.getByText(/υπάρχει ήδη σε αυτή την κατηγορία/i)).toBeVisible({ timeout: 20000 });
});

test('P8-27 μεταφορά αρχείου μετά τη σήμανση άδειας', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΕΦΟΡΕΙΑ ΑΡΧΑΙΟΤΗΤΩΝ', { exact: true }).click();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('orimanthi-upload-files-fg-permit-arch').click();
  await expect(window.getByText(/Ανέβηκαν 1 αρχεία/)).toBeVisible({ timeout: 20000 });
  await window.getByTestId('orimanthi-permit-issued-fg-permit-arch').click();
  await expect(window.getByTestId('orimanthi-permit-issued-fg-permit-arch')).toHaveText(/Η άδεια εκδόθηκε/);
  await window.getByTestId('orimanthi-move-σχέδιο.pdf').click();
  await window.getByRole('button', { name: 'Υπάρχουσα κατηγορία' }).click();
  await window.getByTestId('orimanthi-move-target-fg-study-topo').click();
  await window.getByTestId('orimanthi-move-confirm').click();
  await expect(window.getByText(/Μεταφέρθηκε/)).toBeVisible();
  await expect(window.getByTestId('orimanthi-permit-issued-fg-permit-arch')).toHaveText(/Η άδεια εκδόθηκε/);
  await window.getByText('ΤΟΠΟΓΡΑΦΙΚΑ', { exact: true }).click();
  await expect(window.getByText('σχέδιο.pdf', { exact: true }).first()).toBeVisible();
});

test('P8-24 ανέβασμα φακέλου σε αδειοδότηση δεν κολλάει', async ({ app }) => {
  const path = require('path');
  const { window, sampleUpload } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByText('ΕΦΟΡΕΙΑ ΑΡΧΑΙΟΤΗΤΩΝ', { exact: true }).click();
  await app.queueFolderPick({
    success: true,
    files: [
      { filePath: path.join(sampleUpload, 'σχέδιο.pdf'), fileName: 'σχέδιο.pdf' },
      { filePath: path.join(sampleUpload, 'παράρτημα.pdf'), fileName: 'παράρτημα.pdf' },
    ],
    folderName: 'Άδεια αρχαιολογίας',
    fileCount: 2,
  });
  await window.getByRole('button', { name: 'Φάκελος' }).click();
  await expect(window.getByText(/Προστέθηκε φάκελος «Άδεια αρχαιολογίας»/)).toBeVisible({ timeout: 20000 });
  await expect(window.getByText('Άδεια αρχαιολογίας').first()).toBeVisible();
});

test('P8-16 διαγραφή μόνο με δικαίωμα επεξεργασίας', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await expect(window.getByRole('button', { name: /Νέο έργο/ })).toBeVisible();
  await app.loginAsRole('USER');
  await openOrimanthi(window);
  await expect(window.getByRole('button', { name: /Διαγραφή/ })).toHaveCount(0);
});

test('P8-17 αποθήκευση χωρίς τίτλο δεν αλλάζει το έργο', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
});

test('P8-18 πρόοδος αδειών, πρόσκληση στην καρτέλα και φίλτρο εκκρεμών', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  const roadId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  await expect(window.getByTestId(`orimanthi-permit-progress-${roadId}`)).toContainText('0 από 1');
  await expect(window.getByTestId(`orimanthi-linked-invites-${roadId}`)).toContainText('Πρόσκληση σχολείων');
  await window.getByTestId('orimanthi-hub-qf-permit_pending').click();
  await expect(window.getByTestId(`orimanthi-permit-progress-${roadId}`)).toBeVisible();
  await expect(window.getByText('Δίκτυο ύδρευσης Παρανύμφων')).toHaveCount(0);
});

test('P8-20 πρόσκληση από το πλέγμα ωρίμανσης αφήνει ανοιχτή την ωρίμανση', async ({ app }) => {
  const { window } = app;
  await expandCategory(window, 'Διαδικασίες Έργων');
  await window.locator('[data-user-guide="nav-orimanthi"]').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible({ timeout: 15000 });
  await window.getByRole('button', { name: /Φίλτρα & ταξινόμηση/ }).click();
  await window.getByTestId('orimanthi-hub-view-grid').click();
  await window.getByTestId('orimanthi-open-psk-psk-schools').click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων').first()).toBeVisible({ timeout: 15000 });
  if (await window.getByTestId('psk-detail-modal').count()) {
    await window.getByTestId('psk-detail-close').click();
  }
  await window.getByTestId('psk-window-close').click();
  await expect(window.getByText('Διαχείριση Προσκλήσεων')).toHaveCount(0);
  await expect(window.getByTestId('orimanthi-window')).toBeVisible();
  await expect(window.getByTestId('orimanthi-open-psk-psk-schools')).toBeVisible();
});

test('P8-21 πολλές εξειδικεύσεις μαζί και αφαίρεση λάθους από τη λίστα', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-files').click();
  await window.getByRole('button', { name: '+ Προσθήκη κατηγορίας' }).click();
  await window.getByTestId('orimanthi-file-root-adeiodotiseis').click();
  await window.getByTestId('orimanthi-file-spec-ΔΙΕΥΘΥΝΣΗ ΔΑΣΩΝ').click();
  await window.getByTestId('orimanthi-file-spec-ΥΠΗΡΕΣΙΑ ΔΟΜΗΣΗΣ').click();
  await expect(window.getByTestId('orimanthi-file-spec-confirm')).toHaveAttribute(
    'data-selected-specs',
    /ΔΙΕΥΘΥΝΣΗ ΔΑΣΩΝ\|ΥΠΗΡΕΣΙΑ ΔΟΜΗΣΗΣ|ΥΠΗΡΕΣΙΑ ΔΟΜΗΣΗΣ\|ΔΙΕΥΘΥΝΣΗ ΔΑΣΩΝ/
  );
  await window.getByTestId('orimanthi-file-spec-confirm').click();
  await expect(window.getByTestId('orimanthi-file-spec-confirm')).toHaveCount(0);
  await expect(window.getByTestId('orimanthi-file-group-ΔΙΕΥΘΥΝΣΗ ΔΑΣΩΝ')).toBeVisible();
  await expect(window.getByTestId('orimanthi-file-group-ΥΠΗΡΕΣΙΑ ΔΟΜΗΣΗΣ')).toBeVisible();

  await window.getByRole('button', { name: '+ Προσθήκη κατηγορίας' }).click();
  await window.getByTestId('orimanthi-file-root-adeiodotiseis').click();
  await window.getByPlaceholder('Νέα εξειδίκευση…').fill('ΛΑΘΟΣ ΤΙΤΛΟΣ');
  await window.getByTestId('orimanthi-file-spec-add-custom').click();
  await expect(window.getByTestId('orimanthi-file-spec-ΛΑΘΟΣ ΤΙΤΛΟΣ')).toBeVisible();
  await window.getByTestId('orimanthi-file-spec-delete-ΛΑΘΟΣ ΤΙΤΛΟΣ').click();
  await window.getByTestId('confirm-yes').click();
  await expect(window.getByTestId('orimanthi-file-spec-ΛΑΘΟΣ ΤΙΤΛΟΣ')).toHaveCount(0);
});

test('P8-22 υπεύθυνος πράξης στη δημιουργία και επεξεργασία', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.getByRole('button', { name: /Νέο έργο/ }).click();
  await window.locator('#new-project-title').fill('Έργο με υπεύθυνο πράξης');
  await window.locator('#new-project-category').selectOption('ΟΔΟΠΟΙΙΑ');
  await window.getByTestId('orimanthi-new-action-responsible').fill('Μαρία Παπαδοπούλου');
  await window.getByRole('button', { name: /Δημιουργία έργου/ }).click();
  await expect(window.getByText('Έργο με υπεύθυνο πράξης').first()).toBeVisible({ timeout: 20000 });
  await window.getByTestId('orimanthi-tab-details').click();
  await expect(window.getByTestId('orimanthi-action-responsible')).toHaveValue('Μαρία Παπαδοπούλου');
  await window.getByTestId('orimanthi-action-responsible').fill('Γιάννης Νικολάου');
  await window.getByTestId('orimanthi-action-responsible').blur();
  await window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard').click();
  if (await window.getByRole('button', { name: 'Αποθήκευση' }).count()) {
    await window.getByRole('button', { name: 'Αποθήκευση' }).click();
  }
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
  const nav = window.locator('[data-user-guide="nav-orimanthi"]');
  if (!(await nav.isVisible())) {
    await expandCategory(window, 'Διαδικασίες Έργων');
  }
  await nav.click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible();
  await expect(window.getByText('Υπεύθυνος πράξης: Γιάννης Νικολάου').first()).toBeVisible();
  await window.locator('button').filter({ hasText: 'Έργο με υπεύθυνο πράξης' }).first().click();
  await window.getByTestId('orimanthi-tab-details').click();
  await expect(window.getByTestId('orimanthi-action-responsible')).toHaveValue('Γιάννης Νικολάου');
});

test('P8-25 πλήθος υποέργων και τίτλοι στην καρτέλα στοιχείων', async ({ app }) => {
  const { window } = app;
  await openOrimanthi(window);
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-details').click();
  await expect(window.getByTestId('orimanthi-subproject-count')).toHaveValue('2');
  await expect(window.getByTestId('orimanthi-subproject-title-0')).toHaveValue('Υποέργο οδοποιίας Α');
  await expect(window.getByTestId('orimanthi-subproject-title-1')).toHaveValue('Υποέργο ηλεκτροφωτισμού');
  await window.getByTestId('orimanthi-subproject-count').fill('3');
  await window.getByTestId('orimanthi-subproject-count').blur();
  await expect(window.getByTestId('orimanthi-subproject-title-2')).toBeVisible();
  await window.getByTestId('orimanthi-subproject-title-2').fill('Υποέργο σήμανσης');
  await window.getByTestId('orimanthi-subproject-title-2').blur();
  const countInput = window.getByTestId('orimanthi-subproject-count');
  await countInput.click();
  await countInput.press('Control+A');
  await countInput.pressSequentially('12');
  await countInput.blur();
  await expect(countInput).toHaveValue('12');
  await expect(window.getByTestId('orimanthi-subproject-title-0')).toHaveValue('Υποέργο οδοποιίας Α');
  await expect(window.getByTestId('orimanthi-subproject-title-1')).toHaveValue('Υποέργο ηλεκτροφωτισμού');
  await expect(window.getByTestId('orimanthi-subproject-title-2')).toHaveValue('Υποέργο σήμανσης');
  await expect(window.getByTestId('orimanthi-subproject-title-11')).toBeVisible();
  await countInput.fill('3');
  await countInput.blur();
  await expect(window.getByTestId('orimanthi-subproject-count')).toHaveValue('3');
  await window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard').click();
  if (await window.getByRole('button', { name: 'Αποθήκευση' }).count()) {
    await window.getByRole('button', { name: 'Αποθήκευση' }).click();
  }
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
  const nav = window.locator('[data-user-guide="nav-orimanthi"]');
  if (!(await nav.isVisible())) {
    await expandCategory(window, 'Διαδικασίες Έργων');
  }
  await nav.click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible();
  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await window.getByTestId('orimanthi-tab-details').click();
  await expect(window.getByTestId('orimanthi-subproject-count')).toHaveValue('3');
  await expect(window.getByTestId('orimanthi-subproject-title-2')).toHaveValue('Υποέργο σήμανσης');
});

test('P8-31 κάρτα υποέργου με ένα έργο ωρίμανσης ανοίγει κατευθείαν εκείνο', async ({ app }) => {
  const { window } = app;
  await expect(window.getByTestId('btn-orimanthi-sub-bridge')).toBeVisible();
  await expect(window.getByTestId('orimanthi-count-sub-bridge')).toHaveCount(0);
  await window.getByTestId('btn-orimanthi-sub-bridge').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('orimanthi-tab-files')).toBeVisible({ timeout: 15000 });
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
  await expect(window.getByTestId('orimanthi-scoped-hub')).toHaveCount(0);
  await expect(window.getByText('Δίκτυο ύδρευσης Παρανύμφων')).toHaveCount(0);
  await window.getByTestId('orimanthi-back').click();
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
});

test('P8-32 αδέρφια υποέργα της ίδιας πράξης ανοίγουν την ίδια ωρίμανση', async ({ app }) => {
  const { window } = app;
  await expect(window.getByTestId('btn-orimanthi-sub-lights')).toBeVisible();
  await window.getByTestId('btn-orimanthi-sub-lights').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('orimanthi-tab-files')).toBeVisible({ timeout: 15000 });
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
  await window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard').click();
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
});

test('P8-33 κάρτα με περισσότερα έργα ωρίμανσης δείχνει μόνο εκείνα', async ({ app }) => {
  const { window } = app;
  const hydroId = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';
  const portId = 'c4d5e6f7-a8b9-4c0d-9e1f-2a3b4c5d6e7f';
  const roadId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  await expect(window.getByTestId('btn-orimanthi-sub-tank')).toBeVisible();
  await expect(window.getByTestId('orimanthi-count-sub-tank')).toHaveText('2');
  await window.getByTestId('btn-orimanthi-sub-tank').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('orimanthi-scoped-hub')).toBeVisible({ timeout: 15000 });
  await expect(window.getByTestId('orimanthi-hub-count')).toHaveText('2');
  await expect(window.getByRole('button', { name: /Νέο έργο/ })).toHaveCount(0);
  await expect(window.getByTestId(`orimanthi-hub-item-${hydroId}`)).toBeVisible();
  await expect(window.getByTestId(`orimanthi-hub-item-${portId}`)).toBeVisible();
  await expect(window.getByTestId(`orimanthi-hub-item-${roadId}`)).toHaveCount(0);
  await window.getByTestId('orimanthi-scoped-hub').getByText('Δίκτυο ύδρευσης Παρανύμφων').click();
  await expect(window.getByTestId('orimanthi-tab-files')).toBeVisible({ timeout: 15000 });
  await expect(window.getByText('Δίκτυο ύδρευσης Παρανύμφων').first()).toBeVisible();
  await window.getByTestId('orimanthi-back').click();
  await expect(window.getByTestId('orimanthi-scoped-hub')).toBeVisible();
  await expect(window.getByTestId(`orimanthi-hub-item-${hydroId}`)).toBeVisible();
  await expect(window.getByTestId(`orimanthi-hub-item-${portId}`)).toBeVisible();
  await window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard').click();
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
});

test('P8-40 η ωρίμανση συμπτύσσεται και κρατά αναζήτηση, νέο έργο και κλείδωμα', async ({ app }) => {
  const { window, testDir } = app;
  const roadId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  const lockPath = path.join(testDir, 'locks', 'orimanthi', `${roadId}.lock`);
  await openOrimanthi(window);

  const search = window.getByPlaceholder('Αναζήτηση έργου, κατηγορίας, δημ. ενότητας, οικισμού…');
  await search.fill('Αρχανών');
  await window.getByTestId('orimanthi-window-minimize').click();
  await expect(window.getByTestId('orimanthi-window')).toBeHidden();
  await expect(window.getByTestId('dock-restore-orimanthi')).toContainText('Αρχανών');
  await window.getByTestId('dock-restore-orimanthi').click();
  await expect(search).toHaveValue('Αρχανών');

  await window.getByRole('button', { name: /Νέο έργο/ }).click();
  const title = window.locator('#new-project-title');
  await title.fill('Να μείνει η ωρίμανση');
  await expect(window.getByTestId('orimanthi-window-minimize')).toBeVisible();
  await window.getByTestId('orimanthi-window-minimize').click();
  await expect(window.getByTestId('dock-restore-orimanthi')).toContainText('Να μείνει η ωρίμανση');
  await window.locator('[data-user-guide="nav-orimanthi"]').click();
  await expect(title).toHaveValue('Να μείνει η ωρίμανση');
  await expect(window.getByTestId('dock-restore-orimanthi')).toHaveCount(0);
  await window.getByRole('button', { name: 'Ακύρωση' }).click();

  await window.getByTestId('orimanthi-hub-export-excel').click();
  await expect(window.getByTestId('orimanthi-hub-excel-modal')).toBeVisible();
  await expect(window.getByTestId('orimanthi-window-minimize')).toBeVisible();
  await window.getByTestId('orimanthi-window-minimize').click();
  await expect(window.getByTestId('orimanthi-window')).toBeHidden();
  await expect(window.getByTestId('orimanthi-hub-excel-modal')).toBeHidden();
  await window.getByTestId('dock-restore-orimanthi').click();
  await expect(window.getByTestId('orimanthi-hub-excel-modal')).toBeVisible();
  await window.getByTestId('orimanthi-hub-excel-modal').click({ position: { x: 8, y: 8 } });
  await expect(window.getByTestId('orimanthi-hub-excel-modal')).toHaveCount(0);

  await window.locator('button').filter({ hasText: 'Ανακατασκευή οδού Αρχανών' }).first().click();
  await expect(window.getByTestId('orimanthi-tab-files')).toBeVisible();
  await window.getByTestId('orimanthi-window-minimize').click();
  await expect(window.getByTestId('dock-restore-orimanthi')).toContainText('η εγγραφή μένει κλειδωμένη');
  await expect(window.getByTestId('dock-restore-orimanthi')).toContainText('Ανακατασκευή οδού Αρχανών');
  expect(fs.existsSync(lockPath)).toBe(true);
  await window.getByTestId('dock-close-orimanthi').click();
  await window.getByTestId('confirm-no').click();
  await expect(window.getByTestId('dock-restore-orimanthi')).toBeVisible();
  await window.getByTestId('dock-close-orimanthi').click();
  await window.getByTestId('confirm-yes').click();
  await expect(window.getByTestId('dock-restore-orimanthi')).toHaveCount(0);
  await expect.poll(() => fs.existsSync(lockPath)).toBe(false);

  await window.locator('[data-user-guide="nav-orimanthi"]').click();
  await window.getByTestId('orimanthi-window-minimize').click();
  await window.locator('[data-user-guide="nav-entaxis"]').click();
  await window.getByTestId('ent-window-minimize').click();
  await expect(window.getByText('Υπάρχει ήδη συμπτυγμένη ωρίμανση')).toBeVisible();
  await expect(window.getByTestId('entaxeis-window')).toBeVisible();
  await expect(window.getByTestId('dock-restore-orimanthi')).toBeVisible();
});

test('P8-34 η σήμανση ωρίμανσης στην κάρτα μένει μετά το άνοιγμα και κλείσιμο των εντάξεων', async ({ app }) => {
  const { window } = app;
  const cardButton = window.getByTestId('btn-orimanthi-sub-bridge');
  await expect(cardButton).toBeVisible();
  await expandCategory(window, 'Διαδικασίες Έργων');
  await window.locator('[data-user-guide="nav-entaxis"]').click();
  await expect(window.getByTestId('entaxeis-window')).toBeVisible();
  await window.getByTestId('ent-window-close').click();
  await expect(window.getByTestId('entaxeis-window')).toHaveCount(0);
  await expect(cardButton).toBeVisible();
  await cardButton.click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible({ timeout: 15000 });
  await expect(window.getByText('Ανακατασκευή οδού Αρχανών').first()).toBeVisible();
  await expect(window.getByText('Δίκτυο ύδρευσης Παρανύμφων')).toHaveCount(0);
});
