'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('./helpers/real-app.cjs');
const {
  card,
  closeRead,
  discardEdit,
  openFiles,
  openPhaseBEdit,
  openRead,
  savePhaseAIfNeeded,
  toggleArchived,
  writePersisted,
  readPersisted,
} = require('./helpers/actions.cjs');

function plantChainWithoutContract(testDir, extra = {}) {
  return writePersisted(testDir, 'proj-old', 'sub-legacy', {
    projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
    implementationForm: 'Μια Σύμβαση',
    assignmentProcedure: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ',
    contractProcessStartDate: '2026-05-11',
    projectBudget: '37.200,00',
    contractDate: '',
    contractAmount: '',
    contractEndDate: '',
    khmdhsAdam: '',
    khmdhsContractSnapshot: null,
    khmdhsChainSeedAdam: '26REQ018986961',
    khmdhsRequestAdam: '26REQ018986961',
    khmdhsRequestSnapshot: {
      referenceNumber: '26REQ018986961',
      title: 'Εργασίες αποδυτηρίων',
      signedDate: '2026-05-11',
      totalCostWithVAT: 37200,
    },
    khmdhsNoticeAdam: '26PROC019510492',
    khmdhsNoticeSnapshot: {
      referenceNumber: '26PROC019510492',
      title: 'Πρόσκληση αποδυτηρίων',
      mappedAssignmentProcedure: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ',
    },
    khmdhsAwardAdam: '26AWRD019636424',
    khmdhsAwardSnapshot: {
      referenceNumber: '26AWRD019636424',
      title: 'Απόφαση ανάθεσης αποδυτηρίων',
      totalCostWithVAT: 36828,
    },
    khmdhsDataQualityReview: {
      hasActionRequired: false,
      items: [
        { fieldId: 'projectBudget', status: 'complete', label: 'Προϋπολογισμός αιτήματος' },
        { fieldId: 'assignmentProcedure', status: 'complete', label: 'Διαδικασία ανάθεσης' },
        { fieldId: 'contractProcessStartDate', status: 'complete', label: 'Έναρξη διαδικασίας' },
        { fieldId: 'paymentsReconciliation', status: 'complete', label: 'Εντάλματα πληρωμής' },
      ],
    },
    ...extra,
  });
}

async function saveManual(window, panel) {
  await panel.getByTestId('btn-save').click();
  const confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
}

async function fillSingleContract(panel, {
  date = '2026-08-10',
  amount = '36828',
  endDate = '2027-02-10',
} = {}) {
  if (date) await panel.locator('input[type="date"]').nth(0).fill(date);
  if (amount) {
    await panel.getByPlaceholder('π.χ. 25.254,25').fill(amount);
    await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  }
  if (endDate) await panel.locator('input[type="date"]').nth(1).fill(endDate);
}

async function switchToMany(window, panel) {
  await panel.getByRole('button', { name: /Α — Στοιχεία/ }).click();
  await panel.getByTestId('edit-implementation').selectOption('Πολλές Συμβάσεις');
  await panel.getByTestId('btn-save').click();
  await savePhaseAIfNeeded(window);
  await panel.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
}

async function changeStatus(window, panel, status) {
  await panel.getByRole('button', { name: /Α — Στοιχεία/ }).click();
  await panel.getByTestId('edit-status').selectOption(status);
  await panel.getByTestId('btn-save').click();
  await savePhaseAIfNeeded(window);
  await panel.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
}

function filesRootOf(testDir) {
  return path.join(testDir, 'proj-old', 'sub-legacy', 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ');
}

test('P4-95 ανάκτηση χωρίς σύμβαση — η χειροκίνητη συμπλήρωση αποθηκεύεται', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await expect(panel.getByText(/δεν έχει δημοσιευμένη σύμβαση/i).first()).toBeVisible();

  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await expect(panel.locator('input[type="date"]').nth(0)).toBeVisible();
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await expect(panel.getByPlaceholder('π.χ. 25.254,25')).toBeVisible();
  await panel.locator('input[type="date"]').nth(1).fill('2027-02-10');

  await panel.getByTestId('btn-save').click();
  const confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();

  await expect(window.getByText(/Απαιτείται επιτυχής ανάκτηση/)).toHaveCount(0);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contractDate).toBe('2026-08-10');
  expect(String(saved.contractAmount)).toMatch(/36\.?828/);
  expect(saved.contractEndDate).toBe('2027-02-10');
  expect(saved.khmdhsAdam || '').toBe('');
});

