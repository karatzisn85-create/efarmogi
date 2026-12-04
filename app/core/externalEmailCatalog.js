/**
 * Κατάλογος email εκτός εφαρμογής: επωνυμία και διεύθυνση, χωρίς λογαριασμό χρήστη.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (typeof root === 'object' && root) {
    root.ErgoHubExternalEmailCatalog = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_NAME = 120;
  var MAX_EMAIL = 160;

  function cleanName(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function cleanEmail(value) {
    return String(value || '').trim().toLowerCase();
  }

  function emailLooksValid(value) {
    var email = cleanEmail(value);
    if (!email || email.length > MAX_EMAIL) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function validate(input) {
    var name = cleanName(input && input.name);
    var email = cleanEmail(input && input.email);
    if (!name) return { ok: false, error: 'Γράψτε την επωνυμία' };
    if (name.length > MAX_NAME) return { ok: false, error: 'Η επωνυμία είναι πολύ μεγάλη' };
    if (!emailLooksValid(email)) return { ok: false, error: 'Το email δεν είναι έγκυρο' };
    return { ok: true, name: name, email: email };
  }

  function sameEmail(a, b) {
    return cleanEmail(a) === cleanEmail(b);
  }

  function sortContacts(list) {
    return (list || []).slice().sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''), 'el');
    });
  }

  function normalizeContacts(list) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (row) {
      if (!row || !row.id) return;
      var checked = validate(row);
      if (!checked.ok) return;
      if (seen[checked.email]) return;
      seen[checked.email] = true;
      out.push({
        id: String(row.id),
        name: checked.name,
        email: checked.email,
        createdAt: row.createdAt || null,
        updatedAt: row.updatedAt || null
      });
    });
    return sortContacts(out);
  }

  function upsertContact(contacts, input, meta) {
    var checked = validate(input);
    if (!checked.ok) return checked;
    var id = String((input && input.id) || '').trim();
    var list = normalizeContacts(contacts);
    var now = (meta && meta.now) || new Date().toISOString();
    var duplicate = list.some(function (row) {
      return sameEmail(row.email, checked.email) && row.id !== id;
    });
    if (duplicate) return { ok: false, error: 'Αυτό το email υπάρχει ήδη' };
    if (id) {
      var at = list.findIndex(function (row) { return row.id === id; });
      if (at < 0) return { ok: false, error: 'Η εγγραφή δεν βρέθηκε' };
      var next = {
        id: id,
        name: checked.name,
        email: checked.email,
        createdAt: list[at].createdAt || now,
        updatedAt: now
      };
      list[at] = next;
      return { ok: true, contact: next, contacts: sortContacts(list) };
    }
    var created = {
      id: meta && meta.id,
      name: checked.name,
      email: checked.email,
      createdAt: now,
      updatedAt: now
    };
    if (!created.id) return { ok: false, error: 'Δεν δημιουργήθηκε εγγραφή' };
    list.push(created);
    return { ok: true, contact: created, contacts: sortContacts(list) };
  }

  function removeContact(contacts, id) {
    var key = String(id || '').trim();
    var list = normalizeContacts(contacts);
    if (!key || !list.some(function (row) { return row.id === key; })) {
      return { ok: false, error: 'Η εγγραφή δεν βρέθηκε' };
    }
    return {
      ok: true,
      contacts: list.filter(function (row) { return row.id !== key; })
    };
  }

  return {
    validate: validate,
    normalizeContacts: normalizeContacts,
    upsertContact: upsertContact,
    removeContact: removeContact
  };
});
