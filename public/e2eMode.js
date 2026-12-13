/**
 * Απομονωμένη λειτουργία ελέγχων: προσωρινός φάκελος δεδομένων,
 * χωρίς δείκτη στον πραγματικό φάκελο του Δήμου.
 * Native διάλογοι και ΚΗΜΔΗΣ δεν ανοίγουν το πραγματικό σύστημα αρχείων / πύλη.
 */
function isE2EProcess() {
  const v = String(process.env.ERGOHUB_E2E || '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

let queuedOpenFiles = null;
let queuedFolderPick = null;
let queuedSavePath = undefined; // undefined = δεν έχει οριστεί, null = ακύρωση, string = διαδρομή
let khmdhsByAdam = Object.create(null);
let khmdhsLive = false;
let queuedDiavgeiaAcceptance = null;
const dialogLog = [];
const mailOutbox = [];

function queueE2EOpenFiles(filePaths) {
  queuedOpenFiles = Array.isArray(filePaths) ? filePaths.slice() : [];
}

function takeE2EOpenFiles() {
  if (!isE2EProcess() || queuedOpenFiles == null) return null;
  const next = queuedOpenFiles;
  queuedOpenFiles = null;
  return next;
}

function queueE2EFolderPick(payload) {
  queuedFolderPick = payload && typeof payload === 'object' ? payload : null;
}

function takeE2EFolderPick() {
  if (!isE2EProcess() || queuedFolderPick == null) return null;
  const next = queuedFolderPick;
  queuedFolderPick = null;
  return next;
}

function queueE2ESavePath(filePath) {
  queuedSavePath = filePath == null || filePath === '' ? null : String(filePath);
}

function takeE2ESavePath() {
  if (!isE2EProcess() || queuedSavePath === undefined) return undefined;
  const next = queuedSavePath;
  queuedSavePath = undefined;
  return next;
}

function queueE2EKhmdhsFixtures(byAdam) {
  khmdhsByAdam = byAdam && typeof byAdam === 'object' ? { ...byAdam } : Object.create(null);
}

function setE2EKhmdhsLive(enabled) {
  khmdhsLive = !!enabled;
}

function queueE2EDiavgeiaAcceptance(payload) {
  queuedDiavgeiaAcceptance = payload && typeof payload === 'object' ? payload : null;
}

function peekE2EDiavgeiaAcceptance() {
  if (!isE2EProcess()) return null;
  return queuedDiavgeiaAcceptance;
}

function takeE2EDiavgeiaAcceptance() {
  if (!isE2EProcess() || queuedDiavgeiaAcceptance == null) return null;
  const next = queuedDiavgeiaAcceptance;
  queuedDiavgeiaAcceptance = null;
  return next;
}

function extractAdamFromRequest(url, options) {
  try {
    const body = options && options.body;
    const parsed = typeof body === 'string' ? JSON.parse(body) : body;
    const fromBody = parsed && (parsed.referenceNumber || parsed.adam || parsed.ada);
    if (fromBody) return String(fromBody).trim().toUpperCase();
  } catch {
    /* σώμα χωρίς JSON */
  }
  const m = String(url || '').match(/(\d{2}[A-Z]{3,4}\d{9})/i);
  return m ? m[1].toUpperCase() : '';
}

function resolveE2EKhmdhsHttp(url, options) {
  if (!isE2EProcess()) return null;
  const adam = extractAdamFromRequest(url, options);
  if (adam && khmdhsByAdam[adam]) return khmdhsByAdam[adam];
  if (khmdhsLive) return { live: true };
  return {
    ok: false,
    status: 404,
    body: { message: 'E2E: δεν υπάρχει απάντηση ΚΗΜΔΗΣ' },
  };
}

function dialogOptionsFromArgs(args) {
  const list = Array.isArray(args) ? args : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const candidate = list[i];
    if (!candidate || typeof candidate !== 'object') continue;
    if (candidate.title || candidate.properties || candidate.filters || candidate.defaultPath) {
      return candidate;
    }
  }
  return {};
}

function noteE2EDialog(kind, args) {
  if (!isE2EProcess()) return;
  const opts = dialogOptionsFromArgs(args);
  dialogLog.push({
    kind,
    title: String(opts.title || ''),
    properties: Array.isArray(opts.properties) ? opts.properties.slice() : [],
  });
}

function takeE2EDialogLog() {
  const copy = dialogLog.slice();
  dialogLog.length = 0;
  return copy;
}

function captureE2EMail(entry) {
  if (!isE2EProcess()) return false;
  const row = {
    to: String(entry && entry.to || ''),
    subject: String(entry && entry.subject || ''),
  };
  if (entry && entry.replyTo) row.replyTo = String(entry.replyTo);
  if (entry && entry.html) row.html = String(entry.html);
  if (Array.isArray(entry && entry.attachments)) {
    row.attachments = entry.attachments.map((name) => String(name || '')).filter(Boolean);
  }
  mailOutbox.push(row);
  return true;
}

function takeE2EMailOutbox() {
  const copy = mailOutbox.slice();
  mailOutbox.length = 0;
  return copy;
}

function installE2EDialogHooks(dialog) {
  if (!isE2EProcess() || !dialog) return;
  const origOpen = dialog.showOpenDialog.bind(dialog);
  const origSave = dialog.showSaveDialog.bind(dialog);

  dialog.showOpenDialog = async function e2eShowOpenDialog(...args) {
    noteE2EDialog('open', args);
    const queued = takeE2EOpenFiles();
    if (queued) {
      return { canceled: queued.length === 0, filePaths: queued };
    }
    return origOpen(...args);
  };

  dialog.showSaveDialog = async function e2eShowSaveDialog(...args) {
    noteE2EDialog('save', args);
    const queued = takeE2ESavePath();
    if (queued !== undefined) {
      if (!queued) return { canceled: true };
      return { canceled: false, filePath: queued };
    }
    return origSave(...args);
  };
}

module.exports = {
  isE2EProcess,
  queueE2EOpenFiles,
  takeE2EOpenFiles,
  queueE2EFolderPick,
  takeE2EFolderPick,
  queueE2ESavePath,
  takeE2ESavePath,
  queueE2EKhmdhsFixtures,
  setE2EKhmdhsLive,
  queueE2EDiavgeiaAcceptance,
  peekE2EDiavgeiaAcceptance,
  takeE2EDiavgeiaAcceptance,
  resolveE2EKhmdhsHttp,
  installE2EDialogHooks,
  noteE2EDialog,
  takeE2EDialogLog,
  captureE2EMail,
  takeE2EMailOutbox,
};
