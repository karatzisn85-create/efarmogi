'use strict';

const { test, expect } = require('./helpers/real-app.cjs');
const { readPersisted, writePersisted, discardEdit, enterEdit } = require('./helpers/actions.cjs');

const ROOT = '22SYMV000000111';
const ACT = '24SYMV000000222';

function plantChain(testDir, extra = {}) {
  writePersisted(testDir, 'proj-old', 'sub-legacy', {
    projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
    khmdhsAdam: ROOT,
    khmdhsRequestAdam: '24REQ000000111',
    projectBudget: '100.000,00',
    contractAmount: '10.000,00',
    contractDate: '2024-01-01',
    contractEndDate: '2027-03-01',
    khmdhsAdamChainMeta: { resolvedAt: '2026-06-01T00:00:00.000Z', seedAdam: ROOT },
    khmdhsContractChainHistory: [
      {
        adam: ROOT,
        isRoot: true,
        order: 0,
        contractAmount: '10.000,00',
        contractDate: '2024-01-01',
        endDate: '2027-03-01',
        title: 'Αρχική σύμβαση',
      },
      {
        adam: ACT,
        isRoot: false,
        order: 1,
        prevAdam: ROOT,
        suggestedKind: 'republication',
        contractAmount: '8.000,00',
        contractDate: '2024-06-01',
        endDate: '2027-06-01',
        title: 'Ορθή επανάληψη δοκιμής',
      },
    ],
    khmdhsDataQualityReview: {
      hasActionRequired: true,
      items: [
        {
          fieldId: 'chainKindReview',
          chainAdam: ACT,
          status: 'needs_review',
          label: 'Τι είδους είναι αυτό το έγγραφο;',
          suggestedKind: 'republication',
          hasAmount: true,
          hasKhmdhsDate: true,
        },
      ],
      resolutions: {},
    },
    khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    ...extra,
  });
}

async function settlePhaseA(window) {
  const decline = window.getByRole('button', { name: 'Όχι, τώρα όχι' });
  try {
    await decline.waitFor({ timeout: 1500 });
    await decline.click();
  } catch {
    /* χωρίς πρόταση αλλαγής κατάστασης */
  }
}

async function openReview(window) {
  await enterEdit(window, 'sub-legacy');
  await settlePhaseA(window);
  await window.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await window.getByRole('button', { name: /Εκκρεμεί έλεγχος ΚΗΜΔΗΣ/ }).click();
  await window.getByRole('button', { name: /Άνοιγμα πλήρους ελέγχου/ }).click();
  const modal = window.locator('[data-khmdhs-review-modal]');
  await modal.waitFor({ timeout: 15000 });
  return modal;
}

function chip(modal, name) {
  return modal.locator('label').filter({ hasText: new RegExp(`^${name}$`) });
}

async function saveForm(window, testDir, ready) {
  await window.getByTestId('btn-save').click();
  const keep = window.getByRole('button', { name: 'Κράτηση δεδομένων' });
  try {
    await keep.waitFor({ timeout: 2000 });
    await keep.click();
  } catch {
    /* χωρίς προειδοποίηση */
  }
  const deadline = Date.now() + 8000;
  let saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  while (Date.now() < deadline && !ready(saved)) {
    await window.waitForTimeout(300);
    saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  }
  if (!ready(saved)) {
    const lines = (await window.locator('body').innerText())
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /Απαιτ|άλλαξε|αποτυχ|Συμπληρ|Κράτηση|ασυμβ|προϋπολογ/i.test(line));
    throw new Error(lines.slice(0, 8).join(' | ') || 'η αποθήκευση δεν έγραψε την κάρτα');
  }
  return saved;
}

async function finishReview(modal, window) {
  const saveKind = modal.getByRole('button', { name: 'Αποθήκευση χαρακτηρισμού' });
  if (await saveKind.count()) {
    await saveKind.click();
    await expect(window.getByText(/Ολοκληρώθηκε|Χαρακτηρισμός αποθηκεύτηκε/)).toBeVisible();
  }
  await modal.getByRole('button', { name: 'Ολοκλήρωση ελέγχου' }).click();
  await modal.waitFor({ state: 'hidden', timeout: 10000 });
}

async function chooseRepublication(modal) {
  await modal.getByLabel('Είδος εγγράφου').selectOption('republication');
  await expect(chip(modal, 'Ποσό σύμβασης').locator('input')).toBeChecked();
  await expect(chip(modal, 'Ημερομηνίες').locator('input')).toBeChecked();
  await expect(modal.getByRole('option', { name: /^Τίτλο$/ })).toHaveCount(0);
  await expect(modal.getByRole('option', { name: /Νέα γραμμή · το αρχικό ποσό μένει/ })).toHaveCount(1);
  await expect(modal.getByText(/Οι ημερομηνίες είναι η υπογραφή και η λήξη/)).toBeVisible();
  await expect(modal.getByText(/Αντικαθιστά στην κάρτα το ποσό ή τις ημερομηνίες/)).toBeVisible();
}

