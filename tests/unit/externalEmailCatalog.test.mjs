import { createRequire } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const catalog = require('../../app/core/externalEmailCatalog.js');
const store = require('../../public/externalEmailCatalog.js');

test('χωρίς επωνυμία ή με λάθος email δεν μπαίνει στον κατάλογο', () => {
  assert.equal(catalog.validate({ name: '', email: 'a@b.gr' }).error, 'Γράψτε την επωνυμία');
  assert.equal(catalog.validate({ name: 'Δήμος', email: 'οχι-email' }).error, 'Το email δεν είναι έγκυρο');
  const dup = catalog.upsertContact(
    [{ id: '1', name: 'Μαρία', email: 'maria@dimos.gr' }],
    { name: 'Άλλη', email: 'Maria@dimos.gr' },
    { id: '2', now: '2026-12-04T10:00:00.000Z' }
  );
  assert.equal(dup.ok, false);
  assert.equal(dup.error, 'Αυτό το email υπάρχει ήδη');
});

test('προσθήκη, διόρθωση και διαγραφή μένουν στον φάκελο δεδομένων', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-mail-'));
  const added = store.saveContact(dataDir, { name: '  Τμήμα  Τεχνικό ', email: 'Tech@Dimos.gr' });
  assert.equal(added.success, true);
  assert.equal(added.contact.name, 'Τμήμα Τεχνικό');
  assert.equal(added.contact.email, 'tech@dimos.gr');
  const renamed = store.saveContact(dataDir, {
    id: added.contact.id,
    name: 'Τεχνική Υπηρεσία',
    email: 'tech@dimos.gr'
  });
  assert.equal(renamed.success, true);
  assert.equal(renamed.contacts.length, 1);
  assert.equal(renamed.contacts[0].name, 'Τεχνική Υπηρεσία');
  const removed = store.deleteContact(dataDir, added.contact.id);
  assert.equal(removed.success, true);
  assert.equal(removed.contacts.length, 0);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'config', 'external-emails.json'), 'utf8'));
  assert.deepEqual(saved.contacts, []);
});