test('P4-96 ανάκτηση χωρίς σύμβαση — χωρίς ημερομηνία και ποσό δεν ζητά ξανά ανάκτηση', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.getByTestId('btn-save').click();
  await expect(window.getByText(/δεν έχει δημοσιευμένη σύμβαση/i).first()).toBeVisible();
  await expect(window.getByText(/Απαιτείται επιτυχής ανάκτηση/)).toHaveCount(0);
  await discardEdit(window);
});

test('P4-97 αλλαγή σε πολλές συμβάσεις — η χειροκίνητη σύμβαση μένει διαθέσιμη', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.getByRole('button', { name: /Α — Στοιχεία/ }).click();
  await panel.getByTestId('edit-implementation').selectOption('Πολλές Συμβάσεις');
  await panel.getByTestId('btn-save').click();
  await savePhaseAIfNeeded(window);
  await panel.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();

  await expect(panel.getByText(/δεν έχει αυτή τη σύμβαση/i).first()).toBeVisible();
  await expect(panel.getByText(/Αναμονή ανάκτησης/)).toHaveCount(0);
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await panel.locator('input[type="date"]').nth(1).fill('2027-02-10');

  await panel.getByTestId('btn-save').click();
  const confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();

  await expect(window.getByText(/Απαιτείται ανάκτηση ΑΔΑΜ/)).toHaveCount(0);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.implementationForm).toBe('Πολλές Συμβάσεις');
  expect(saved.contracts[0].date).toBe('2026-08-10');
  expect(String(saved.contracts[0].amount)).toMatch(/36\.?828/);
  expect(saved.contracts[0].khmdhsAdam || '').toBe('');
});

test('P4-98 χειροκίνητη σύμβαση — φαίνεται ότι την έγραψε ο υπάλληλος', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await panel.locator('input[type="date"]').nth(1).fill('2027-02-10');
  await panel.getByTestId('btn-save').click();
  const confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await expect(card(window, 'sub-legacy').getByText(/Καταχωρήθηκε από τον υπάλληλο/)).toBeVisible();

  await openRead(window, 'sub-legacy');
  const read = window.getByTestId('read-panel');
  await expect(read.getByText(/καταχωρήθηκε από τον υπάλληλο/i).first()).toBeVisible();
  await read.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await expect(read.getByText(/Καταχωρήθηκε από τον υπάλληλο/).first()).toBeVisible();
});

test('P4-99 χειροκίνητη σύμβαση — το αρχείο μπαίνει στα αρχεία του υποέργου', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await panel.locator('input[type="date"]').nth(1).fill('2027-02-10');

  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await expect(panel.getByText('α.pdf', { exact: true })).toBeVisible();

  await panel.getByTestId('btn-save').click();
  const confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('α.pdf');
  expect((saved.fileGroups || []).some((group) => (
    String(group.title || '') === 'Σύμβαση'
    && (group.files || []).some((file) => (file.name || file) === 'α.pdf')
  ))).toBe(true);

  const filesRoot = path.join(testDir, 'proj-old', 'sub-legacy', 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ');
  const found = fs.existsSync(path.join(filesRoot, 'α.pdf'))
    || fs.existsSync(path.join(filesRoot, 'Σύμβαση', 'α.pdf'));
  expect(found).toBe(true);

  await expect(card(window, 'sub-legacy').getByText(/αρχείο: α\.pdf/)).toBeVisible();
});

test('P4-100 αφαίρεση αρχείου σύμβασης — δεν μένει στα αρχεία μετά την αποθήκευση', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await panel.locator('input[type="date"]').nth(1).fill('2027-02-10');
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await expect(panel.getByText('α.pdf', { exact: true })).toBeVisible();
  await panel.getByTestId('btn-save').click();
  let confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await panel2.getByRole('button', { name: 'Αφαίρεση' }).click();
  await panel2.getByTestId('btn-save').click();
  confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName || '').toBe('');
  expect((saved.fileGroups || []).some((group) => (
    (group.files || []).some((file) => (file.name || file) === 'α.pdf')
  ))).toBe(false);
  const filesRoot = path.join(testDir, 'proj-old', 'sub-legacy', 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ');
  expect(fs.existsSync(path.join(filesRoot, 'α.pdf'))).toBe(false);
});

