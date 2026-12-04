'use strict';

const { test, expect } = require('./helpers/real-app.cjs');
const { expandCategory, openSystemItem } = require('./helpers/actions.cjs');

test('P2-15 ο κατάλογος email εκτός εφαρμογής είναι μόνο του υπερδιαχειριστή', async ({ app }) => {
  const { window } = app;
  await app.loginAsRole('ADMIN');
  await expandCategory(window, 'Σύστημα');
  await expect(window.getByTestId('btn-external-emails')).toHaveCount(0);
  await app.loginAsRole('SUPERADMIN');
  await expandCategory(window, 'Σύστημα');
  await expect(window.getByTestId('btn-external-emails')).toBeVisible();
});

test('P2-16 κενή εγγραφή δεν μπαίνει και το ίδιο email δεν διπλογράφεται', async ({ app }) => {
  const { window } = app;
  await openSystemItem(window, 'btn-external-emails');
  await expect(window.getByTestId('external-email-catalog')).toBeVisible();
  await window.getByTestId('external-email-save').click();
  await expect(window.getByTestId('external-email-error')).toHaveText('Γράψτε την επωνυμία');
  await window.getByTestId('external-email-name').fill('Τεχνική Υπηρεσία');
  await window.getByTestId('external-email-address').fill('tech@dimos.gr');
  await window.getByTestId('external-email-save').click();
  await expect(window.getByTestId('external-email-tech@dimos.gr')).toContainText('Τεχνική Υπηρεσία');
  await window.getByTestId('external-email-name').fill('Άλλο όνομα');
  await window.getByTestId('external-email-address').fill('TECH@dimos.gr');
  await window.getByTestId('external-email-save').click();
  await expect(window.getByTestId('external-email-error')).toHaveText('Αυτό το email υπάρχει ήδη');
});

test('P2-17 διόρθωση και διαγραφή επαφής εκτός εφαρμογής', async ({ app }) => {
  const { window } = app;
  await openSystemItem(window, 'btn-external-emails');
  await window.getByTestId('external-email-name').fill('Λογιστήριο');
  await window.getByTestId('external-email-address').fill('logistirio@dimos.gr');
  await window.getByTestId('external-email-save').click();
  await expect(window.getByTestId('external-email-logistirio@dimos.gr')).toBeVisible();
  await window.getByTestId('external-email-logistirio@dimos.gr').getByRole('button', { name: 'Διόρθωση' }).click();
  await window.getByTestId('external-email-name').fill('Οικονομική Υπηρεσία');
  await window.getByTestId('external-email-save').click();
  await expect(window.getByTestId('external-email-logistirio@dimos.gr')).toContainText('Οικονομική Υπηρεσία');
  await window.getByTestId('external-email-delete-logistirio@dimos.gr').click();
  await window.getByTestId('confirm-yes').click();
  await expect(window.getByTestId('external-email-logistirio@dimos.gr')).toHaveCount(0);
});
