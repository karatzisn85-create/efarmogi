'use strict';

const { test, expect } = require('./helpers/real-app.cjs');
const { expandCategory } = require('./helpers/actions.cjs');

async function markScroll(window) {
  return window.getByTestId('dashboard-scroll').evaluate((el) => {
    const max = el.scrollHeight - el.clientHeight;
    const target = max > 40 ? Math.min(280, max) : 0;
    el.scrollTop = target;
    return el.scrollTop;
  });
}

async function readScroll(window) {
  return window.getByTestId('dashboard-scroll').evaluate((el) => el.scrollTop);
}

async function scrimFilter(window, testId) {
  return window.getByTestId(testId).evaluate((el) => getComputedStyle(el).backdropFilter);
}

async function shellFilter(window, testId) {
  return window.getByTestId(testId).locator(':scope > *').first().evaluate((el) => getComputedStyle(el).backdropFilter);
}

function isFlat(value) {
  return !value || value === 'none';
}

test('P1-40 τα μεγάλα παράθυρα δεν θαλώνουν τη λίστα και δεν της αλλάζουν θέση', async ({ app }) => {
  const { window } = app;
  const card = window.getByTestId('btn-orimanthi-sub-bridge');
  await expect(card).toBeVisible();
  const marked = await markScroll(window);

  await expandCategory(window, 'Διαδικασίες Έργων');
  await window.locator('[data-user-guide="nav-entaxis"]').click();
  await expect(window.getByTestId('entaxeis-window')).toBeVisible();
  expect(isFlat(await scrimFilter(window, 'entaxeis-window'))).toBe(true);
  expect(isFlat(await shellFilter(window, 'entaxeis-window'))).toBe(true);
  await expect(card).toHaveCount(1);
  expect(await readScroll(window)).toBe(marked);
  await window.getByTestId('ent-window-close').click();
  await expect(window.getByTestId('entaxeis-window')).toHaveCount(0);
  expect(await readScroll(window)).toBe(marked);
  await expect(card).toBeVisible();

  await window.locator('[data-user-guide="nav-proskliseis"]').click();
  await expect(window.getByTestId('proskliseis-window')).toBeVisible();
  expect(isFlat(await scrimFilter(window, 'proskliseis-window'))).toBe(true);
  expect(isFlat(await shellFilter(window, 'proskliseis-window'))).toBe(true);
  expect(await readScroll(window)).toBe(marked);
  await window.getByTestId('psk-window-close').click();
  await expect(window.getByTestId('proskliseis-window')).toHaveCount(0);
  expect(await readScroll(window)).toBe(marked);

  await window.locator('[data-user-guide="nav-orimanthi"]').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible();
  expect(isFlat(await scrimFilter(window, 'orimanthi-window'))).toBe(true);
  expect(await readScroll(window)).toBe(marked);
  await window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard').click();
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
  expect(await readScroll(window)).toBe(marked);
  await expect(card).toBeVisible();
});

test('P1-41 απλός χρήστης: η ωρίμανση δεν θαλώνει τη λίστα και η κάρτα μένει', async ({ app }) => {
  const { window } = app;
  await app.loginAsRole('USER');
  const card = window.getByTestId('btn-orimanthi-sub-bridge');
  await expect(card).toBeVisible();
  const marked = await markScroll(window);
  await expandCategory(window, 'Διαδικασίες Έργων');
  await window.locator('[data-user-guide="nav-orimanthi"]').click();
  await expect(window.getByTestId('orimanthi-window')).toBeVisible();
  expect(isFlat(await scrimFilter(window, 'orimanthi-window'))).toBe(true);
  await expect(card).toHaveCount(1);
  expect(await readScroll(window)).toBe(marked);
  await window.getByTitle('Κλείσιμο και επιστροφή στο Dashboard').click();
  await expect(window.getByTestId('orimanthi-window')).toHaveCount(0);
  expect(await readScroll(window)).toBe(marked);
  await expect(card).toBeVisible();
});
