'use strict';

const { test, expect } = require('./helpers/real-app.cjs');
const {
  discardEdit,
  openPhaseBEdit,
  openKhmdhsAdamField,
  runKhmdhsAdamFetch,
  writePersisted,
  toggleArchived,
  openRead,
  closeRead,
  card,
} = require('./helpers/actions.cjs');
const { REAL } = require('./helpers/laptop-data.cjs');
const { useLiveKhmdhs, waitForKhmdhsFetchOutcome } = require('./helpers/khmdhs-flows.cjs');

test('P4-90 απενταγμένο — η ανάκτηση δεν ξεκινά', async ({ app }) => {
  const { window, testDir } = app;
  writePersisted(testDir, 'proj-water', 'sub-tank', { projectStatus: 'ΑΠΕΝΤΑΓΜΕΝΟ' });
  await openPhaseBEdit(window, 'sub-tank');
  await expect(window.getByText(/απενταγμέν/i).first()).toBeVisible();
  await expect(window.getByRole('button', { name: 'Ανάκτηση', exact: true })).toHaveCount(0);
  await expect(window.getByRole('button', { name: 'Ανάκτηση από ΚΗΜΔΗΣ' })).toHaveCount(0);
  await discardEdit(window);
});

test('P4-91 κενός ΑΔΑΜ — το κουμπί ανάκτησης δεν τρέχει', async ({ app }) => {
  const { window } = app;
  await openPhaseBEdit(window, 'sub-legacy');
  const field = await openKhmdhsAdamField(window);
  await field.fill('');
  const fetchBtn = window.getByTestId('edit-panel').getByRole('button', { name: /Ανάκτηση/ }).last();
  await expect(fetchBtn).toBeDisabled();
  await discardEdit(window);
});

test('P4-92 λάθος μορφή ΑΔΑΜ — σταματά πριν το ΚΗΜΔΗΣ', async ({ app }) => {
  const { window } = app;
  await openPhaseBEdit(window, 'sub-legacy');
  const field = await openKhmdhsAdamField(window);
  await field.fill('WRONG');
  await field.blur();
  await expect(window.getByText(/Μη έγκυρη μορφή ΑΔΑΜ/)).toBeVisible();
  await expect(window.getByText(/Ανακτήθηκαν από ΚΗΜΔΗΣ/)).toHaveCount(0);
  await discardEdit(window);
});

test('P4-93 άγνωστος πραγματικός τύπος ΑΔΑΜ — η εφαρμογή το λέει', async ({ app }) => {
  test.setTimeout(180000);
  const { window } = app;
  await useLiveKhmdhs(app);
  await openPhaseBEdit(window, 'sub-legacy');
  await runKhmdhsAdamFetch(window, '26PROC000000001');
  await waitForKhmdhsFetchOutcome(window, '26PROC000000001');
  await expect(window.getByText(
    /δεν βρέθηκε|απέτυχε|ανοικτά δεδομένα|δεν είναι ακόμα διαθέσιμος/i
  ).first()).toBeVisible({ timeout: 5000 });
  await expect(window.getByText(/Ανακτήθηκαν από ΚΗΜΔΗΣ/)).toHaveCount(0);
  await discardEdit(window);
});

test('P4-129 άγνωστος ΑΔΑΜ σύμβασης — λέει ότι δεν βρέθηκε, όχι προσωρινό πρόβλημα', async ({ app }) => {
  test.setTimeout(180000);
  const { window } = app;
  await useLiveKhmdhs(app);
  await openPhaseBEdit(window, 'sub-legacy');
  await runKhmdhsAdamFetch(window, '25SYMV019999999');
  await waitForKhmdhsFetchOutcome(window, '25SYMV019999999');
  await expect(window.getByText(/Προσωρινό πρόβλημα στο ΚΗΜΔΗΣ/i)).toHaveCount(0);
  await expect(window.getByText(
    /δεν βρέθηκε|ανοικτά δεδομένα|δεν είναι ακόμα διαθέσιμος/i
  ).first()).toBeVisible({ timeout: 5000 });
  await expect(window.getByText(/Ανακτήθηκαν από ΚΗΜΔΗΣ/)).toHaveCount(0);
  await discardEdit(window);
});

