const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { safeWriteJSON } = require('./safeWrite');
const catalog = require('../app/core/externalEmailCatalog');

function catalogPath(dataDir) {
  return path.join(dataDir, 'config', 'external-emails.json');
}

function readStore(dataDir) {
  const fp = catalogPath(dataDir);
  if (!fs.existsSync(fp)) return { contacts: [] };
  try {
    const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return { contacts: catalog.normalizeContacts(raw && raw.contacts) };
  } catch {
    return { contacts: [], broken: true };
  }
}

function writeStore(dataDir, contacts) {
  const dir = path.join(dataDir, 'config');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  safeWriteJSON(catalogPath(dataDir), { contacts });
}

function listContacts(dataDir) {
  const store = readStore(dataDir);
  if (store.broken) return { success: false, error: 'Ο κατάλογος δεν διαβάζεται', contacts: [] };
  return { success: true, contacts: store.contacts };
}

function saveContact(dataDir, input) {
  const store = readStore(dataDir);
  if (store.broken) return { success: false, error: 'Ο κατάλογος δεν διαβάζεται' };
  const result = catalog.upsertContact(store.contacts, input, {
    id: uuidv4(),
    now: new Date().toISOString()
  });
  if (!result.ok) return { success: false, error: result.error };
  writeStore(dataDir, result.contacts);
  return { success: true, contact: result.contact, contacts: result.contacts };
}

function deleteContact(dataDir, id) {
  const store = readStore(dataDir);
  if (store.broken) return { success: false, error: 'Ο κατάλογος δεν διαβάζεται' };
  const result = catalog.removeContact(store.contacts, id);
  if (!result.ok) return { success: false, error: result.error };
  writeStore(dataDir, result.contacts);
  return { success: true, contacts: result.contacts };
}

module.exports = {
  listContacts,
  saveContact,
  deleteContact
};
