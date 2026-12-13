/**
 * Εκκρεμότητες — μία υπόθεση ανά τίτλο, όχι ανά πρόσωπο.
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { safeWriteJSON } = require('./safeWrite');
const { withServiceLock } = require('./fileLock');
const { loadEmailConfig, isConfigured } = require('./taskAssignmentEmailService');
const pendingCore = require('../app/core/pendingItems');
const externalEmailCatalog = require('./externalEmailCatalog');

const ROOT_NAME = 'ΕΚΚΡΕΜΟΤΗΤΕΣ';
const FILES_SUBDIR = 'ARXEIA';
const MAX_COMMENTS = 2000;
const MAX_NOTE = 4000;
const MAX_TITLE = 180;

function makeMailToken() {
  return crypto.randomBytes(5).toString('hex');
}

function findUser(users, username) {
  const u = String(username || '').trim().toLowerCase();
  if (!u) return null;
  return (users || []).find((x) => String(x.username || '').toLowerCase() === u) || null;
}

function displayName(users, username) {
  const user = findUser(users, username);
  return (user && user.fullName) || username || '';
}

function isActiveApproved(user) {
  return !!(user && user.active !== false && user.approved !== false);
}

function createPendingItemsService(deps) {
  const { dataDir, loadUsers } = deps;

  function getRoot() {
    return path.join(dataDir, ROOT_NAME);
  }

  function getWriteLockPath() {
    ensureStorage();
    return path.join(getRoot(), '.write.lock');
  }

  function getIndexPath() {
    return path.join(getRoot(), 'index.json');
  }

  function getItemDir(id) {
    return path.join(getRoot(), id);
  }

  function getItemDataPath(id) {
    return path.join(getItemDir(id), 'data.json');
  }

  function getFilesDir(id) {
    return path.join(getItemDir(id), FILES_SUBDIR);
  }

  function ensureStorage() {
    const root = getRoot();
    if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
    if (!fs.existsSync(getIndexPath())) {
      safeWriteJSON(getIndexPath(), { items: [] });
    }
  }

  function tryParseIndex(filePath) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!parsed || !Array.isArray(parsed.items)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function readItemsFromDisk() {
    let entries = [];
    try {
      entries = fs.readdirSync(getRoot(), { withFileTypes: true });
    } catch {
      return [];
    }
    const items = [];
    entries.forEach((entry) => {
      if (!entry.isDirectory()) return;
      try {
        const item = JSON.parse(fs.readFileSync(path.join(getRoot(), entry.name, 'data.json'), 'utf8'));
        if (item && item.id) items.push(item);
      } catch { /* φάκελος χωρίς έγκυρη καταχώριση */ }
    });
    return items;
  }

  function sameIndexEntry(prev, entry) {
    if (!prev) return false;
    return prev.title === entry.title
      && prev.status === entry.status
      && prev.createdBy === entry.createdBy
      && prev.updatedAt === entry.updatedAt
      && prev.dueDate === entry.dueDate
      && prev.mailToken === entry.mailToken
      && JSON.stringify(prev.participants || []) === JSON.stringify(entry.participants || []);
  }

  function readIndex() {
    ensureStorage();
    const mainPath = getIndexPath();
    let idx = tryParseIndex(mainPath);
    if (!idx) {
      for (let i = 1; i <= 3; i += 1) {
        idx = tryParseIndex(`${mainPath}.bak${i}`);
        if (idx) break;
      }
    }
    const diskItems = readItemsFromDisk();
    const byId = new Map(((idx && idx.items) || []).map((entry) => [entry.id, entry]));
    const seen = new Set();
    let changed = !idx;
    const items = diskItems.map((item) => {
      seen.add(item.id);
      const entry = indexEntry(item);
      if (!sameIndexEntry(byId.get(item.id), entry)) changed = true;
      return entry;
    });
    if (((idx && idx.items) || []).some((entry) => !seen.has(entry.id))) changed = true;
    const next = { items };
    if (changed) {
      try { safeWriteJSON(mainPath, next); } catch { /* η λίστα μένει από τα αρχεία */ }
    }
    return next;
  }

  function isInside(filePath, dirPath) {
    const resolved = path.resolve(filePath);
    const root = path.resolve(dirPath);
    return resolved === root || resolved.startsWith(root + path.sep);
  }

  function isFileInsideDir(filePath, dirPath) {
    const resolved = path.resolve(filePath);
    const dir = path.resolve(dirPath);
    const rel = path.relative(dir, resolved);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  }

  // Η διαδρομή που γράφτηκε μπορεί να είναι του υπολογιστή που ανέβασε το αρχείο.
  // Στον άλλον υπολογιστή το αντίγραφο είναι στον φάκελο ARXEIA αυτής της εκκρεμότητας.
  function findPendingFileOnDisk(filesDir, file) {
    const root = path.resolve(filesDir);
    const names = [];
    const pushName = (name) => {
      const clean = String(name || '').trim();
      if (!clean || names.includes(clean)) return;
      names.push(clean);
    };
    if (file) {
      pushName(file.name);
      if (file.path) pushName(path.basename(file.path));
    }
    const candidates = names.map((name) => path.resolve(path.join(root, name)));
    if (file && file.path) candidates.push(path.resolve(file.path));
    for (const candidate of candidates) {
      if (!isFileInsideDir(candidate, root)) continue;
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
      } catch { /* επόμενο */ }
    }
    return null;
  }

  function readItem(id) {
    const fp = getItemDataPath(id);
    if (!fs.existsSync(fp)) return null;
    try {
      const item = JSON.parse(fs.readFileSync(fp, 'utf8'));
      if (!item || !item.id) return null;
      let changed = false;
      if (!item.mailToken) {
        item.mailToken = makeMailToken();
        changed = true;
      }
      if (!Array.isArray(item.outboundMessageIds)) {
        item.outboundMessageIds = [];
        changed = true;
      }
      if (!Array.isArray(item.participants)) {
        item.participants = [];
        changed = true;
      }
      if (!Array.isArray(item.externalRecipients)) {
        item.externalRecipients = [];
        changed = true;
      }
      if (!Array.isArray(item.comments)) {
        item.comments = [];
        changed = true;
      }
      if (!Array.isArray(item.files)) {
        item.files = [];
        changed = true;
      }
      if (changed) writeItem(item);
      return item;
    } catch {
      return null;
    }
  }

  function indexEntry(item) {
    return {
      id: item.id,
      title: item.title,
      status: item.status,
      createdBy: item.createdBy,
      participants: item.participants || [],
      dueDate: item.dueDate || null,
      updatedAt: item.updatedAt,
      mailToken: item.mailToken || ''
    };
  }

  function writeItem(item) {
    if (Array.isArray(item.comments) && item.comments.length > MAX_COMMENTS) {
      item.comments = item.comments.slice(-MAX_COMMENTS);
    }
    const dir = getItemDir(item.id);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const filesDir = getFilesDir(item.id);
    if (!fs.existsSync(filesDir)) fs.mkdirSync(filesDir, { recursive: true });
    safeWriteJSON(getItemDataPath(item.id), item);
    const idx = readIndex();
    const entry = indexEntry(item);
    const at = idx.items.findIndex((x) => x.id === item.id);
    if (at >= 0) idx.items[at] = entry;
    else idx.items.push(entry);
    safeWriteJSON(getIndexPath(), idx);
  }

  function actorUser(username) {
    return findUser(loadUsers(), username);
  }

  function sanitizeFile(file) {
    if (!file) return null;
    return {
      id: file.id,
      name: file.name,
      uploadedBy: file.uploadedBy,
      uploadedAt: file.uploadedAt,
      commentId: file.commentId || null,
      size: file.size || 0,
      mailReceipt: publicMailReceipt(file.mailReceipt)
    };
  }

  function publicMailReceipt(receipt) {
    if (!receipt || !['delivered', 'partial', 'failed'].includes(receipt.status)) return null;
    return { status: receipt.status, at: receipt.at || null };
  }

  function sanitizeItem(item, users) {
    if (!item) return null;
    return {
      id: item.id,
      title: item.title,
      note: item.note || '',
      createdBy: item.createdBy,
      creatorName: displayName(users, item.createdBy),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      participants: item.participants || [],
      participantNames: (item.participants || []).map((u) => displayName(users, u)),
      externalRecipients: (item.externalRecipients || []).map((row) => ({
        name: row && (row.name || row.email) || '',
        email: row && row.email || ''
      })).filter((row) => row.email),
      dueDate: item.dueDate || null,
      status: item.status === 'done' ? 'done' : 'open',
      completedAt: item.completedAt || null,
      completedBy: item.completedBy || null,
      comments: (item.comments || []).map((c) => ({
        id: c.id,
        author: c.author,
        authorName: (findUser(users, c.author) && displayName(users, c.author)) || c.authorName || displayName(users, c.author),
        text: c.text || '',
        createdAt: c.createdAt,
        via: c.via === 'email' ? 'email' : 'app',
        mailReceipt: publicMailReceipt(c.mailReceipt),
        files: (c.files || []).map(sanitizeFile).filter(Boolean)
      })),
      files: (item.files || []).map(sanitizeFile).filter(Boolean),
      emailNotifications: !!item.emailNotifications,
      openingMail: publicMailReceipt(item.openingMail)
    };
  }

  function normalizeDueDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { error: 'Η προθεσμία δεν είναι έγκυρη ημερομηνία' };
    const d = new Date(`${raw}T12:00:00`);
    if (Number.isNaN(d.getTime())) return { error: 'Η προθεσμία δεν είναι έγκυρη ημερομηνία' };
    return raw;
  }

  function normalizeParticipants(usernames, actor, retainUsernames) {
    const users = loadUsers();
    const retain = new Set((retainUsernames || []).map((name) => String(name || '').toLowerCase()));
    const seen = {};
    const out = [];
    (usernames || []).forEach((raw) => {
      const name = String(raw || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (seen[key]) return;
      if (actor && key === String(actor).toLowerCase()) return;
      const user = findUser(users, name);
      if (!user) return;
      if (!isActiveApproved(user) && !retain.has(key)) return;
      seen[key] = true;
      out.push(user.username);
    });
    return out;
  }

  function normalizeExternalRecipients(rawList, retain) {
    const listed = externalEmailCatalog.listContacts(dataDir);
    const requested = Array.isArray(rawList) ? rawList : [];
    const kept = new Map();
    (retain || []).forEach((row) => {
      const email = String(row && row.email || '').trim().toLowerCase();
      if (!email) return;
      kept.set(email, { name: String(row.name || '').trim() || email, email });
    });
    if (!listed.success) {
      const asksForNew = requested.some((raw) => {
        const email = String(raw && raw.email || '').trim().toLowerCase();
        return email && !kept.has(email);
      });
      if (asksForNew) return { error: listed.error || 'Ο κατάλογος δεν διαβάζεται' };
    }
    const byEmail = new Map();
    (listed.contacts || []).forEach((row) => {
      const email = String(row && row.email || '').trim().toLowerCase();
      if (!email) return;
      byEmail.set(email, { name: String(row.name || '').trim() || email, email });
    });
    const seen = new Set();
    const recipients = [];
    for (const raw of requested) {
      const email = String(raw && raw.email || '').trim().toLowerCase();
      if (!email || seen.has(email)) continue;
      const known = byEmail.get(email) || kept.get(email);
      if (!known) return { error: 'Κάποιος από τον εξωτερικό κατάλογο δεν μπορεί να λάβει email.' };
      seen.add(email);
      recipients.push({ name: known.name, email: known.email });
    }
    return { recipients };
  }

  function listItems(actingUsername) {
    const user = actorUser(actingUsername);
    if (!user || !isActiveApproved(user)) return { success: false, error: 'Δεν έχετε πρόσβαση', items: [] };
    const users = loadUsers();
    const idx = readIndex();
    const items = [];
    idx.items.forEach((meta) => {
      const item = readItem(meta.id);
      if (!item) return;
      if (!pendingCore.canSeePending(item, user)) return;
      items.push(sanitizeItem(item, users));
    });
    return {
      success: true,
      items: pendingCore.sortPendingItems(items),
      canCreate: pendingCore.canCreatePending(user),
      isManager: pendingCore.isManagerRole(user.role)
    };
  }

  function summary(actingUsername) {
    const listed = listItems(actingUsername);
    if (!listed.success) return listed;
    const openCount = (listed.items || []).filter((item) => item.status !== 'done').length;
    return {
      success: true,
      openCount,
      canCreate: listed.canCreate,
      isManager: listed.isManager
    };
  }

  function colleagueChoices(actingUsername) {
    const user = actorUser(actingUsername);
    if (!user || !isActiveApproved(user)) return { success: false, error: 'Δεν έχετε πρόσβαση', users: [] };
    const users = loadUsers()
      .filter((u) => isActiveApproved(u) && !pendingCore.sameUser(u.username, actingUsername))
      .map((u) => ({
        username: u.username,
        fullName: u.fullName || u.username,
        role: u.role,
        email: u.email ? String(u.email).trim() : '',
        hasEmail: !!(u.email && String(u.email).includes('@'))
      }))
      .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), 'el'));
    return { success: true, users };
  }

  function systemEmailOn() {
    try {
      return isConfigured(loadEmailConfig(dataDir));
    } catch {
      return false;
    }
  }

  const SAVE_BUSY = 'Δεν αποθηκεύτηκε. Κάποιος άλλος γράφει την ίδια στιγμή. Δοκίμασε ξανά.';

  // Ξαναδιαβάζει μέσα στο κλείδωμα, ώστε μήνυμα που πρόλαβε άλλος να μην σβηστεί.
  function commitExisting(itemId, mutate) {
    let outcome;
    try {
      outcome = withServiceLock(getWriteLockPath(), () => {
        if (typeof deps.beforeCommit === 'function') deps.beforeCommit(itemId);
        const fresh = readItem(itemId);
        if (!fresh) return { error: 'Η εκκρεμότητα δεν βρέθηκε' };
        const next = mutate(fresh);
        if (!next || next.error || next.duplicate) return next || { error: SAVE_BUSY };
        writeItem(next.item);
        return { item: next.item };
      });
    } catch (err) {
      return { error: err?.message || 'Αποτυχία αποθήκευσης' };
    }
    if (!outcome) return { error: SAVE_BUSY };
    return outcome;
  }

  function createItem({ actingUsername, payload }) {
    const user = actorUser(actingUsername);
    if (!pendingCore.canCreatePending(user)) {
      return { success: false, error: 'Δεν έχετε δικαίωμα καταγραφής εκκρεμότητας' };
    }
    const title = String(payload && payload.title || '').trim();
    if (!title) return { success: false, error: 'Γράψτε τι πρέπει να θυμάστε' };
    if (title.length > MAX_TITLE) return { success: false, error: 'Ο τίτλος είναι πολύ μεγάλος' };
    const note = String(payload && payload.note || '').trim();
    if (note.length > MAX_NOTE) return { success: false, error: 'Η σημείωση είναι πολύ μεγάλη' };
    const due = normalizeDueDate(payload && payload.dueDate);
    if (due && due.error) return { success: false, error: due.error };
    const participants = normalizeParticipants(payload && payload.participants, actingUsername);
    const external = normalizeExternalRecipients(payload && payload.externalRecipients, []);
    if (external.error) return { success: false, error: external.error };
    const now = new Date().toISOString();
    const wantEmail = !!(payload && payload.emailNotifications)
      && (participants.length > 0 || external.recipients.length > 0)
      && systemEmailOn();
    const item = {
      id: uuidv4(),
      title,
      note,
      createdBy: user.username,
      createdAt: now,
      updatedAt: now,
      participants,
      externalRecipients: external.recipients,
      dueDate: due || null,
      status: 'open',
      completedAt: null,
      completedBy: null,
      comments: [],
      files: [],
      emailNotifications: wantEmail,
      mailToken: makeMailToken(),
      outboundMessageIds: [],
      lastEmailSentAt: null
    };
    let created = false;
    try {
      created = withServiceLock(getWriteLockPath(), () => {
        writeItem(item);
        return true;
      });
    } catch (err) {
      return { success: false, error: err?.message || 'Αποτυχία αποθήκευσης' };
    }
    if (!created) return { success: false, error: SAVE_BUSY };
    return { success: true, item: sanitizeItem(item, loadUsers()), addedParticipants: participants };
  }

  function requireVisible(actingUsername, id) {
    const user = actorUser(actingUsername);
    const item = readItem(id);
    if (!item) return { error: 'Η εκκρεμότητα δεν βρέθηκε' };
    if (!pendingCore.canSeePending(item, user)) return { error: 'Δεν έχετε πρόσβαση' };
    return { user, item };
  }

  function updateItem({ actingUsername, itemId, payload }) {
    const gate = requireVisible(actingUsername, itemId);
    if (gate.error) return { success: false, error: gate.error };
    if (!pendingCore.canManagePending(gate.item, gate.user)) {
      return { success: false, error: 'Μόνο όποιος την κατέγραψε ή ένας διαχειριστής μπορεί να την αλλάξει' };
    }
    const title = String(payload && payload.title != null ? payload.title : gate.item.title).trim();
    if (!title) return { success: false, error: 'Γράψτε τι πρέπει να θυμάστε' };
    if (title.length > MAX_TITLE) return { success: false, error: 'Ο τίτλος είναι πολύ μεγάλος' };
    const note = String(payload && payload.note != null ? payload.note : gate.item.note || '').trim();
    if (note.length > MAX_NOTE) return { success: false, error: 'Η σημείωση είναι πολύ μεγάλη' };
    const dueInput = payload && Object.prototype.hasOwnProperty.call(payload, 'dueDate')
      ? payload.dueDate
      : gate.item.dueDate;
    const due = normalizeDueDate(dueInput);
    if (due && due.error) return { success: false, error: due.error };
    const previous = new Set((gate.item.participants || []).map((p) => String(p).toLowerCase()));
    const participants = payload && payload.participants != null
      ? normalizeParticipants(payload.participants, gate.item.createdBy, gate.item.participants)
      : (gate.item.participants || []);
    const added = participants.filter((p) => !previous.has(String(p).toLowerCase()));
    const previousExternal = new Set((gate.item.externalRecipients || []).map((row) => String(row && row.email || '').toLowerCase()));
    const externalInput = payload && payload.externalRecipients != null
      ? payload.externalRecipients
      : (gate.item.externalRecipients || []);
    const external = normalizeExternalRecipients(externalInput, gate.item.externalRecipients || []);
    if (external.error) return { success: false, error: external.error };
    const addedExternal = external.recipients.filter((row) => !previousExternal.has(row.email));
    const emailFlag = payload && payload.emailNotifications != null
      ? !!payload.emailNotifications && (participants.length > 0 || external.recipients.length > 0) && systemEmailOn()
      : !!gate.item.emailNotifications;
    const outcome = commitExisting(itemId, (fresh) => ({
      item: {
        ...fresh,
        title,
        note,
        dueDate: due || null,
        participants,
        externalRecipients: external.recipients,
        emailNotifications: emailFlag,
        updatedAt: new Date().toISOString()
      }
    }));
    if (outcome.error) return { success: false, error: outcome.error };
    return {
      success: true,
      item: sanitizeItem(outcome.item, loadUsers()),
      addedParticipants: added,
      addedExternal
    };
  }

  function setStatus({ actingUsername, itemId, status }) {
    const gate = requireVisible(actingUsername, itemId);
    if (gate.error) return { success: false, error: gate.error };
    if (!pendingCore.canManagePending(gate.item, gate.user)) {
      return { success: false, error: 'Μόνο όποιος την κατέγραψε ή ένας διαχειριστής μπορεί να την κλείσει' };
    }
    const next = status === 'done' ? 'done' : 'open';
    const now = new Date().toISOString();
    const outcome = commitExisting(itemId, (fresh) => ({
      item: {
        ...fresh,
        status: next,
        completedAt: next === 'done' ? now : null,
        completedBy: next === 'done' ? gate.user.username : null,
        updatedAt: now
      }
    }));
    if (outcome.error) return { success: false, error: outcome.error };
    return { success: true, item: sanitizeItem(outcome.item, loadUsers()) };
  }

  function deleteItem({ actingUsername, itemId }) {
    const gate = requireVisible(actingUsername, itemId);
    if (gate.error) return { success: false, error: gate.error };
    if (!pendingCore.canManagePending(gate.item, gate.user)) {
      return { success: false, error: 'Μόνο όποιος την κατέγραψε ή ένας διαχειριστής μπορεί να τη διαγράψει' };
    }
    const dir = getItemDir(gate.item.id);
    if (!isInside(dir, getRoot())) return { success: false, error: 'Μη επιτρεπτό path' };
    let removed = false;
    try {
      removed = withServiceLock(getWriteLockPath(), () => {
        if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
        const idx = readIndex();
        idx.items = idx.items.filter((x) => x.id !== gate.item.id);
        safeWriteJSON(getIndexPath(), idx);
        return true;
      });
    } catch (err) {
      return { success: false, error: err?.message || 'Αποτυχία διαγραφής' };
    }
    if (!removed) return { success: false, error: SAVE_BUSY };
    return { success: true, title: gate.item.title, id: gate.item.id };
  }

  function addComment({ actingUsername, itemId, text }) {
    const gate = requireVisible(actingUsername, itemId);
    if (gate.error) return { success: false, error: gate.error };
    if (!pendingCore.canCommentPending(gate.item, gate.user)) {
      return { success: false, error: 'Η εκκρεμότητα έχει κλείσει' };
    }
    const body = String(text || '').trim();
    if (!body) return { success: false, error: 'Κενό μήνυμα' };
    const comment = {
      id: uuidv4(),
      author: gate.user.username,
      text: body,
      createdAt: new Date().toISOString(),
      via: 'app',
      files: []
    };
    const outcome = commitExisting(itemId, (fresh) => {
      if (!pendingCore.canCommentPending(fresh, gate.user)) {
        return { error: 'Η εκκρεμότητα έχει κλείσει' };
      }
      return {
        item: {
          ...fresh,
          comments: [...(fresh.comments || []), comment],
          updatedAt: comment.createdAt
        }
      };
    });
    if (outcome.error) return { success: false, error: outcome.error };
    return { success: true, item: sanitizeItem(outcome.item, loadUsers()), commentId: comment.id };
  }

  function copyIncomingFiles(itemId, fileObjects, uploadedBy, commentId) {
    const filesDir = getFilesDir(itemId);
    if (!fs.existsSync(filesDir)) fs.mkdirSync(filesDir, { recursive: true });
    const saved = [];
    const failed = [];
    (fileObjects || []).forEach((file) => {
      const sourcePath = typeof file === 'string' ? file : file.filePath || file.path;
      const baseName = typeof file === 'string'
        ? path.basename(sourcePath || '')
        : file.fileName || file.name || path.basename(sourcePath || '');
      const safeName = String(baseName || 'file').replace(/[<>:"/\\|?*]/g, '_');
      if (!sourcePath || !fs.existsSync(sourcePath)) {
        failed.push(safeName);
        return;
      }
      let destName = safeName;
      let destPath = path.join(filesDir, destName);
      let n = 1;
      while (fs.existsSync(destPath)) {
        const ext = path.extname(safeName);
        const stem = path.basename(safeName, ext);
        destName = `${stem} (${n})${ext}`;
        destPath = path.join(filesDir, destName);
        n += 1;
      }
      if (!isInside(destPath, filesDir)) {
        failed.push(safeName);
        return;
      }
      try {
        fs.copyFileSync(sourcePath, destPath);
        const stat = fs.statSync(destPath);
        if (!stat.isFile()) throw new Error('όχι αρχείο');
        saved.push({
          id: uuidv4(),
          name: destName,
          path: destPath,
          uploadedBy,
          uploadedAt: new Date().toISOString(),
          commentId: commentId || null,
          size: stat.size
        });
      } catch {
        failed.push(safeName);
        try {
          if (fs.existsSync(destPath) && fs.statSync(destPath).isFile()) fs.unlinkSync(destPath);
        } catch { /* το χαλασμένο αντίγραφο δεν εμποδίζει τα υπόλοιπα */ }
      }
    });
    return { saved, failed };
  }

  function addFiles({ actingUsername, itemId, newFiles }) {
    const gate = requireVisible(actingUsername, itemId);
    if (gate.error) return { success: false, error: gate.error };
    if (!pendingCore.canCommentPending(gate.item, gate.user)) {
      return { success: false, error: 'Η εκκρεμότητα έχει κλείσει' };
    }
    const copied = copyIncomingFiles(itemId, newFiles, gate.user.username, null);
    if (!copied.saved.length) {
      return { success: false, error: 'Δεν αποθηκεύτηκε αρχείο' };
    }
    const outcome = commitExisting(itemId, (fresh) => {
      if (!pendingCore.canCommentPending(fresh, gate.user)) {
        return { error: 'Η εκκρεμότητα έχει κλείσει' };
      }
      return {
        item: {
          ...fresh,
          files: [...(fresh.files || []), ...copied.saved],
          updatedAt: new Date().toISOString()
        }
      };
    });
    if (outcome.error) {
      copied.saved.forEach((file) => {
        try { if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); } catch { /* το αρχείο μένει στον φάκελο */ }
      });
      return { success: false, error: outcome.error };
    }
    return {
      success: true,
      item: sanitizeItem(outcome.item, loadUsers()),
      failed: copied.failed,
      addedFileIds: copied.saved.map((file) => file.id)
    };
  }

  function rememberEmailOn(itemId) {
    const outcome = commitExisting(itemId, (fresh) => {
      const hasAudience = (fresh.participants || []).length > 0 || (fresh.externalRecipients || []).length > 0;
      if (fresh.emailNotifications || !hasAudience) return { duplicate: true, item: fresh };
      return { item: { ...fresh, emailNotifications: true } };
    });
    if (outcome.duplicate) return { success: true, item: outcome.item, unchanged: true };
    if (outcome.error) return { success: false, error: outcome.error };
    return { success: true, item: outcome.item };
  }

  function localizeItemFiles(item) {
    if (!item || !item.id) return item;
    const filesDir = getFilesDir(item.id);
    const mapFile = (file) => {
      if (!file) return file;
      const onDisk = findPendingFileOnDisk(filesDir, file);
      if (!onDisk || onDisk === file.path) return file;
      return { ...file, path: onDisk };
    };
    return {
      ...item,
      files: (item.files || []).map(mapFile),
      comments: (item.comments || []).map((comment) => (comment ? {
        ...comment,
        files: (comment.files || []).map(mapFile)
      } : comment))
    };
  }

  function resolveFile(actingUsername, itemId, fileId) {
    const gate = requireVisible(actingUsername, itemId);
    if (gate.error) return { success: false, error: gate.error };
    const file = (gate.item.files || []).find((f) => f.id === fileId)
      || (gate.item.comments || []).flatMap((c) => c.files || []).find((f) => f.id === fileId);
    if (!file) return { success: false, error: 'Το αρχείο δεν βρέθηκε' };
    const onDisk = findPendingFileOnDisk(getFilesDir(itemId), file);
    if (!onDisk) return { success: false, error: 'Το αρχείο δεν βρέθηκε' };
    return { success: true, filePath: onDisk, name: file.name };
  }

  function findForInbound({ token, referencedIds }) {
    const want = String(token || '').trim().toLowerCase();
    const refs = new Set((referencedIds || []).map((id) => String(id || '').trim()).filter(Boolean));
    const idx = readIndex();
    let byRef = null;
    for (const meta of idx.items || []) {
      const item = readItem(meta.id);
      if (!item) continue;
      if (want && String(item.mailToken || '').toLowerCase() === want) return item;
      if (!byRef && refs.size) {
        const ids = item.outboundMessageIds || [];
        if (ids.some((id) => refs.has(String(id).trim()))) byRef = item;
      }
    }
    return byRef;
  }

  function recordOutboundMessageIds({ itemId, messageIds, timestamp }) {
    const ids = (messageIds || []).map((id) => String(id || '').trim()).filter(Boolean);
    try {
      commitExisting(itemId, (fresh) => {
        const prev = Array.isArray(fresh.outboundMessageIds) ? fresh.outboundMessageIds : [];
        return {
          item: {
            ...fresh,
            outboundMessageIds: prev.concat(ids).slice(-40),
            lastEmailSentAt: timestamp || fresh.lastEmailSentAt || null
          }
        };
      });
    } catch { /* το μήνυμα έχει ήδη σωθεί */ }
  }

  function appendEmailReply({ token, referencedIds, authorUsername, replyEmail, text, newFiles, emailMessageId }) {
    const item = findForInbound({ token, referencedIds });
    if (!item) return { success: false, error: 'Δεν βρέθηκε εκκρεμότητα' };
    if (emailMessageId && (item.comments || []).some((c) => c.emailMessageId && c.emailMessageId === emailMessageId)) {
      return { success: true, duplicate: true, item };
    }
    const users = loadUsers();
    const author = findUser(users, authorUsername);
    const involved = !!(author && (
      pendingCore.sameUser(item.createdBy, author.username)
      || (item.participants || []).some((p) => pendingCore.sameUser(p, author.username))
    ));
    const from = String(replyEmail || '').trim().toLowerCase();
    const externalRow = from
      ? (item.externalRecipients || []).find((row) => String(row && row.email || '').trim().toLowerCase() === from)
      : null;
    if (!involved && !externalRow) {
      return { success: false, error: author ? 'Ο αποστολέας δεν συμμετέχει' : 'Άγνωστος αποστολέας' };
    }
    const authorKey = involved ? author.username : externalRow.email;
    const authorName = involved
      ? (author.fullName || author.username)
      : (externalRow.name || externalRow.email);
    const commentId = uuidv4();
    const copied = copyIncomingFiles(item.id, newFiles, authorKey, commentId);
    const body = String(text || '').trim() || (copied.saved.length ? 'Έστειλε αρχείο με email.' : '');
    if (!body && !copied.saved.length) return { success: false, error: 'Κενή απάντηση' };
    const now = new Date().toISOString();
    const comment = {
      id: commentId,
      author: authorKey,
      authorName,
      text: body,
      createdAt: now,
      via: 'email',
      emailMessageId: emailMessageId || null,
      files: copied.saved
    };
    const outcome = commitExisting(item.id, (fresh) => {
      if (emailMessageId && (fresh.comments || []).some((c) => c.emailMessageId && c.emailMessageId === emailMessageId)) {
        return { duplicate: true, item: fresh };
      }
      return {
        item: {
          ...fresh,
          comments: [...(fresh.comments || []), comment],
          files: [...(fresh.files || []), ...copied.saved],
          updatedAt: now
        }
      };
    });
    if (outcome.duplicate) {
      copied.saved.forEach((file) => {
        try { if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); } catch { /* ήδη υπάρχει η απάντηση */ }
      });
      return { success: true, duplicate: true, item: outcome.item };
    }
    if (outcome.error) return { success: false, error: outcome.error };
    return { success: true, item: outcome.item, authorName, commentId };
  }

  function recordMailReceipt({ itemId, kind, commentId, fileIds, receipt }) {
    if (!receipt || !receipt.status) return;
    try {
      withServiceLock(getWriteLockPath(), () => {
        const item = readItem(itemId);
        if (!item) return;
        const stamp = { status: receipt.status, at: receipt.at || new Date().toISOString() };
        let changed = false;
        if (kind === 'created' && !item.openingMail) {
          item.openingMail = stamp;
          changed = true;
        }
        if (commentId) {
          const comment = (item.comments || []).find((row) => row && row.id === commentId);
          if (comment && !comment.mailReceipt) {
            comment.mailReceipt = stamp;
            changed = true;
          }
        }
        const ids = new Set((fileIds || []).filter(Boolean));
        if (kind !== 'created' && ids.size) {
          (item.files || []).forEach((file) => {
            if (file && ids.has(file.id) && !file.mailReceipt) {
              file.mailReceipt = stamp;
              changed = true;
            }
          });
        }
        if (changed) writeItem(item);
      });
    } catch { /* το μήνυμα έχει ήδη σωθεί */ }
  }

  function allowedReplyEmails(item) {
    const users = loadUsers();
    const names = [item && item.createdBy].concat((item && item.participants) || []);
    const emails = [];
    names.forEach((username) => {
      const user = findUser(users, username);
      const email = user && user.email ? String(user.email).trim() : '';
      if (email.includes('@')) emails.push(email);
    });
    (item && item.externalRecipients || []).forEach((row) => {
      const email = String(row && row.email || '').trim();
      if (email.includes('@')) emails.push(email);
    });
    return emails;
  }

  return {
    ensureStorage,
    listItems,
    summary,
    colleagueChoices,
    createItem,
    updateItem,
    setStatus,
    deleteItem,
    addComment,
    addFiles,
    rememberEmailOn,
    resolveFile,
    localizeItemFiles,
    findForInbound,
    recordOutboundMessageIds,
    recordMailReceipt,
    appendEmailReply,
    allowedReplyEmails,
    readItem,
    ROOT_NAME
  };
}

module.exports = {
  createPendingItemsService,
  makeMailToken,
  ROOT_NAME
};
