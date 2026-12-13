/**
 * Email notification service για Χώρο Εργασίας.
 * Χρησιμοποιεί Gmail SMTP μέσω nodemailer.
 * Config αποθηκεύεται στο {dataDir}/config/email-config.json
 */

const path = require('path');
const fs = require('fs');
const { safeWriteJSON } = require('./safeWrite');
const emailCatalog = require('../app/core/emailCatalog');
const mailReply = require('../app/core/mailReply');
const pendingCore = require('../app/core/pendingItems');
const { isE2EProcess, captureE2EMail } = require('./e2eMode');

const CONFIG_DIR = 'config';
const CONFIG_FILE = 'email-config.json';
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const BRAND = {
  name: 'ergoHub',
  tagline: 'Χώρος Εργασίας',
  navy: '#1a2a3a',
  navyMid: '#2c3e50',
  accent: '#3b82f6',
  accentSoft: '#eff6ff',
  text: '#0f172a',
  textMuted: '#64748b',
  border: '#e2e8f0',
  bg: '#f1f5f9'
};

/** Μικρό logo μόνο για email (<80KB) — το πλήρες PNG (~1.7MB) προκαλεί Gmail clipping (>102KB). */
const MAX_LOGO_BYTES = 80 * 1024;
const LOGO_CID = 'ergohub-logo@ergohub';
let cachedLogoPath = undefined;

function getLogoFilePath() {
  if (cachedLogoPath !== undefined) return cachedLogoPath;
  const candidates = [
    path.join(__dirname, 'assets', 'ergohub-logo-email.png'),
    path.join(__dirname, '..', 'src', 'assets', 'ergohub-logo-email.png')
  ];
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue;
      const size = fs.statSync(p).size;
      if (size > MAX_LOGO_BYTES) {
        console.warn(`[emailService] Logo skipped (too large for email): ${p} (${size} bytes)`);
        continue;
      }
      cachedLogoPath = p;
      return cachedLogoPath;
    } catch {}
  }
  cachedLogoPath = null;
  return null;
}

/**
 * Κεφαλαία χωρίς τόνους για badges email (το CSS uppercase διατηρεί ελληνικούς τόνους).
 * π.χ. «Προθεσμία» → «ΠΡΟΘΕΣΜΙΑ»
 */
function greekUpperNoTonos(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleUpperCase('el-GR');
}

/** Διακριτική, επίσημη προτροπή να ανοίξει ο παραλήπτης την εφαρμογή. */
function buildAppOpenPromptHtml(appName) {
  const name = escapeHtml(appName || BRAND.name);
  return `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;">
                <tr>
                  <td style="padding:16px 18px;background:#f8fafc;border:1px solid ${BRAND.border};border-radius:10px;border-left:3px solid ${BRAND.navyMid};">
                    <p style="margin:0 0 6px 0;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${BRAND.textMuted};">Ενημέρωση</p>
                    <p style="margin:0;font-size:13px;line-height:1.65;color:#334155;">
                      Για την πληρέστερη και επίκαιρη ενημέρωσή σας, παρακαλούμε ανοίξτε την εφαρμογή
                      <strong style="color:${BRAND.navy};">${name}</strong>
                      και ανατρέξτε στα στοιχεία που τηρούνται σε αυτήν.
                    </p>
                  </td>
                </tr>
              </table>`;
}

/** Prefixed ciphertext στο email-config.json — όχι plaintext app password. */
const APP_PASSWORD_ENC_PREFIX = 'safeStorage:v1:';

function getSafeStorage() {
  try {
    // eslint-disable-next-line global-require
    return require('electron').safeStorage;
  } catch {
    return null;
  }
}

function isEncryptedAppPassword(value) {
  return String(value || '').startsWith(APP_PASSWORD_ENC_PREFIX);
}

function encryptAppPassword(plain) {
  const normalized = normalizeAppPassword(plain);
  if (!normalized) return '';
  const safeStorage = getSafeStorage();
  if (!safeStorage || typeof safeStorage.isEncryptionAvailable !== 'function' || !safeStorage.isEncryptionAvailable()) {
    // Χωρίς OS keychain (σπάνιο): κρατάμε ως έχει — καλύτερα από αποτυχία αποστολής.
    return normalized;
  }
  try {
    const encrypted = safeStorage.encryptString(normalized);
    return APP_PASSWORD_ENC_PREFIX + encrypted.toString('base64');
  } catch (e) {
    console.warn('[emailService] encryptAppPassword failed:', e?.message || e);
    return normalized;
  }
}

/**
 * @returns {{ ok: true, value: string } | { ok: false, reason: 'empty'|'decrypt_failed' }}
 * ok:false + decrypt_failed σημαίνει ότι υπάρχει ciphertext που δεν ανοίγει — ΜΗΝ το σβήνεις.
 */
