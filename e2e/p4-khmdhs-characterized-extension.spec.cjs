'use strict';

const { test, expect } = require('./helpers/real-app.cjs');
const { openRead, readPersisted, writePersisted } = require('./helpers/actions.cjs');
const { useLiveKhmdhs } = require('./helpers/khmdhs-flows.cjs');

const MAIN = '24SYMV015681406';
const FIRST_EXTENSION = '25SYMV017759672';
const LATER_EXTENSION = '26SYMV020177493';
const SEED = '23REQ013640303';

test('P4-111 ανανέωση δεν ξαναρωτά παράταση που έχει ήδη χαρακτηριστεί', async ({ app }) => {
  test.setTimeout(420000);
  const { window, testDir } = app;
  await useLiveKhmdhs(app);

  writePersisted(testDir, 'proj-old', 'sub-legacy', {
    projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
    implementationForm: 'Μια Σύμβαση',
    khmdhsAdam: MAIN,
    khmdhsChainSeedAdam: SEED,
    khmdhsRequestAdam: SEED,
    contractAmount: '1,00',
    contractDate: '2024-10-30',
    contractEndDate: '2025-10-30',
    hasSupplementaryContracts: true,
    supplementaryContracts: [{
      date: '2024-10-30',
      amount: '',
      comments: 'Παράταση',
      khmdhsAdam: FIRST_EXTENSION,
    }],
    khmdhsContractChainHistory: [
      { adam: MAIN, kind: 'contract', label: 'Αρχική σύμβαση', isRoot: true },
      { adam: FIRST_EXTENSION, kind: 'extension', userKind: 'extension', label: 'Παράταση' },
      { adam: LATER_EXTENSION, kind: 'extension', userKind: 'extension', label: 'Παράταση' },
    ],
    khmdhsSymvChainPlan: {
      createdAt: '2026-11-12T07:05:07.964Z',
      items: [
        { adam: MAIN, role: 'main', date: '2024-10-30', amount: '1,00' },
        { adam: FIRST_EXTENSION, role: 'extension', date: '2024-10-30', amount: '' },
      ],
    },
    khmdhsDataQualityReview: {
      items: [],
      resolutions: {
        [`chainKindReview::${LATER_EXTENSION}`]: {
          value: 'extension',
          resolvedAt: '2026-11-13T07:14:11.835Z',
        },
      },
    },
  });

  await app.logout();
  await app.loginAs(app.users.admin);
  await openRead(window, 'sub-legacy');
  const expiryLater = window.getByRole('button', { name: 'Όχι, τώρα όχι' });
  try {
    await expiryLater.waitFor({ timeout: 5000 });
    await expiryLater.click();
  } catch {
    /* χωρίς πρόταση λήξης */
  }
  await window.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await window.getByTestId('btn-khmdhs-refresh').click();

  const planner = window.getByRole('heading', { name: 'Κατανομή εγγραφών SYMV' });
  const confirm = window.getByRole('heading', { name: 'Επιβεβαίωση ανανέωσης ΚΗΜΔΗΣ' });
  await expect(planner.or(confirm)).toBeVisible({ timeout: 300000 });
  await expect(planner).toHaveCount(0);
  await expect(confirm).toBeVisible();

  const apply = window.getByRole('button', { name: /Εφαρμογή & αποθήκευση/ });
  await expect(apply).toBeVisible();
  await apply.click();
  try {
    await expiryLater.waitFor({ timeout: 8000 });
    await expiryLater.click();
  } catch {
    /* χωρίς πρόταση λήξης μετά την αποθήκευση */
  }
  await expect(window.getByTestId('read-panel')).toBeVisible({ timeout: 30000 });

  const saved = readPersisted(testDir, 'proj-old', 'sub-legacy');
  const planAdams = (saved.khmdhsSymvChainPlan?.items || []).map((item) => String(item.adam || '').toUpperCase());
  expect(planAdams).toContain(LATER_EXTENSION);
  expect(saved.khmdhsSymvChainPlan.items.find((item) => String(item.adam).toUpperCase() === LATER_EXTENSION)?.role).toBe('extension');
  expect(saved.khmdhsDataQualityReview?.resolutions?.[`chainKindReview::${LATER_EXTENSION}`]?.value).toBe('extension');
});