test('P4-101 φόρτωση αρχείου και απόρριψη — δεν μένει αρχείο στο υποέργο', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await expect(panel.getByText('α.pdf', { exact: true })).toBeVisible();
  await discardEdit(window);

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName || '').toBe('');
  const filesRoot = path.join(testDir, 'proj-old', 'sub-legacy', 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ');
  expect(fs.existsSync(path.join(filesRoot, 'α.pdf'))).toBe(false);
});

test('P4-102 πολλές συμβάσεις — η γραμμή χωρίς ΚΗΜΔΗΣ μένει διαθέσιμη', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.getByRole('button', { name: /Α — Στοιχεία/ }).click();
  await panel.getByTestId('edit-implementation').selectOption('Πολλές Συμβάσεις');
  await panel.getByTestId('btn-save').click();
  await savePhaseAIfNeeded(window);
  await panel.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await panel.locator('input[type="date"]').nth(0).fill('2026-07-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().fill('10000');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().blur();
  await panel.getByRole('button', { name: '+ Προσθήκη Σύμβασης' }).click();
  await panel.locator('input[type="date"]').nth(2).fill('2026-08-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).fill('20000');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).blur();
  await panel.getByTestId('btn-save').click();
  let confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const current = readPersisted(testDir, 'proj-old', 'sub-legacy');
  writePersisted(testDir, 'proj-old', 'sub-legacy', {
    contracts: [
      {
        ...(current.contracts[0] || {}),
        date: '2026-07-01',
        amount: '10.000,00',
        contractEndDate: '2026-12-01',
        khmdhsAdam: '24SYMV000000001',
        khmdhsContractSnapshot: {
          referenceNumber: '24SYMV000000001',
          title: 'Πρώτη σύμβαση',
        },
      },
      current.contracts[1] || {
        date: '',
        amount: '',
        contractEndDate: '',
        khmdhsAdam: '',
        khmdhsContractSnapshot: null,
      },
    ],
  });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await expect(panel2.getByText(/δεν έχει αυτή τη σύμβαση/i).first()).toBeVisible();
  await expect(panel2.getByTestId('btn-manual-contract-file-1')).toBeVisible();
  await expect(panel2.getByTestId('btn-manual-contract-file-0')).toHaveCount(0);
  const secondRow = panel2.getByTestId('btn-manual-contract-file-1').locator('xpath=ancestor::*[.//input[@type="date"]][1]');
  await secondRow.locator('input[type="date"]').first().fill('2026-08-10');
  await secondRow.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await secondRow.getByPlaceholder('π.χ. 25.254,25').blur();
  await panel2.getByTestId('btn-save').click();
  confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contracts[1].date).toBe('2026-08-10');
  expect(String(saved.contracts[1].amount)).toMatch(/36\.?828/);
  await expect(card(window, 'sub-legacy').getByText(/Καταχωρήθηκε από τον υπάλληλο/)).toBeVisible();
});

