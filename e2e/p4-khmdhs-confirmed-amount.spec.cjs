'use strict';

const { test, expect } = require('./helpers/real-app.cjs');
const { readPersisted } = require('./helpers/actions.cjs');
const {
  fetchAndFinish,
  saveAndOpenDetailsPhaseB,
  completeKhmdhsAfterFetch,
} = require('./helpers/khmdhs-flows.cjs');

const ADAM = '24SYMV000000077';
const REQ = '24REQ000000077';
const AMOUNT = /12[.\s\u00a0\u202f]?400,00/;

function requestFixture() {
  return {
    ok: true,
    status: 200,
    body: {
      content: [{
        referenceNumber: REQ,
        title: 'Πρωτογενές αίτημα επιβεβαίωσης ποσού',
        isInitial: true,
        totalCostWithVAT: 148800,
        totalCostWithoutVAT: 120000,
        organization: { value: 'ΔΗΜΟΣ ΑΡΧΑΝΩΝ - ΑΣΤΕΡΟΥΣΙΩΝ' },
      }],
      requests: [REQ],
      approvedRequests: [],
      notices: [],
      auctions: [],
      contracts: [ADAM],
      payments: [],
    },
  };
}

function contractFixture({ suppressed }) {
  const row = {
    referenceNumber: ADAM,
    title: 'Σύμβαση επιβεβαίωσης ποσού',
    contractSignedDate: '2024-06-01',
    endDate: '2027-12-31',
    organization: { value: 'ΔΗΜΟΣ ΑΡΧΑΝΩΝ - ΑΣΤΕΡΟΥΣΙΩΝ' },
    contractingDataDetails: {
      contractingMembersDataList: [{ name: 'Δοκιμαστικός Ανάδοχος', vatNumber: '099000111' }],
    },
    cancelled: false,
  };
  if (!suppressed) row.totalCostWithVAT = 12400;
  else row.contractBudgetSuppressed = true;
  return {
    ok: true,
    status: 200,
    body: {
      content: [row],
      requests: [REQ],
      approvedRequests: [],
      notices: [],
      auctions: [],
      contracts: [ADAM],
      payments: [],
    },
  };
}

function queueCase(app, { suppressed }) {
  return app.queueKhmdhsFixtures({
    [ADAM]: contractFixture({ suppressed }),
    [REQ]: requestFixture(),
  });
}

function expectAmountStillConfirmed(saved, step) {
  expect(String(saved?.contractAmount || ''), step).toMatch(AMOUNT);
  const resolutions = saved?.khmdhsDataQualityReview?.resolutions || {};
  const resolution = resolutions['contractAmount::shared']
    || resolutions[`contractAmount::${ADAM}`]
    || resolutions['contractAmount::0'];
  expect(String(resolution?.value || ''), step).toMatch(AMOUNT);
  expect(saved?.khmdhsUserEdits?.fieldOverrides?.contractAmount, step).toBeFalsy();
}

async function refreshFromCard(window) {
  await window.getByTestId('btn-khmdhs-refresh').click();
  const apply = window.getByRole('button', { name: /Εφαρμογή & αποθήκευση/ });
  await expect(apply.or(window.getByText(/Εκκρεμότητες μετά|Έλεγχος & συμπλήρωση|δεν βρέθηκε/))).toBeVisible({ timeout: 90000 });
  if (await apply.count()) await apply.click();
  await completeKhmdhsAfterFetch(window, { skipReview: true });
  await expect(window.getByTestId('read-panel')).toBeVisible({ timeout: 25000 });
}

test('P4-110 επιβεβαιωμένο ποσό μένει και δεν ξαναζητιέται στην επόμενη ανανέωση', async ({ app }) => {
  test.setTimeout(360000);
  const { window, testDir } = app;
  await queueCase(app, { suppressed: false });

  await fetchAndFinish(window, 'sub-legacy', ADAM);
  await saveAndOpenDetailsPhaseB(window, 'sub-legacy', {
    testDir,
    projectId: 'proj-old',
    persistPath: 'khmdhsAdam',
    persistEquals: ADAM,
  });

  const confirmed = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expectAmountStillConfirmed(confirmed, 'μετά την επιβεβαίωση');
  await expect(window.getByTestId('read-panel').getByText(AMOUNT).first()).toBeVisible();

  await queueCase(app, { suppressed: true });
  await refreshFromCard(window);
  const once = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expectAmountStillConfirmed(once, 'πρώτη ανανέωση χωρίς ποσό από το ΚΗΜΔΗΣ');
  await expect(window.getByTestId('read-panel').getByText(AMOUNT).first()).toBeVisible();
  await expect(window.getByText(/Εκκρεμεί έλεγχος ΚΗΜΔΗΣ —/)).toHaveCount(0);

  await refreshFromCard(window);
  const twice = readPersisted(testDir, 'proj-old', 'sub-legacy');
  expectAmountStillConfirmed(twice, 'δεύτερη ανανέωση');
  await expect(window.getByTestId('read-panel').getByText(AMOUNT).first()).toBeVisible();
});
