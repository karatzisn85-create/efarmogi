'use strict';

const path = require('path');
const { test, expect } = require('./helpers/real-app.cjs');
const { expandCategory } = require('./helpers/actions.cjs');

async function openPending(window) {
  await expandCategory(window, 'Χώρος Εργασίας');
  await window.getByTestId('nav-pending-items').click();
  await expect(window.getByTestId('pending-items')).toBeVisible();
}

test('P3-51 εκκρεμότητα μία γραμμή· ο άσχετος συνάδελφος δεν τη βλέπει', async ({ app }) => {
  const { window } = app;
  await openPending(window);
  await window.getByTestId('pending-create').click();
  await window.getByTestId('pending-title').fill('Τηλεφώνημα δημάρχου');
  await window.getByTestId('pending-note').fill('Να απαντήσω για την άδεια');
  await window.getByTestId('pending-save').click();
  await expect(window.getByTestId('pending-list').getByText('Τηλεφώνημα δημάρχου')).toBeVisible();
  await window.getByTestId('pending-list').getByText('Τηλεφώνημα δημάρχου').click();
  await window.getByTestId('pending-comment').fill('Το κρατάω εγώ');
  await window.getByTestId('pending-send').click();
  await expect(window.getByTestId('pending-thread')).toContainText('Το κρατάω εγώ');
  await window.getByTestId('pending-complete').click();
  await expect(window.getByTestId('pending-list').getByText('Τηλεφώνημα δημάρχου')).toHaveCount(0);
  await expect(window.getByTestId('pending-detail')).toHaveCount(0);
  await window.getByTestId('pending-filter-done').click();
  await expect(window.getByTestId('pending-list').getByText('Τηλεφώνημα δημάρχου')).toBeVisible();
  await window.getByTestId('pending-list').getByText('Τηλεφώνημα δημάρχου').click();
  await window.getByTestId('pending-reopen').click();
  await expect(window.getByTestId('pending-detail')).toContainText('Τηλεφώνημα δημάρχου');
  await expect(window.getByTestId('pending-list').getByText('Τηλεφώνημα δημάρχου')).toBeVisible();
  await expect(window.getByTestId('pending-complete')).toBeVisible();
  await window.getByRole('button', { name: 'Κλείσιμο' }).click();

  await app.loginAsRole('ENGINEER');
  await openPending(window);
  await expect(window.getByText('Τηλεφώνημα δημάρχου')).toHaveCount(0);
  await window.getByRole('button', { name: 'Κλείσιμο' }).click();

  await app.loginAsRole('USER');
  await openPending(window);
  await expect(window.getByText('Τηλεφώνημα δημάρχου')).toHaveCount(0);
  await window.getByTestId('pending-create').click();
  await window.getByTestId('pending-title').fill('Υπενθύμιση χρήστη');
  await window.getByTestId('pending-save').click();
  await expect(window.getByTestId('pending-list').getByText('Υπενθύμιση χρήστη')).toBeVisible();
});

test('P3-53 στην εκκρεμότητα μπαίνει αρχείο από το μενού ειδών', async ({ app }) => {
  const { window, sampleUpload } = app;
  await openPending(window);
  await window.getByTestId('pending-create').click();
  await window.getByTestId('pending-title').fill('Πρακτικό με αρχείο');
  await window.getByTestId('pending-save').click();
  await window.getByTestId('pending-list').getByText('Πρακτικό με αρχείο').click();
  await app.queueOpenFiles([path.join(sampleUpload, 'σχέδιο.pdf')]);
  await window.getByTestId('pending-add-files').click();
  await window.getByTestId('pending-file-pdf').click();
  await expect(window.getByTestId('pending-thread')).toContainText('σχέδιο.pdf');
});

test('P3-52 ο διαχειριστής βλέπει εκκρεμότητα που κατέγραψε άλλος', async ({ app }) => {
  const { window } = app;
  await app.loginAsRole('ENGINEER');
  await openPending(window);
  await window.getByTestId('pending-create').click();
  await window.getByTestId('pending-title').fill('Έγγραφο περιφέρειας');
  await window.getByTestId('pending-save').click();
  await expect(window.getByTestId('pending-list').getByText('Έγγραφο περιφέρειας')).toBeVisible();
  await window.getByRole('button', { name: 'Κλείσιμο' }).click();

  await app.loginAsRole('ADMIN');
  await openPending(window);
  await expect(window.getByTestId('pending-list').getByText('Έγγραφο περιφέρειας')).toBeVisible();
  await expect(window.getByText(/Την κατέγραψε/)).toBeVisible();
});