test('P4-103 αφαίρεση γραμμής με αρχείο πριν την αποθήκευση — το αρχείο δεν μένει', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.getByRole('button', { name: /Α — Στοιχεία/ }).click();
  await panel.getByTestId('edit-implementation').selectOption('Πολλές Συμβάσεις');
  await panel.getByTestId('btn-save').click();
  await savePhaseAIfNeeded(window);
  await panel.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await panel.locator('input[type="date"]').nth(0).fill('2026-07-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().fill('10000');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().blur();
  await panel.getByRole('button', { name: '+ Προσθήκη Σύμβασης' }).click();
  await panel.locator('input[type="date"]').nth(2).fill('2026-08-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).fill('20000');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).blur();
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file-1').click();
  await expect(panel.getByText('α.pdf', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Αφαίρεση Σύμβασης' }).nth(1).click();
  await panel.getByTestId('btn-save').click();
  const confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect((saved.contracts || []).some((row) => row.manualContractFileName === 'α.pdf')).toBe(false);
  expect((saved.fileGroups || []).some((group) => (
    (group.files || []).some((file) => (file.name || file) === 'α.pdf')
  ))).toBe(false);
  expect(fs.existsSync(path.join(testDir, 'proj-old', 'sub-legacy', 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ', 'α.pdf'))).toBe(false);
});

test('P4-104 ίδιο όνομα αρχείου — δεν σβήνει το υπάρχον αρχείο του υποέργου', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir, {
    fileGroups: [{ id: 'g-other', title: 'Λοιπά', files: [{ name: 'α.pdf' }] }],
  });
  const filesRoot = path.join(testDir, 'proj-old', 'sub-legacy', 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ');
  fs.mkdirSync(filesRoot, { recursive: true });
  fs.writeFileSync(path.join(filesRoot, 'α.pdf'), '%PDF-1.4 original other file\n', 'utf8');

  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  const collide = path.join(sampleUpload, 'σύμβαση-ίδιο', 'α.pdf');
  fs.mkdirSync(path.dirname(collide), { recursive: true });
  fs.writeFileSync(collide, '%PDF-1.4 contract collide\n', 'utf8');
  await app.queueOpenFiles([collide]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await expect(panel.getByText('α (1).pdf', { exact: true })).toBeVisible();
  await panel.getByTestId('btn-save').click();
  const confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('α (1).pdf');
  expect(fs.readFileSync(path.join(filesRoot, 'α.pdf'), 'utf8')).toBe('%PDF-1.4 original other file\n');
  expect(fs.existsSync(path.join(filesRoot, 'α (1).pdf'))).toBe(true);
});

test('P4-105 ξαναποθήκευση — δεν ξαναγράφει το αρχείο από την αρχική θέση', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');

  const panel = window.getByTestId('edit-panel');
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await panel.getByTestId('btn-save').click();
  let confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const filesRoot = path.join(testDir, 'proj-old', 'sub-legacy', 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ');
  fs.writeFileSync(path.join(filesRoot, 'α.pdf'), '%PDF-1.4 replaced in folder\n', 'utf8');

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await panel2.locator('input[type="date"]').nth(1).fill('2027-02-10');
  await panel2.getByTestId('btn-save').click();
  confirm = window.getByRole('button', { name: 'Αποθήκευση με τις αλλαγές μου' });
  if (await confirm.count()) await confirm.click();
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileSourcePath || '').toBe('');
  expect(fs.readFileSync(path.join(filesRoot, 'α.pdf'), 'utf8')).toBe('%PDF-1.4 replaced in folder\n');
});

test('P4-106 χειροκίνητη σύμβαση — αποθηκεύεται και χωρίς αρχείο', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });
  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contractDate).toBe('2026-08-10');
  expect(saved.manualContractFileName || '').toBe('');
});

test('P4-107 αλλαγή αρχείου σύμβασης — μένει μόνο το νέο', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await expect(panel.getByText('α.pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await app.queueOpenFiles([path.join(sampleUpload, 'παράρτημα.pdf')]);
  await panel2.getByTestId('btn-manual-contract-file').click();
  await expect(panel2.getByText('παράρτημα.pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel2);
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('παράρτημα.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'παράρτημα.pdf'))).toBe(true);
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(false);
});

test('P4-108 αρχεία υποέργου — φαίνεται η ομάδα της σύμβασης', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openFiles(window, 'sub-legacy');
  const files = window.getByTestId('file-manager');
  await expect(files.getByText(/Σύμβαση/i).first()).toBeVisible();
  await expect(files.getByText('α.pdf', { exact: true })).toBeVisible();
  await files.getByTitle('Κλείσιμο').click();
  await expect(files).toHaveCount(0);
});

test('P4-109 αφαίρεση αρχείου και απόρριψη — το αποθηκευμένο αρχείο μένει', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await panel2.getByRole('button', { name: 'Αφαίρεση' }).click();
  await discardEdit(window);

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('α.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(true);
});

test('P4-110 άκυρο ποσό — δεν αποθηκεύεται η χειροκίνητη σύμβαση', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel, { amount: '0', endDate: '' });
  await panel.getByTestId('btn-save').click();
  await expect(window.getByText(/έγκυρο ποσό σύμβασης/i).first()).toBeVisible();
  await expect(panel).toBeVisible();
  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contractDate || '').toBe('');
  await discardEdit(window);
});

test('P4-111 μόνο ημερομηνία — δεν αποθηκεύεται χωρίς ποσό', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel, { amount: '', endDate: '' });
  await panel.getByTestId('btn-save').click();
  await expect(window.getByText(/Απαιτείται ποσό σύμβασης/i).first()).toBeVisible();
  await expect(window.getByText(/Απαιτείται επιτυχής ανάκτηση/)).toHaveCount(0);
  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contractDate || '').toBe('');
  await discardEdit(window);
});