test('P4-111 ορθή επανάληψη μόνο με ποσό δεν αλλάζει τις ημερομηνίες', async ({ app }) => {
  test.setTimeout(180000);
  const { window, testDir } = app;
  plantChain(testDir);
  const modal = await openReview(window);
  await chooseRepublication(modal);
  await chip(modal, 'Ημερομηνίες').click();
  await expect(chip(modal, 'Ημερομηνίες').locator('input')).not.toBeChecked();
  await finishReview(modal, window);
  const saved = await saveForm(window, testDir, (row) => /8\.000,00/.test(String(row.contractAmount || '')));
  expect(saved.khmdhsDataQualityReview?.resolutions?.[`chainKindReview::${ACT}`]?.value).toBe('republication');
  expect(String(saved.contractAmount || '')).toMatch(/8\.000,00/);
  expect(String(saved.contractDate || '')).toBe('2024-01-01');
  expect(String(saved.contractEndDate || '')).toBe('2027-03-01');
});

test('P4-112 ποσό που πληκτρολόγησε ο υπάλληλος μένει, οι ημερομηνίες της επανάληψης περνούν στην κάρτα και στο ημερολόγιο', async ({ app }) => {
  test.setTimeout(180000);
  const { window, testDir } = app;
  plantChain(testDir, {
    contractAmount: '7.000,00',
    khmdhsUserEdits: {
      fieldOverrides: {
        contractAmount: { value: '7.000,00', khmdhsValue: '10.000,00', label: 'Ποσό σύμβασης' },
      },
      excludedChainAdams: [],
      journal: [],
    },
    khmdhsDataQualityReview: {
      hasActionRequired: true,
      items: [
        {
          fieldId: 'chainKindReview',
          chainAdam: ACT,
          status: 'needs_review',
          label: 'Τι είδους είναι αυτό το έγγραφο;',
          suggestedKind: 'republication',
          hasAmount: true,
          hasKhmdhsDate: true,
        },
      ],
      resolutions: {
        'contractAmount::shared': {
          value: '7.000,00',
          khmdhsSuggestedValue: '10.000,00',
          source: 'user_manual',
        },
      },
    },
  });

  const modal = await openReview(window);
  await chooseRepublication(modal);
  await finishReview(modal, window);
  const saved = await saveForm(window, testDir, (row) => String(row.contractDate || '') === '2024-06-01');
  expect(saved.khmdhsDataQualityReview?.resolutions?.[`chainKindReview::${ACT}`]?.value).toBe('republication');
  expect(String(saved.contractAmount || '')).toMatch(/7\.000,00/);
  expect(String(saved.contractDate || '')).toBe('2024-06-01');
  expect(String(saved.contractEndDate || '')).toBe('2027-06-01');

  await window.getByTestId('edit-panel').getByRole('button', { name: 'Κλείσιμο' }).click();
  const discard = window.getByTestId('unsaved-discard');
  try {
    await discard.waitFor({ timeout: 1500 });
    await discard.click();
  } catch {
    /* η φόρμα είχε ήδη αποθηκευτεί */
  }
  await window.getByTestId('edit-panel').waitFor({ state: 'hidden', timeout: 15000 });
  await window.getByRole('button', { name: 'Ημερολόγιο Προθεσμιών' }).click();
  await window.getByTestId('calendar-jump-date').fill('2027-06-01');
  await expect(window.getByText('Ανάπλαση κεντρικής πλατείας').first()).toBeVisible({ timeout: 15000 });
});

test('P4-113 παλιά ορθή επανάληψη μόνο με τίτλο δείχνει ποσό και ημερομηνίες', async ({ app }) => {
  test.setTimeout(180000);
  const { window, testDir } = app;
  plantChain(testDir, {
    khmdhsDataQualityReview: {
      hasActionRequired: true,
      items: [
        {
          fieldId: 'chainKindReview',
          chainAdam: ACT,
          status: 'needs_review',
          label: 'Τι είδους είναι αυτό το έγγραφο;',
          suggestedKind: 'republication',
          hasAmount: true,
          hasKhmdhsDate: true,
        },
        {
          fieldId: 'contractAmount',
          status: 'needs_review',
          displayValue: '10.000,00 €',
          label: 'Ποσό σύμβασης (με ΦΠΑ)',
          contractIndex: null,
        },
      ],
      resolutions: {
        [`chainKindReview::${ACT}`]: {
          value: 'republication',
          source: 'user_confirmed',
          meta: { correctsAdam: ROOT, correctsParts: ['title'] },
        },
      },
    },
  });

  const modal = await openReview(window);
  await modal.getByRole('button', { name: /Ολοκληρωμένα από εσάς/ }).click();
  await expect(chip(modal, 'Ποσό σύμβασης').locator('input')).toBeChecked();
  await expect(chip(modal, 'Ημερομηνίες').locator('input')).toBeChecked();
  await expect(modal.getByRole('option', { name: /^Τίτλο$/ })).toHaveCount(0);
  await modal.getByRole('button', { name: 'Θα το ελέγξω αργότερα' }).click();
  await discardEdit(window);
});

test('P4-114 παράταση ενημερώνει μόνο τη λήξη', async ({ app }) => {
  test.setTimeout(180000);
  const { window, testDir } = app;
  plantChain(testDir);
  const modal = await openReview(window);
  await expect(modal.getByRole('option', { name: /Μόνο νέα προθεσμία/ })).toHaveCount(1);
  await modal.getByLabel('Είδος εγγράφου').selectOption('extension');
  await finishReview(modal, window);
  const saved = await saveForm(window, testDir, (row) => String(row.contractEndDate || '') === '2027-06-01');
  expect(String(saved.contractAmount || '')).toMatch(/10\.000,00/);
  expect(String(saved.contractDate || '')).toBe('2024-01-01');
  expect(String(saved.contractEndDate || '')).toBe('2027-06-01');
});