test('P4-130 ακυρωμένος ΑΔΑΜ σύμβασης — ανακτά την ισχύουσα σύμβαση', async ({ app }) => {
  test.setTimeout(180000);
  const { window } = app;
  await useLiveKhmdhs(app);
  await openPhaseBEdit(window, 'sub-legacy');
  await runKhmdhsAdamFetch(window, '25SYMV016444735');
  await waitForKhmdhsFetchOutcome(window, '25SYMV016444735');
  await expect(window.getByText(/δεν ανήκει στην ανακαλυφθείσα αλυσίδα/i)).toHaveCount(0);
  const planner = window.locator('[data-khmdhs-symv-planner-modal]').filter({
    has: window.getByRole('button', { name: 'Εφαρμογή κατανομής' }),
  });
  const liveContract = window.getByText(/25SYMV016451552|24SYMV014243127/);
  await expect(planner.or(liveContract).first()).toBeVisible({ timeout: 10000 });
  await discardEdit(window);
});

test('P4-94 ολοκληρωμένο και αποπληρωμένο — χωρίς ανανέωση στην κάρτα', async ({ app }) => {
  const { window } = app;
  await toggleArchived(window);
  await openRead(window, 'sub-paid');
  await expect(window.getByTestId('btn-khmdhs-refresh')).toHaveCount(0);
});

test('P4-131 απενταγμένο με ΑΔΑΜ — χωρίς ανανέωση στην κάρτα και εκτός μαζικής', async ({ app }) => {
  const { window, testDir } = app;
  writePersisted(testDir, 'proj-water', 'sub-tank', { projectStatus: 'ΑΠΕΝΤΑΓΜΕΝΟ' });
  await app.logout();
  await app.loginAs(app.users.admin);
  await expect(card(window, 'sub-tank')).toHaveCount(0);
  await window.getByTestId('quick-status').selectOption('ΑΠΕΝΤΑΓΜΕΝΟ');
  await expect(card(window, 'sub-tank')).toBeVisible();
  await openRead(window, 'sub-tank');
  await window.getByRole('button', { name: /Β — ΚΗΜΔΗΣ/ }).click();
  await expect(window.getByTestId('btn-khmdhs-refresh')).toHaveCount(0);
  await closeRead(window);
  const elig = await window.evaluate(async () => {
    return window.electronAPI.invoke('batch-khmdhs-refresh-eligible', { actingUsername: 'e2eadmin' });
  });
  expect((elig?.eligible || []).map((x) => x.id)).not.toContain('sub-tank');
  expect((elig?.skipped || []).some((x) => x.id === 'sub-tank' && x.reason === 'Απενταγμένο')).toBe(true);
});

test('P4-132 ανεξάρτητη σύμβαση χωρίς ανάθεση σε κάρτα με σύμβαση — ρωτά πριν αλλάξει τα υπάρχοντα', async ({ app }) => {
  test.setTimeout(180000);
  const { window, testDir } = app;
  await useLiveKhmdhs(app);
  writePersisted(testDir, 'proj-old', 'sub-legacy', {
    projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
    implementationForm: 'Μια Σύμβαση',
    khmdhsAdam: REAL.advisorContract,
    khmdhsNoticeAdam: REAL.advisorNotice,
    khmdhsAwardAdam: REAL.advisorAward,
    khmdhsRequestAdam: REAL.advisorRequest,
    khmdhsChainSeedAdam: REAL.advisorContract,
    khmdhsAdamChainMeta: { seedAdam: REAL.advisorContract, resolvedAt: '2026-01-01T00:00:00.000Z' },
    khmdhsContractSnapshot: {
      referenceNumber: REAL.advisorContract,
      title: 'Υπηρεσία τεχνικού συμβούλου',
      auctionRefNo: REAL.advisorAward,
    },
    khmdhsNoticeSnapshot: { referenceNumber: REAL.advisorNotice, title: 'Προκήρυξη συμβούλου' },
  });
  await app.logout();
  await app.loginAs(app.users.admin);
  await openPhaseBEdit(window, 'sub-legacy');
  const field = await openKhmdhsAdamField(window);
  await field.fill('24SYMV014193944');
  await window.getByTestId('edit-panel').getByRole('button', { name: 'Ανάκτηση', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'Υπάρχουν ήδη δεδομένα ΚΗΜΔΗΣ' })).toBeVisible({ timeout: 60000 });
  await expect(window.getByText(/συμπληρωματική σύμβαση προστέθηκε/)).toHaveCount(0);
  await discardEdit(window);
});