test('P4-112 μόνο ποσό — δεν αποθηκεύεται χωρίς ημερομηνία', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel, { date: '', endDate: '' });
  await panel.getByTestId('btn-save').click();
  await expect(window.getByText(/Απαιτείται ημερομηνία υπογραφής σύμβασης/i).first()).toBeVisible();
  await expect(window.getByText(/Απαιτείται επιτυχής ανάκτηση/)).toHaveCount(0);
  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contractAmount || '').toBe('');
  await discardEdit(window);
});

test('P4-113 ολοκληρωμένο — φαίνεται ότι τη σύμβαση την έγραψε ο υπάλληλος', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await changeStatus(window, panel, 'ΟΛΟΚΛΗΡΩΜΕΝΟ');
  await fillSingleContract(panel);
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });
  await expect(card(window, 'sub-legacy').getByText(/Καταχωρήθηκε από τον υπάλληλο/)).toBeVisible();
});

test('P4-114 ολοκληρωμένο και αποπληρωμένο — φαίνεται η χειροκίνητη σύμβαση', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await changeStatus(window, panel, 'ΟΛΟΚΛΗΡΩΜΕΝΟ ΚΑΙ ΑΠΟΠΛΗΡΩΜΕΝΟ');
  await fillSingleContract(panel);
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });
  await toggleArchived(window);
  await expect(card(window, 'sub-legacy').getByText(/Καταχωρήθηκε από τον υπάλληλο/)).toBeVisible();
});