function decryptAppPasswordResult(stored) {
  const raw = String(stored || '');
  if (!raw) return { ok: false, reason: 'empty' };
  if (!isEncryptedAppPassword(raw)) {
    return { ok: true, value: normalizeAppPassword(raw) };
  }
  const safeStorage = getSafeStorage();
  if (!safeStorage || typeof safeStorage.decryptString !== 'function') {
    return { ok: false, reason: 'decrypt_failed' };
  }
  try {
    const b64 = raw.slice(APP_PASSWORD_ENC_PREFIX.length);
    const plain = normalizeAppPassword(safeStorage.decryptString(Buffer.from(b64, 'base64')));
    if (!plain) return { ok: false, reason: 'decrypt_failed' };
    return { ok: true, value: plain };
  } catch (e) {
    console.warn('[emailService] decryptAppPassword failed:', e?.message || e);
    return { ok: false, reason: 'decrypt_failed' };
  }
}

function getConfigPath(dataDir) {
  return path.join(dataDir, CONFIG_DIR, CONFIG_FILE);
}

function loadEmailConfig(dataDir) {
  try {
    const p = getConfigPath(dataDir);
    if (!fs.existsSync(p)) return defaultConfig();
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    const merged = {
      ...defaultConfig(),
      ...parsed,
      gmail: {
        ...defaultConfig().gmail,
        ...(parsed.gmail || {}),
      },
    };
    const storedPass = merged.gmail.appPassword || '';
    const decrypted = decryptAppPasswordResult(storedPass);

    if (decrypted.ok) {
      merged.gmail.appPassword = decrypted.value;
      delete merged.gmail._appPasswordCipher;
      delete merged.gmail._decryptFailed;
    } else if (decrypted.reason === 'decrypt_failed' && isEncryptedAppPassword(storedPass)) {
      // Κράτα το ciphertext· μην εμφανίζεις/μην ξαναγράφεις κενό password.
      merged.gmail.appPassword = '';
      merged.gmail._appPasswordCipher = storedPass;
      merged.gmail._decryptFailed = true;
    } else {
      merged.gmail.appPassword = '';
    }

    // Μετάβαση: παλιό plaintext → κρυπτογραφημένο στο δίσκο (μόνο αν υπάρχει OS encryption).
    const safeStorage = getSafeStorage();
    if (
      storedPass
      && !isEncryptedAppPassword(storedPass)
      && decrypted.ok
      && decrypted.value
      && safeStorage
      && typeof safeStorage.isEncryptionAvailable === 'function'
      && safeStorage.isEncryptionAvailable()
    ) {
      try {
        persistEmailConfig(dataDir, {
          ...merged,
          gmail: { ...merged.gmail, appPassword: decrypted.value },
        });
      } catch (e) {
        console.warn('[emailService] migrate plaintext appPassword failed:', e?.message || e);
      }
    }
    return merged;
  } catch {
    return defaultConfig();
  }
}

function persistEmailConfig(dataDir, config) {
  const dir = path.join(dataDir, CONFIG_DIR);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const plain = normalizeAppPassword(config?.gmail?.appPassword);
  const cipherKeep = config?.gmail?._appPasswordCipher;
  // Αν δεν δόθηκε νέο password αλλά υπάρχει παλιό ciphertext που δεν ανοίγει, κράτα το άθικτο.
  const storedPass = plain
    ? encryptAppPassword(plain)
    : (cipherKeep && isEncryptedAppPassword(cipherKeep) ? cipherKeep : '');
  const gmailOut = {
    user: config?.gmail?.user || '',
    appPassword: storedPass,
    fromName: (config?.gmail?.fromName || 'ergoHub'),
  };
  const toWrite = {
    ...config,
    gmail: gmailOut,
  };
  delete toWrite.gmail._appPasswordCipher;
  delete toWrite.gmail._decryptFailed;
  safeWriteJSON(getConfigPath(dataDir), toWrite);
}

function saveEmailConfig(dataDir, config) {
  persistEmailConfig(dataDir, config);
}

function defaultConfig() {
  return {
    gmail: {
      user: '',
      appPassword: '',
      fromName: 'ergoHub'
    }
  };
}

function normalizeGmailUser(raw) {
  let u = String(raw || '').trim().toLowerCase();
  if (!u) return '';
  if (!u.includes('@')) u = `${u}@gmail.com`;
  return u;
}

function normalizeAppPassword(raw) {
  return String(raw || '').replace(/\s+/g, '').trim();
}

function isConfigured(config) {
  const user = normalizeGmailUser(config?.gmail?.user);
  const pass = normalizeAppPassword(config?.gmail?.appPassword);
  // Ciphertext που δεν ανοίγει ακόμα μετρά ως «ρυθμισμένο» για UI — η αποστολή θα αποτύχει με καθαρό μήνυμα.
  const hasCipher = !!(config?.gmail?._appPasswordCipher && config?.gmail?._decryptFailed);
  return !!(user && user.includes('@') && (pass || hasCipher));
}

function createTransporter(config) {
  if (config?.gmail?._decryptFailed) {
    const err = new Error(
      'Ο κωδικός email δεν μπορεί να διαβαστεί σε αυτόν τον υπολογιστή. Ανοίξτε τις Ρυθμίσεις Email και ξαναεισάγετέ τον.'
    );
    err.code = 'EMAIL_DECRYPT_FAILED';
    throw err;
  }
  const nodemailer = require('nodemailer');
  const user = normalizeGmailUser(config.gmail.user);
  const pass = normalizeAppPassword(config.gmail.appPassword);
  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass }
  });
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getAppDisplayName(emailConfig) {
  const n = String(emailConfig?.gmail?.fromName || '').trim();
  return n || BRAND.name;
}

function getRecipientEmails(task, allUsers, options = {}) {
  return emailCatalog.getWorkspaceRecipientEmails(task, allUsers, options);
}

function formatUserLabel(allUsers, username) {
  const u = allUsers.find((x) => x.username?.toLowerCase() === String(username || '').toLowerCase());
  if (u?.fullName) return escapeHtml(`${u.fullName}`);
  return escapeHtml(username || '—');
}

/**
 * Λιτό, ευανάγνωστο HTML template για όλες τις ειδοποιήσεις.
 */
function buildEmailHtml({
  appName,
  badgeLabel,
  badgeColor,
  headline,
  workspaceTitle,
  rows = [],
  footnote,
  useCidLogo = false,
  tagline,
  boxLabel
}) {
  const name = escapeHtml(appName || BRAND.name);
  const logoAvailable = !!getLogoFilePath();
  const showCidLogo = useCidLogo && logoAvailable;
  const logoBlock = showCidLogo
    ? `<img src="cid:${LOGO_CID}" alt="${name}" style="display:block;max-height:48px;max-width:180px;width:auto;height:auto;border:0;" />`
    : `<span style="font-size:20px;font-weight:800;color:${BRAND.navy};letter-spacing:-0.3px;">${name}</span>`;

  const badgeBg = badgeColor || BRAND.accent;
  const badgeText = greekUpperNoTonos(badgeLabel || '');
  const rowsHtml = rows
    .filter((r) => r && (r.value || r.value === 0))
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 0 10px 0;color:${BRAND.textMuted};font-size:13px;width:120px;vertical-align:top;font-weight:600;">${escapeHtml(r.label)}</td>
        <td style="padding:10px 0 10px 0;color:${BRAND.text};font-size:14px;line-height:1.5;vertical-align:top;">${r.value}</td>
      </tr>`
    )
    .join('');

  const footnoteBlock = footnote
    ? `<p style="margin:16px 0 0 0;color:${BRAND.textMuted};font-size:12px;line-height:1.55;">${footnote}</p>`
    : '';

  const appPromptBlock = buildAppOpenPromptHtml(appName);

  return `<!DOCTYPE html><html lang="el"><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:${BRAND.bg};font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid ${BRAND.border};box-shadow:0 4px 24px rgba(15,23,42,0.06);">
          <tr>
            <td style="padding:24px 28px 20px 28px;border-bottom:1px solid ${BRAND.border};background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;">${logoBlock}</td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:6px 12px;border-radius:20px;background:${badgeBg};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.04em;">${escapeHtml(badgeText)}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 8px 28px;">
              <p style="margin:0 0 8px 0;font-size:12px;font-weight:600;color:${BRAND.textMuted};text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(tagline || BRAND.tagline)}</p>
              <h1 style="margin:0 0 20px 0;font-size:20px;font-weight:700;color:${BRAND.text};line-height:1.35;">${escapeHtml(headline)}</h1>
              <div style="background:${BRAND.accentSoft};border-left:4px solid ${BRAND.accent};border-radius:8px;padding:16px 18px;margin-bottom:20px;">
                <p style="margin:0 0 4px 0;font-size:11px;font-weight:700;color:${BRAND.accent};text-transform:uppercase;letter-spacing:0.05em;">${escapeHtml(boxLabel || 'Χώρος εργασίας')}</p>
                <p style="margin:0;font-size:16px;font-weight:700;color:${BRAND.text};line-height:1.4;">${escapeHtml(workspaceTitle)}</p>
              </div>
              ${rowsHtml ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${BRAND.border};">${rowsHtml}</table>` : ''}
              ${footnoteBlock}
              ${appPromptBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 24px 28px;background:${BRAND.bg};border-top:1px solid ${BRAND.border};">
              <p style="margin:0;font-size:11px;color:${BRAND.textMuted};line-height:1.5;text-align:center;">
                Αυτόματη ειδοποίηση · <strong style="color:${BRAND.navyMid};">${name}</strong>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildSubject(appName, kind, workspaceTitle, mailToken, markerKind) {
  const prefix = appName || BRAND.name;
  const title = String(workspaceTitle || '').trim();
  const short = title.length > 50 ? `${title.slice(0, 47)}…` : title;
  let base = `${prefix} · Δοκιμαστική ειδοποίηση`;
  if (kind === 'created') base = `${prefix} · Νέος χώρος εργασίας · ${short}`;
  else if (kind === 'activity') base = `${prefix} · Νέα δραστηριότητα · ${short}`;
  else if (kind === 'pending-created') base = `${prefix} · Εκκρεμότητα · ${short}`;
  else if (kind === 'pending-activity') base = `${prefix} · Απάντηση · ${short}`;
  if (!mailToken) return base;
  return mailReply.appendMailMarker(base, mailToken, markerKind || 'w');
}

function getGmailAuth(emailConfig) {
  if (!isConfigured(emailConfig)) return null;
  const user = normalizeGmailUser(emailConfig.gmail.user);
  const decrypted = decryptAppPasswordResult(emailConfig.gmail.appPassword);
  if (!decrypted.ok || !decrypted.value) return null;
  return { user, pass: decrypted.value };
}

function planWorkspaceSend(task, allUsers, emailConfig, options = {}) {
  if (!isConfigured(emailConfig)) return { send: false, reason: 'Email δεν έχει ρυθμιστεί' };
  if (!task.emailNotifications) return { send: false, reason: 'Ειδοποιήσεις email ανενεργές για αυτόν τον χώρο' };
  const recipients = getRecipientEmails(task, allUsers, {
    excludeUsernames: options.excludeUsernames || [task.createdBy],
    onlyUsernames: options.onlyUsernames
  });
  if (!recipients.length) return { send: false, reason: 'Δεν βρέθηκαν email παραληπτών' };
  return { send: true, recipients };
}

function mailReceiptFromSend(result) {
  if (!result || result.skipped) return null;
  const sent = Array.isArray(result.sentTo) ? result.sentTo.length : 0;
  const failed = Array.isArray(result.errors) ? result.errors.length : 0;
  const at = new Date().toISOString();
  if (result.success && sent > 0 && failed === 0) return { status: 'delivered', at };
  if (result.success && sent > 0) return { status: 'partial', at };
  return { status: 'failed', at };
}

function emailResultForClient(result) {
  if (!result) return null;
  return {
    skipped: !!result.skipped,
    success: !!result.success,
    reason: result.reason || '',
    error: result.error || '',
    sentCount: Array.isArray(result.sentTo) ? result.sentTo.length : 0,
    failedCount: Array.isArray(result.errors) ? result.errors.length : 0,
    skippedFiles: Array.isArray(result.skippedFiles) ? result.skippedFiles.filter(Boolean) : [],
    overflowFiles: Array.isArray(result.overflowFiles) ? result.overflowFiles.filter(Boolean) : []
  };
}

/**
 * Αποστολή email κατά τη δημιουργία νέου χώρου εργασίας.
 */
async function sendWorkspaceCreatedEmail(task, allUsers, emailConfig) {
  const plan = planWorkspaceSend(task, allUsers, emailConfig, {
    excludeUsernames: [task.createdBy]
  });
  if (!plan.send) return { skipped: true, reason: plan.reason };

  const appName = getAppDisplayName(emailConfig);
  const rows = [
    { label: 'Δημιουργός', value: formatUserLabel(allUsers, task.createdBy) }
  ];
  if (task.description?.trim()) {
    const desc = task.description.trim();
    const excerpt = desc.length > 280 ? `${desc.slice(0, 277)}…` : desc;
    rows.push({ label: 'Περιγραφή', value: `<span style="color:${BRAND.text};">${escapeHtml(excerpt)}</span>` });
  }

  const html = buildEmailHtml({
    appName,
    badgeLabel: 'Νέος χώρος',
    badgeColor: '#059669',
    headline: 'Προσκλήθηκες σε νέο χώρο εργασίας',
    workspaceTitle: task.title,
    rows,
    footnote: 'Στον χώρο εργασίας θα βρείτε λεπτομέρειες και μπορείτε να συνεργαστείτε με την ομάδα.',
    useCidLogo: true
  });

  const result = await sendToAll(
    plan.recipients,
    buildSubject(appName, 'created', task.title, task.mailToken, 'w'),
    html,
    emailConfig
  );
  if (!result.success) return result;
  return { ...result, updatedLastEmailSentAt: new Date().toISOString() };
}

/**
 * Αποστολή σε συναδέλφους που προστέθηκαν μετά τη δημιουργία (ή όταν ανοίγει το Email ON).
 */
async function sendWorkspaceInviteEmail(task, allUsers, emailConfig, options = {}) {
  const plan = planWorkspaceSend(task, allUsers, emailConfig, {
    excludeUsernames: options.excludeUsernames || [task.createdBy],
    onlyUsernames: options.onlyUsernames
  });
  if (!plan.send) return { skipped: true, reason: plan.reason };

  const actorLabel = options.actorUsername
    ? formatUserLabel(allUsers, options.actorUsername)
    : formatUserLabel(allUsers, task.createdBy);
  const appName = getAppDisplayName(emailConfig);
  const html = buildEmailHtml({
    appName,
    badgeLabel: 'Πρόσκληση',
    badgeColor: '#059669',
    headline: 'Προσκλήθηκες σε χώρο εργασίας',
    workspaceTitle: task.title,
    rows: [{ label: 'Από', value: actorLabel }],
    footnote: 'Στον χώρο εργασίας θα βρείτε λεπτομέρειες και μπορείτε να συνεργαστείτε με την ομάδα.',
    useCidLogo: true
  });

  const result = await sendToAll(
    plan.recipients,
    buildSubject(appName, 'created', task.title, task.mailToken, 'w'),
    html,
    emailConfig
  );
  if (!result.success) return result;
  return { ...result, updatedLastEmailSentAt: new Date().toISOString() };
}

/**
 * Αποστολή email για νέο σχόλιο ή αρχείο (rate limit 2 ωρών).
 */
async function sendWorkspaceActivityEmail(task, actor, messageText, allUsers, emailConfig) {
  if (!isConfigured(emailConfig)) return { skipped: true, reason: 'Email δεν έχει ρυθμιστεί' };
  if (!task.emailNotifications) return { skipped: true, reason: 'Ειδοποιήσεις email ανενεργές για αυτόν τον χώρο' };

  if (task.lastEmailSentAt) {
    const elapsed = Date.now() - new Date(task.lastEmailSentAt).getTime();
    if (elapsed < TWO_HOURS_MS) {
      const remaining = Math.ceil((TWO_HOURS_MS - elapsed) / 60000);
      return { skipped: true, reason: `Rate limit: επόμενο email σε ${remaining} λεπτά` };
    }
  }

  const recipients = getRecipientEmails(task, allUsers, { excludeUsernames: [actor] });
  console.log(`[emailService] activity check — task="${task.title}" emailNotifications=${task.emailNotifications} actor=${actor} recipients=[${recipients.join(', ')}]`);
  if (!recipients.length) return { skipped: true, reason: 'Δεν βρέθηκαν email παραληπτών' };

  const appName = getAppDisplayName(emailConfig);
  const excerpt = String(messageText || '').trim();
  const displayExcerpt = excerpt.length > 300 ? `${excerpt.slice(0, 297)}…` : excerpt;

  const html = buildEmailHtml({
    appName,
    badgeLabel: 'Ενημέρωση',
    badgeColor: BRAND.accent,
    headline: 'Υπάρχει νέα δραστηριότητα στον χώρο σου',
    workspaceTitle: task.title,
    rows: [
      { label: 'Από', value: formatUserLabel(allUsers, actor) },
      ...(displayExcerpt
        ? [{
            label: 'Μήνυμα',
            value: `<span style="color:${BRAND.text};font-style:italic;">«${escapeHtml(displayExcerpt)}»</span>`
          }]
        : [])
    ],
    footnote:
      'Συγκεντρωμένη ειδοποίηση (το πολύ ένα email κάθε 2 ώρες ανά χώρο). Η πλήρης ροή εμφανίζεται στον χώρο εργασίας.',
    useCidLogo: true
  });

  const result = await sendToAll(
    recipients,
    buildSubject(appName, 'activity', task.title, task.mailToken, 'w'),
    html,
    emailConfig
  );

  if (!result.success) return result;
  if (Array.isArray(result.errors) && result.errors.length) return result;
  return { ...result, updatedLastEmailSentAt: new Date().toISOString() };
}

function buildLogoAttachment() {
  const logoPath = getLogoFilePath();
  if (!logoPath) return null;
  return {
    filename: 'ergohub-logo.png',
    path: logoPath,
    cid: LOGO_CID
  };
}

async function sendToAll(recipients, subject, html, emailConfig, extraAttachments) {
  try {
    if (isE2EProcess()) {
      const list = (Array.isArray(recipients) ? recipients : []).map((to) => String(to || '').trim()).filter(Boolean);
      const fileNames = (Array.isArray(extraAttachments) ? extraAttachments : [])
        .map((file) => file && file.filename)
        .filter(Boolean);
      list.forEach((to) => captureE2EMail({ to, subject, html, attachments: fileNames }));
      return { success: true, sentTo: list, errors: [], messageIds: [], e2eCaptured: true };
    }
    const transporter = createTransporter(emailConfig);
    const fromName = getAppDisplayName(emailConfig);
    const fromAddress = `"${fromName}" <${normalizeGmailUser(emailConfig.gmail.user)}>`;
    const logoAttachment = buildLogoAttachment();
    const attachments = []
      .concat(logoAttachment ? [logoAttachment] : [])
      .concat(Array.isArray(extraAttachments) ? extraAttachments : []);

    const errors = [];
    const messageIds = [];
    for (const to of recipients) {
      try {
        const info = await transporter.sendMail({ from: fromAddress, to, subject, html, attachments });
        if (info && info.messageId) messageIds.push(info.messageId);
        console.log(`[emailService] Sent "${subject}" to ${to}`);
      } catch (err) {
        console.error(`[emailService] Failed to send to ${to}:`, err.message);
        errors.push({ to, error: err.message });
      }
    }

    if (errors.length === recipients.length) {
      return { success: false, error: errors[0]?.error || 'Αποτυχία αποστολής' };
    }
    return {
      success: true,
      sentTo: recipients.filter((r) => !errors.some((e) => e.to === r)),
      errors,
      messageIds
    };
  } catch (err) {
    console.error('[emailService] Transport error:', err.message);
    return { success: false, error: err.message };
  }
}

function formatPendingWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('el-GR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function buildPendingNoteHtml(item) {
  const note = String(item && item.note || '').trim();
  if (!note) return '';
  return `<div style="margin:14px 0 0;font-size:15px;line-height:1.5;color:#334155;white-space:pre-wrap;">${escapeHtml(note)}</div>`;
}

function filesForLatestPendingMessage(item) {
  const thread = pendingCore.mailThread(item);
  if (!thread.length) return [];
  const latest = thread[thread.length - 1];
  const names = (latest.files || []).map((name) => String(name || '')).filter(Boolean);
  if (!names.length) return [];
  const at = String(latest.at || '');
  const found = [];
  const used = new Set();
  const take = (file) => {
    if (!file || !file.path || !file.name) return;
    if (!names.includes(String(file.name))) return;
    const key = String(file.path);
    if (used.has(key)) return;
    used.add(key);
    found.push(file);
  };
  if (latest.via === 'file') {
    (item.files || []).forEach((file) => {
      if (!file || file.commentId) return;
      if (String(file.uploadedAt || '') !== at) return;
      take(file);
    });
  } else {
    (item.comments || []).forEach((comment) => {
      if (!comment || String(comment.createdAt || '') !== at) return;
      (comment.files || []).forEach(take);
    });
  }
  return found;
}

const PENDING_MAIL_MAX_FILES = 8;
const PENDING_MAIL_MAX_TOTAL_BYTES = 20 * 1024 * 1024;

function conversationMailFiles(item) {
  const seen = new Set();
  const list = [];
  const push = (file) => {
    if (!file || !file.name) return;
    const key = String(file.path || file.id || `${file.name}|${file.uploadedAt || ''}`);
    if (seen.has(key)) return;
    seen.add(key);
    list.push(file);
  };
  (item && item.files || []).forEach(push);
  (item && item.comments || []).forEach((comment) => {
    (comment && comment.files || []).forEach(push);
  });
  list.sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
  return list;
}

function collectPendingMailFiles(item, fileIds, options = {}) {
  const attached = [];
  const skipped = [];
  const overflow = [];
  const wanted = Array.isArray(fileIds) && fileIds.length
    ? new Set(fileIds.map((id) => String(id)))
    : null;
  const all = options.scope === 'conversation'
    ? conversationMailFiles(item)
    : (wanted
      ? (item && item.files || []).filter((file) => file && wanted.has(String(file.id)))
      : filesForLatestPendingMessage(item));
  const maxTotal = Number.isFinite(options.maxTotalBytes)
    ? options.maxTotalBytes
    : PENDING_MAIL_MAX_TOTAL_BYTES;
  let total = 0;
  all.forEach((file) => {
    if (!file || !file.name) return;
    let size = Number(file.size);
    try {
      if (!file.path || !fs.existsSync(file.path) || !fs.statSync(file.path).isFile()) {
        skipped.push(file.name);
        return;
      }
      size = fs.statSync(file.path).size;
    } catch {
      skipped.push(file.name);
      return;
    }
    if (!mailReply.attachmentAllowed(file.name, Math.min(size, 1))) {
      skipped.push(file.name);
      return;
    }
    if (!mailReply.attachmentAllowed(file.name, size)
      || attached.length >= PENDING_MAIL_MAX_FILES
      || total + size > maxTotal) {
      skipped.push(file.name);
      overflow.push(file.name);
      return;
    }
    total += size;
    attached.push({
      filename: file.name,
      path: file.path
    });
  });
  return { attached, skipped, overflow };
}

function pendingOverflowNoteHtml(names) {
  const list = (names || []).map((name) => String(name || '').trim()).filter(Boolean);
  if (!list.length) return '';
  const items = list.map((name) => `<li style="margin:2px 0;">${escapeHtml(name)}</li>`).join('');
  return `<div style="margin:18px 0 0;padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;">
      <p style="margin:0;font-size:13px;line-height:1.5;color:#92400e;">Δεν χώρεσαν σε αυτό το email τα παρακάτω αρχεία:</p>
      <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.45;color:#78350f;">${items}</ul>
      <p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#92400e;">Αν έχεις την εφαρμογή, άνοιξέ την και δες αυτή την εκκρεμότητα. Εκεί είναι όλο το ιστορικό και αυτά τα αρχεία.</p>
      <p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:#92400e;">Αν δεν έχεις πρόσβαση στην εφαρμογή, ζήτησέ τα από τον συνάδελφο που σε πρόσθεσε.</p>
    </div>`;
}

function buildPendingThreadHtml(item, allUsers, fileMail) {
  const thread = pendingCore.mailThread(item);
  const blocks = [];
  const attachedNames = new Set((fileMail && fileMail.attached || []).map((file) => file.filename));
  const overflowNames = new Set(fileMail && fileMail.overflow || []);
  const skippedNames = new Set(fileMail && fileMail.skipped || []);
  if (!thread.length) return '';
  const start = Math.max(0, thread.length - 40);
  if (start > 0) {
    blocks.push('<p style="margin:0 0 8px;color:#94a3b8;font-size:12px;line-height:1.45;">Παλαιότερα μηνύματα υπάρχουν στην εφαρμογή.</p>');
  }
  thread.slice(start).forEach((row, index, list) => {
    const latest = index === list.length - 1;
    const who = row.authorName ? escapeHtml(row.authorName) : formatUserLabel(allUsers, row.author);
    const when = formatPendingWhen(row.at);
    const via = row.via === 'email' ? 'από email' : '';
    const text = String(row.text || '').trim();
    const shown = text.length > 4000 ? `${text.slice(0, 3997)}…` : text;
    const files = (row.files || []).filter(Boolean);
    const fileLine = files.length
      ? `<div style="margin-top:6px;font-size:13px;line-height:1.45;color:#4338ca;">${files.map((name) => {
          if (attachedNames.has(name)) return `Συνημμένο: ${escapeHtml(name)}`;
          if (overflowNames.has(name)) return `Δεν χώρεσε: ${escapeHtml(name)}`;
          if (skippedNames.has(name)) return `Δεν εστάλη: ${escapeHtml(name)}`;
          return escapeHtml(name);
        }).join('<br>')}</div>`
      : '';
    const edge = latest ? 'border-left:3px solid #4f46e5;padding-left:12px;' : '';
    blocks.push(`<div style="padding:12px 0;border-top:1px solid #e2e8f0;${edge}">
        <div style="font-size:13px;font-weight:700;color:#312e81;line-height:1.4;">${who}</div>
        <div style="margin-top:2px;font-size:12px;color:#94a3b8;">${[when, via].filter(Boolean).map((part) => escapeHtml(part)).join(' · ')}</div>
        ${shown ? `<div style="margin-top:6px;font-size:15px;line-height:1.5;color:#0f172a;white-space:pre-wrap;">${escapeHtml(shown)}</div>` : ''}
        ${fileLine}
      </div>`);
  });
  return blocks.join('');
}

function buildPendingEmailHtml({ appName, item, allUsers, actor, kind, fileMail }) {
  const name = escapeHtml(appName || BRAND.name);
  const logoAvailable = !!getLogoFilePath();
  const logoBlock = logoAvailable
    ? `<img src="cid:${LOGO_CID}" alt="${name}" style="display:block;max-height:40px;max-width:160px;width:auto;height:auto;border:0;" />`
    : `<span style="font-size:18px;font-weight:800;color:#1e1b4b;">${name}</span>`;
  const due = item && item.dueDate
    ? escapeHtml(String(item.dueDate).split('-').reverse().join('/'))
    : '';
  const who = formatUserLabel(allUsers, actor);
  const mailFiles = fileMail || (kind === 'activity' ? collectPendingMailFiles(item) : { attached: [], skipped: [] });
  const threadHtml = buildPendingThreadHtml(item, allUsers, mailFiles);
  const token = item && item.mailToken
    ? `<p style="margin:10px 0 0;font-size:12px;line-height:1.45;color:#94a3b8;">Κωδικός συνομιλίας: ${escapeHtml(String(item.mailToken))}</p>
              <div style="display:none;max-height:0;overflow:hidden;font-size:0;line-height:0;color:transparent;">[EH-p-${escapeHtml(String(item.mailToken).toLowerCase())}]</div>`
    : '';
  return `<!DOCTYPE html><html lang="el"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;">
        <tr><td style="padding:18px 24px 0;">${logoBlock}</td></tr>
        <tr><td style="padding:16px 24px 22px;">
          <h1 style="margin:0;font-size:22px;line-height:1.35;color:#0f172a;">${escapeHtml(item && item.title || '')}</h1>
          <p style="margin:6px 0 0;font-size:13px;line-height:1.45;color:#64748b;">${who}${due ? ` · ${due}` : ''}</p>
          ${buildPendingNoteHtml(item)}
          ${threadHtml ? `<div style="margin-top:16px;">${threadHtml}</div>` : ''}
          ${pendingOverflowNoteHtml(mailFiles.overflow)}
          <p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#64748b;">Απάντησε σε αυτό το email για να συνεχίσει η συνομιλία.</p>
          ${token}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

async function sendPendingNoticeEmail(item, allUsers, emailConfig, options = {}) {
  if (!isConfigured(emailConfig)) return { skipped: true, reason: 'Email δεν έχει ρυθμιστεί' };
  if (!item || !item.emailNotifications) return { skipped: true, reason: 'Ειδοποιήσεις email ανενεργές' };
  const kind = options.kind === 'activity' ? 'activity' : 'created';
  const recipients = getRecipientEmails(
    { createdBy: item.createdBy, assignees: options.onlyUsernames || item.participants || [] },
    allUsers,
    {
      excludeUsernames: options.excludeUsernames || [item.createdBy],
      onlyUsernames: options.onlyUsernames
    }
  );
  const externalRows = Array.isArray(options.onlyExternalEmails)
    ? options.onlyExternalEmails
    : (options.onlyUsernames ? [] : (item.externalRecipients || []));
  const excludedNames = new Set(
    (options.excludeUsernames || [item.createdBy]).map((name) => String(name || '').trim().toLowerCase()).filter(Boolean)
  );
  const excludedOwnMail = new Set();
  (allUsers || []).forEach((user) => {
    const key = String(user && user.username || '').trim().toLowerCase();
    const email = String(user && user.email || '').trim().toLowerCase();
    if (key && excludedNames.has(key) && email.includes('@')) excludedOwnMail.add(email);
  });
  const seenMail = new Set(recipients.map((address) => String(address || '').toLowerCase()));
  externalRows.forEach((row) => {
    const email = String((row && row.email) || row || '').trim();
    const key = email.toLowerCase();
    if (!email.includes('@') || seenMail.has(key) || excludedOwnMail.has(key)) return;
    seenMail.add(key);
    recipients.push(email);
  });
  const blockedMail = new Set((options.excludeEmails || []).map((address) => String(address || '').trim().toLowerCase()).filter(Boolean));
  const delivered = recipients.filter((address) => !blockedMail.has(String(address || '').trim().toLowerCase()));
  if (!delivered.length) return { skipped: true, reason: 'Δεν βρέθηκαν email παραληπτών' };
  const appName = getAppDisplayName(emailConfig);
  const actor = options.actorLabel || options.actorUsername || item.createdBy;
  const fileMail = options.kind === 'added'
    ? collectPendingMailFiles(item, null, { scope: 'conversation' })
    : ((kind === 'activity' || (Array.isArray(options.fileIds) && options.fileIds.length))
      ? collectPendingMailFiles(item, options.fileIds)
      : { attached: [], skipped: [] });
  const html = buildPendingEmailHtml({
    appName,
    item,
    allUsers,
    actor,
    kind,
    fileMail
  });
  const subjectKind = kind === 'activity' ? 'pending-activity' : 'pending-created';
  const result = await sendToAll(
    delivered,
    buildSubject(appName, subjectKind, item.title, '', 'p'),
    html,
    emailConfig,
    fileMail.attached
  );
  const skippedFiles = fileMail.skipped || [];
  const overflowFiles = fileMail.overflow || [];
  if (!result.success) return { ...result, skippedFiles, overflowFiles };
  return { ...result, skippedFiles, overflowFiles, updatedLastEmailSentAt: new Date().toISOString() };
}

/**
 * Δοκιμαστικό email για admin.
 */
async function sendTestEmail(toAddress, emailConfig) {
  if (!isConfigured(emailConfig)) {
    return { success: false, error: 'Συμπληρώστε Gmail χρήστη και App Password πρώτα' };
  }

  const appName = getAppDisplayName(emailConfig);
  const html = buildEmailHtml({
    appName,
    badgeLabel: 'Έλεγχος',
    badgeColor: '#6366f1',
    headline: 'Η αποστολή email λειτουργεί σωστά',
    workspaceTitle: 'Δοκιμαστική ειδοποίηση',
    rows: [
      {
        label: 'Κατάσταση',
        value: `<span style="color:#059669;font-weight:600;">Έτοιμο για χρήση</span>`
      },
      {
        label: 'Επόμενο βήμα',
        value: `Ενεργοποίησε <strong>✉ Email ON</strong> στον κάθε χώρο εργασίας (από τον δημιουργό).`
      }
    ],
    footnote: 'Οι συμμετέχοντες λαμβάνουν email μόνο αν έχουν καταχωρημένη διεύθυνση στη Διαχείριση Χρηστών.',
    useCidLogo: true
  });

  return sendToAll(
    [toAddress],
    buildSubject(appName, 'test', ''),
    html,
    emailConfig
  );
}

module.exports = {
  loadEmailConfig,
  saveEmailConfig,
  isConfigured,
  createTransporter,
  getAppDisplayName,
  escapeHtml,
  buildEmailHtml,
  buildLogoAttachment,
  buildAppOpenPromptHtml,
  greekUpperNoTonos,
  sendWorkspaceCreatedEmail,
  sendWorkspaceInviteEmail,
  sendWorkspaceActivityEmail,
  sendTestEmail,
  sendPendingNoticeEmail,
  buildPendingThreadHtml,
  buildPendingEmailHtml,
  collectPendingMailFiles,
  planWorkspaceSend,
  emailResultForClient,
  mailReceiptFromSend,
  getRecipientEmails,
  getGmailAuth
};