test('P4-115 αλλαγή σε πολλές μετά το αρχείο — το αρχείο μένει στην πρώτη γραμμή', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await switchToMany(window, panel2);
  await expect(panel2.getByText('α.pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel2);
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.implementationForm).toBe('Πολλές Συμβάσεις');
  expect(saved.contracts[0].manualContractFileName).toBe('α.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(true);
});

test('P4-116 ξανάνοιγμα πολλών συμβάσεων — η επόμενη αποθήκευση δεν σβήνει το αρχείο', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await switchToMany(window, panel);
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file-0').click();
  await expect(panel.getByText('α.pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await expect(panel2.getByText('α.pdf', { exact: true })).toBeVisible();
  await panel2.locator('input[type="date"]').nth(1).fill('2027-02-10');
  await saveManual(window, panel2);
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contracts[0].manualContractFileName).toBe('α.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(true);
  await expect(card(window, 'sub-legacy').getByText(/αρχείο: α\.pdf/)).toBeVisible();
});

test('P4-117 δύο γραμμές με το ίδιο όνομα αρχείου — κρατιούνται και τα δύο', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await switchToMany(window, panel);
  await panel.locator('input[type="date"]').nth(0).fill('2026-07-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().fill('10000');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().blur();
  await panel.getByRole('button', { name: '+ Προσθήκη Σύμβασης' }).click();
  await panel.locator('input[type="date"]').nth(2).fill('2026-08-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).fill('20000');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).blur();

  const first = path.join(sampleUpload, 'γραμμή-1', 'α.pdf');
  const second = path.join(sampleUpload, 'γραμμή-2', 'α.pdf');
  fs.mkdirSync(path.dirname(first), { recursive: true });
  fs.mkdirSync(path.dirname(second), { recursive: true });
  fs.writeFileSync(first, '%PDF-1.4 first row\n', 'utf8');
  fs.writeFileSync(second, '%PDF-1.4 second row\n', 'utf8');
  await app.queueOpenFiles([first]);
  await panel.getByTestId('btn-manual-contract-file-0').click();
  await app.queueOpenFiles([second]);
  await panel.getByTestId('btn-manual-contract-file-1').click();
  await expect(panel.getByText('α.pdf', { exact: true })).toBeVisible();
  await expect(panel.getByText('α (1).pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contracts[0].manualContractFileName).toBe('α.pdf');
  expect(saved.contracts[1].manualContractFileName).toBe('α (1).pdf');
  expect(fs.readFileSync(path.join(filesRootOf(testDir), 'α.pdf'), 'utf8')).toBe('%PDF-1.4 first row\n');
  expect(fs.readFileSync(path.join(filesRootOf(testDir), 'α (1).pdf'), 'utf8')).toBe('%PDF-1.4 second row\n');
});

test('P4-118 ίδιο όνομα με αρχείο χωρίς ομάδα — δεν σβήνεται το υπάρχον', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  const filesRoot = filesRootOf(testDir);
  fs.mkdirSync(filesRoot, { recursive: true });
  fs.writeFileSync(path.join(filesRoot, 'α.pdf'), '%PDF-1.4 ungrouped original\n', 'utf8');

  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  const collide = path.join(sampleUpload, 'σύμβαση-χωρίς-ομάδα', 'α.pdf');
  fs.mkdirSync(path.dirname(collide), { recursive: true });
  fs.writeFileSync(collide, '%PDF-1.4 contract ungrouped collide\n', 'utf8');
  await app.queueOpenFiles([collide]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await expect(panel.getByText('α (1).pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('α (1).pdf');
  expect(fs.readFileSync(path.join(filesRoot, 'α.pdf'), 'utf8')).toBe('%PDF-1.4 ungrouped original\n');
  expect(fs.existsSync(path.join(filesRoot, 'α (1).pdf'))).toBe(true);
});

test('P4-119 όταν έρθει σύμβαση από ΚΗΜΔΗΣ — φεύγει η ένδειξη και μένει το αρχείο', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  writePersisted(testDir, 'proj-old', 'sub-legacy', {
    khmdhsAdam: '26SYMV019838498',
    khmdhsContractSnapshot: {
      referenceNumber: '26SYMV019838498',
      title: 'Σύμβαση αποδυτηρίων',
    },
  });

  await openRead(window, 'sub-legacy');
  const read = window.getByTestId('read-panel');
  await expect(read.getByText(/Καταχωρήθηκε από τον υπάλληλο/)).toHaveCount(0);
  await closeRead(window);
  await openFiles(window, 'sub-legacy');
  await expect(window.getByTestId('file-manager').getByText('α.pdf', { exact: true })).toBeVisible();
  await window.getByTestId('file-manager').getByTitle('Κλείσιμο').click();
  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('α.pdf');
});

test('P4-120 μικτές πολλές συμβάσεις — αρχείο στη γραμμή χωρίς ΚΗΜΔΗΣ', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await switchToMany(window, panel);
  await panel.locator('input[type="date"]').nth(0).fill('2026-07-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().fill('10000');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().blur();
  await panel.getByRole('button', { name: '+ Προσθήκη Σύμβασης' }).click();
  await panel.locator('input[type="date"]').nth(2).fill('2026-08-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).fill('20000');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).blur();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const current = readPersisted(testDir, 'proj-old', 'sub-legacy');
  writePersisted(testDir, 'proj-old', 'sub-legacy', {
    contracts: [
      {
        ...(current.contracts[0] || {}),
        khmdhsAdam: '24SYMV000000001',
        khmdhsContractSnapshot: { referenceNumber: '24SYMV000000001', title: 'Πρώτη σύμβαση' },
      },
      current.contracts[1],
    ],
  });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await expect(panel2.getByTestId('btn-manual-contract-file-1')).toBeVisible();
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel2.getByTestId('btn-manual-contract-file-1').click();
  await expect(panel2.getByText('α.pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel2);
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.contracts[1].manualContractFileName).toBe('α.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(true);
});

test('P4-121 αφαίρεση αποθηκευμένης γραμμής με αρχείο — το αρχείο φεύγει', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await switchToMany(window, panel);
  await panel.locator('input[type="date"]').nth(0).fill('2026-07-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().fill('10000');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().blur();
  await panel.getByRole('button', { name: '+ Προσθήκη Σύμβασης' }).click();
  await panel.locator('input[type="date"]').nth(2).fill('2026-08-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).fill('20000');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).blur();
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file-1').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await panel2.getByRole('button', { name: 'Αφαίρεση Σύμβασης' }).nth(1).click();
  await saveManual(window, panel2);
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect((saved.contracts || []).some((row) => row.manualContractFileName === 'α.pdf')).toBe(false);
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(false);
});

test('P4-122 επιστροφή σε μία σύμβαση — μένει το αρχείο της πρώτης γραμμής', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await switchToMany(window, panel);
  await panel.locator('input[type="date"]').nth(0).fill('2026-08-10');
  await panel.getByPlaceholder('π.χ. 25.254,25').fill('36828');
  await panel.getByPlaceholder('π.χ. 25.254,25').blur();
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file-0').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await panel2.getByRole('button', { name: /Α — Στοιχεία/ }).click();
  window.once('dialog', (dialog) => dialog.accept());
  await panel2.getByTestId('edit-implementation').selectOption('Μια Σύμβαση');
  await panel2.getByTestId('btn-save').click();
  await savePhaseAIfNeeded(window);
  await panel2.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await expect(panel2.getByText('α.pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel2);
  await expect(panel2).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.implementationForm).toBe('Μια Σύμβαση');
  expect(saved.manualContractFileName).toBe('α.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(true);
});

test('P4-123 απλός χρήστης βλέπει την ένδειξη και δεν επεξεργάζεται', async ({ app }) => {
  const { window, testDir } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await app.loginAsRole('USER');
  await expect(card(window, 'sub-legacy').getByText(/Καταχωρήθηκε από τον υπάλληλο/)).toBeVisible();
  await openRead(window, 'sub-legacy');
  await expect(window.getByTestId('btn-edit')).toHaveCount(0);
});

test('P4-124 αλλαγή αρχείου πριν την πρώτη αποθήκευση — μένει μόνο το τελευταίο', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await app.queueOpenFiles([path.join(sampleUpload, 'παράρτημα.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await expect(panel.getByText('παράρτημα.pdf', { exact: true })).toBeVisible();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('παράρτημα.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'παράρτημα.pdf'))).toBe(true);
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(false);
});

test('P4-125 αφαίρεση αρχείου πριν την πρώτη αποθήκευση — δεν μπαίνει στα αρχεία', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await panel.getByRole('button', { name: 'Αφαίρεση' }).click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName || '').toBe('');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(false);
});

test('P4-126 ξανάνοιγμα μίας σύμβασης — το αρχείο φαίνεται και μένει', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openPhaseBEdit(window, 'sub-legacy');
  const panel2 = window.getByTestId('edit-panel');
  await expect(panel2.getByText('α.pdf', { exact: true })).toBeVisible();
  await discardEdit(window);
  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('α.pdf');
});

test('P4-127 πολλές συμβάσεις — η κάρτα δείχνει το αρχείο της χειροκίνητης γραμμής', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await switchToMany(window, panel);
  await panel.locator('input[type="date"]').nth(0).fill('2026-07-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().fill('10000');
  await panel.getByPlaceholder('π.χ. 25.254,25').first().blur();
  await panel.getByRole('button', { name: '+ Προσθήκη Σύμβασης' }).click();
  await panel.locator('input[type="date"]').nth(2).fill('2026-08-01');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).fill('20000');
  await panel.getByPlaceholder('π.χ. 25.254,25').nth(1).blur();
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file-1').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });
  await expect(card(window, 'sub-legacy').getByText(/αρχείο: α\.pdf/)).toBeVisible();
});

test('P4-128 ανανέωση χωρίς σύμβαση στο ΚΗΜΔΗΣ — το αρχείο της χειροκίνητης μένει', async ({ app }) => {
  const { window, testDir, sampleUpload } = app;
  plantChainWithoutContract(testDir);
  await openPhaseBEdit(window, 'sub-legacy');
  const panel = window.getByTestId('edit-panel');
  await fillSingleContract(panel);
  await app.queueOpenFiles([path.join(sampleUpload, 'α.pdf')]);
  await panel.getByTestId('btn-manual-contract-file').click();
  await saveManual(window, panel);
  await expect(panel).toHaveCount(0, { timeout: 20000 });

  await openRead(window, 'sub-legacy');
  await window.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await window.getByTestId('btn-khmdhs-refresh').click();
  await expect(window.getByText(/Επιβεβαίωση ανανέωσης ΚΗΜΔΗΣ|Κατανομή εγγραφών SYMV|δεν βρέθηκε|Ανανέωση/i).first()).toBeVisible({ timeout: 60000 });
  const apply = window.getByRole('button', { name: /Εφαρμογή & αποθήκευση/ });
  if (await apply.count()) await apply.click();
  await expect(window.getByTestId('read-panel')).toBeVisible({ timeout: 25000 });
  await closeRead(window);

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expect(saved.manualContractFileName).toBe('α.pdf');
  expect(fs.existsSync(path.join(filesRootOf(testDir), 'α.pdf'))).toBe(true);
});
