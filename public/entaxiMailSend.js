/**
 * Αποστολή ένταξης από το γραμματοκιβώτιο της εφαρμογής.
 * Η απάντηση πηγαίνει στο email όποιου την κατέγραψε.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { safeWriteJSON } = require('./safeWrite');
const emailService = require('./taskAssignmentEmailService');
const core = require('../app/core/entaxiMail');
const entaxiCatalog = require('../app/core/entaxiCatalog');
const { isE2EProcess, captureE2EMail } = require('./e2eMode');

const DEFAULT_FILE = 'entaxi-mail-default.json';

function defaultPath(dataDir) {
  return path.join(dataDir, 'config', DEFAULT_FILE);
}

function loadDefault(dataDir) {
  try {
    const filePath = defaultPath(dataDir);
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed) return null;
    if (Array.isArray(parsed.usernames) || Array.isArray(parsed.emails)) return parsed;
    if (parsed.kind !== 'user' && parsed.kind !== 'email') return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveDefault(dataDir, record) {
  const dir = path.join(dataDir, 'config');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  safeWriteJSON(defaultPath(dataDir), record);
}

function escapeHtml(value) {
  return emailService.escapeHtml(String(value || ''));
}

function unavailableNote(names, noneFound, allMissingText) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return '';
  if (noneFound) {
    return `<p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:#92400e;">${allMissingText}</p>`;
  }
  return `<p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:#92400e;">Δεν επισυνάφθηκε: ${list.map((name) => escapeHtml(name)).join(', ')}.</p>`;
}

function buildEntaxiMailHtml({ appName, senderName, rows, missingDecision, missingNames }) {
  const name = escapeHtml(appName || 'ergoHub');
  const logoPath = emailService.buildLogoAttachment();
  const logo = logoPath
    ? `<img src="cid:ergohub-logo@ergohub" alt="${name}" style="display:block;max-height:40px;max-width:160px;border:0;" />`
    : `<span style="font-size:18px;font-weight:800;color:#1e1b4b;">${name}</span>`;
  const bodyRows = (rows || []).map((pair) => (
    `<tr>
      <td style="padding:8px 12px 8px 0;font-size:13px;font-weight:700;color:#4338ca;white-space:nowrap;vertical-align:top;">${escapeHtml(pair[0])}</td>
      <td style="padding:8px 0;font-size:15px;line-height:1.45;color:#0f172a;">${escapeHtml(pair[1])}</td>
    </tr>`
  )).join('');
  const missing = unavailableNote(
    missingNames,
    !!missingDecision,
    'Η απόφαση της ένταξης δεν ήταν διαθέσιμη ως αρχείο. Επισυνάπτεται η αναφορά.'
  );
  return `<!DOCTYPE html><html lang="el"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#eef2ff;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2ff;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e0e7ff;">
        <tr><td style="height:6px;background:#4f46e5;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:18px 26px;background:#ffffff;border-bottom:1px solid #e0e7ff;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="vertical-align:middle;">${logo}</td>
            <td align="right" style="vertical-align:middle;color:#4f46e5;font-size:12px;font-weight:700;letter-spacing:0.06em;">ΝΕΑ ΕΝΤΑΞΗ</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:26px;">
          <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#64748b;">Καταχωρίστηκε μια νέα ένταξη έργου.</p>
          <h1 style="margin:0 0 8px;font-size:22px;line-height:1.35;color:#0f172a;">Νέα ένταξη</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#312e81;">Την κατέγραψε <strong>${escapeHtml(senderName || 'χρήστης της εφαρμογής')}</strong>.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f3ff;border-radius:14px;border-left:4px solid #4f46e5;">
            <tr><td style="padding:8px 16px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${bodyRows}</table>
              ${missing}
            </td></tr>
          </table>
          <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#475569;">Συνημμένα είναι η απόφαση της ένταξης, όπου υπάρχει, και η αναφορά της.</p>
        </td></tr>
        <tr><td style="padding:16px 26px 20px;background:#f8fafc;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:#312e81;font-weight:700;">${escapeHtml(senderName || '')}</p>
          <p style="margin:4px 0 0;font-size:12px;line-height:1.5;color:#64748b;">Στάλθηκε μέσω ${name}, της εφαρμογής έργων του δήμου. Αν απαντήσετε, το μήνυμα πηγαίνει σε όποιον κατέγραψε την ένταξη.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function htmlLines(value) {
  return escapeHtml(value).replace(/\r\n/g, '\n').replace(/\n/g, '<br>');
}

function buildModificationMailHtml({ appName, senderName, rows, modificationRows, missingDecision, missingModification, missingNames, changeText }) {
  const name = escapeHtml(appName || 'ergoHub');
  const logoPath = emailService.buildLogoAttachment();
  const logo = logoPath
    ? `<img src="cid:ergohub-logo@ergohub" alt="${name}" style="display:block;max-height:40px;max-width:160px;border:0;" />`
    : `<span style="font-size:18px;font-weight:800;color:#1e1b4b;">${name}</span>`;
  const table = (list) => (list || []).map((pair) => (
    `<tr>
      <td style="padding:8px 12px 8px 0;font-size:13px;font-weight:700;color:#4338ca;white-space:nowrap;vertical-align:top;">${escapeHtml(pair[0])}</td>
      <td style="padding:8px 0;font-size:15px;line-height:1.45;color:#0f172a;">${escapeHtml(pair[1])}</td>
    </tr>`
  )).join('');
  const box = (title, list, note) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f3ff;border-radius:14px;border-left:4px solid #4f46e5;margin:0 0 14px;">
    <tr><td style="padding:12px 16px 8px;">
      <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.04em;color:#4f46e5;">${escapeHtml(title)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${table(list)}</table>
      ${note || ''}
    </td></tr>
  </table>`;
  const decisionNote = unavailableNote(
    missingNames,
    !!missingDecision,
    'Η απόφαση της ένταξης δεν ήταν διαθέσιμη ως αρχείο.'
  );
  const modificationNote = missingModification
    ? '<p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:#92400e;">Το αρχείο αυτής της τροποποίησης δεν ήταν διαθέσιμο.</p>'
    : '';
  const attachedNames = [];
  if (!missingDecision) attachedNames.push('η απόφαση της ένταξης');
  if (!missingModification) attachedNames.push('η απόφαση αυτής της τροποποίησης');
  attachedNames.push('η πλήρης αναφορά της ένταξης μαζί με τις τροποποιήσεις της');
  const attachedSentence = `Συνημμένα: ${attachedNames.join(', ')}.`;
  return `<!DOCTYPE html><html lang="el"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#eef2ff;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2ff;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e0e7ff;">
        <tr><td style="height:6px;background:#4f46e5;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:18px 26px;background:#ffffff;border-bottom:1px solid #e0e7ff;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="vertical-align:middle;">${logo}</td>
            <td align="right" style="vertical-align:middle;color:#4f46e5;font-size:12px;font-weight:700;letter-spacing:0.06em;">ΤΡΟΠΟΠΟΙΗΣΗ</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:26px;">
          <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#64748b;">Καταχωρίστηκε τροποποίηση σε ένταξη.</p>
          <h1 style="margin:0 0 14px;font-size:22px;line-height:1.35;color:#0f172a;">Τι αλλάζει</h1>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2ff;border-radius:14px;border-left:4px solid #4f46e5;margin:0 0 16px;">
            <tr><td style="padding:16px 18px;">
              <p style="margin:0;font-size:16px;line-height:1.55;color:#0f172a;">${htmlLines(changeText)}</p>
            </td></tr>
          </table>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#312e81;">Την τροποποίηση κατέγραψε <strong>${escapeHtml(senderName || 'χρήστης της εφαρμογής')}</strong>.</p>
          ${box('Η ΕΝΤΑΞΗ', rows, decisionNote)}
          ${box('Η ΤΡΟΠΟΠΟΙΗΣΗ', modificationRows, modificationNote)}
          <p style="margin:2px 0 0;font-size:13px;line-height:1.5;color:#475569;">${attachedSentence}</p>
        </td></tr>
        <tr><td style="padding:16px 26px 20px;background:#f8fafc;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:#312e81;font-weight:700;">${escapeHtml(senderName || '')}</p>
          <p style="margin:4px 0 0;font-size:12px;line-height:1.5;color:#64748b;">Στάλθηκε μέσω ${name}, της εφαρμογής έργων του δήμου. Αν απαντήσετε, το μήνυμα πηγαίνει σε όποιον κατέγραψε την τροποποίηση.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function decisionFiles(entaxi, entaxisDir) {
  const names = core.decisionFileNames(entaxi);
  const folder = path.resolve(entaxisDir, String(entaxi.entaxiId || ''), 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ');
  const root = folder.endsWith(path.sep) ? folder : folder + path.sep;
  const found = [];
  const missing = [];
  names.forEach((name) => {
    const base = path.basename(String(name || ''));
    if (!base || base === '.' || base === '..') return;
    const filePath = path.resolve(folder, base);
    if (!filePath.startsWith(root) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      missing.push(base);
      return;
    }
    found.push({ filename: base, path: filePath, size: fs.statSync(filePath).size });
  });
  return { found, missing };
}

function modificationDecisionFile(entaxi, entaxisDir, modification) {
  const mods = Array.isArray(entaxi && entaxi.modifications) ? entaxi.modifications : [];
  const index = mods.findIndex((item) => item && modification && item.modificationId === modification.modificationId);
  const mod = index >= 0 ? mods[index] : modification;
  const base = path.basename(String(core.decisionFileNames({ entaxiPDFs: [], entaxiPDF: mod && mod.modificationPDF })[0] || ''));
  if (!base || base === '.' || base === '..') return { found: null, missing: true };
  const folderName = /^ΤΡΟΠ_\d+$/.test(String(mod && mod.filesDirName || ''))
    ? String(mod.filesDirName)
    : `ΤΡΟΠ_${index >= 0 ? index + 1 : 1}`;
  const modificationsRoot = path.resolve(entaxisDir, String(entaxi.entaxiId || ''), 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ');
  const folder = path.resolve(modificationsRoot, folderName);
  const root = folder.endsWith(path.sep) ? folder : folder + path.sep;
  const filePath = path.resolve(folder, base);
  if (!folder.startsWith(modificationsRoot + path.sep) || !filePath.startsWith(root) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return { found: null, missing: true };
  }
  return { found: { filename: base, path: filePath, size: fs.statSync(filePath).size }, missing: false };
}

function appendDispatch(entaxisDir, entaxiId, entry) {
  const jsonPath = path.join(entaxisDir, entaxiId, 'data.json');
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const prev = Array.isArray(data.mailDispatches) ? data.mailDispatches : [];
  data.mailDispatches = prev.concat([entry]).slice(-30);
  safeWriteJSON(jsonPath, data);
  return data.mailDispatches;
}

function modificationOverviewRows(rows, entaxi) {
  const initial = entaxiCatalog.getEntaxiCurrentTotal(entaxi, { upToIndexInclusive: -1 });
  const current = entaxiCatalog.getEntaxiCurrentTotal(entaxi);
  const money = (value) => `${entaxiCatalog.formatEntaxiAmount(value)} €`;
  const next = (rows || []).map((pair) => (pair[0] === 'Ποσό' ? ['Αρχικό ποσό', money(initial)] : pair));
  if (Math.abs(current - initial) <= 0.001) return next;
  const at = next.findIndex((pair) => pair[0] === 'Αρχικό ποσό');
  const row = ['Τρέχον ποσό', money(current)];
  if (at < 0) return [row].concat(next);
  return next.slice(0, at + 1).concat([row], next.slice(at + 1));
}

function modificationAmountLabels(entaxi, modification) {
  if (!modification || !modification.changeAmount || !String(modification.amount || '').trim()) return {};
  const mods = Array.isArray(entaxi && entaxi.modifications) ? entaxi.modifications : [];
  const index = mods.findIndex((item) => item && item.modificationId === modification.modificationId);
  const previous = entaxiCatalog.getEntaxiCurrentTotal(entaxi, { upToIndexInclusive: index - 1 });
  const next = entaxiCatalog.getEntaxiCurrentTotal(entaxi, {
    upToIndexInclusive: index >= 0 ? index : mods.length - 1
  });
  const delta = next - previous;
  const money = (value) => `${entaxiCatalog.formatEntaxiAmount(value)} €`;
  const signed = delta > 0 ? `+${money(delta)}` : money(delta);
  return { previous: money(previous), next: money(next), delta: signed };
}

async function sendEntaxiMail({
  dataDir,
  entaxisDir,
  emailConfig,
  entaxi,
  users,
  recordedBy,
  prosklisiTitle,
  reportBuffer,
  recipient,
  setAsDefault,
  actor,
  modification,
  changeText
}) {
  const replyLabel = modification ? 'την τροποποίηση' : 'την ένταξη';
  const excerpt = String(changeText || '').trim().slice(0, 6000);
  if (modification && !excerpt) {
    return { success: false, error: 'Γράψτε τι αλλάζει σε αυτή την τροποποίηση.' };
  }
  const reply = core.evaluateReplyTarget(recordedBy, replyLabel);
  if (!reply.ok) return { success: false, error: reply.error };
  const to = core.evaluateRecipients({ ...recipient, users });
  if (!to.ok) return { success: false, error: to.error };
  if (!reportBuffer || !reportBuffer.length) {
    return { success: false, error: 'Δεν δημιουργήθηκε η αναφορά της ένταξης.' };
  }
  const files = decisionFiles(entaxi, entaxisDir);
  const modFile = modification ? modificationDecisionFile(entaxi, entaxisDir, modification) : null;
  const sizes = files.found.map((file) => file.size).concat([reportBuffer.length]);
  if (modFile && modFile.found) sizes.push(modFile.found.size);
  const limit = core.totalWithinLimit(sizes);
  if (!limit.ok) {
    return { success: false, error: 'Τα αρχεία είναι πολλά για ένα email. Μικρύνετέ τα και στείλτε ξανά.' };
  }
  const appName = emailService.getAppDisplayName(emailConfig);
  const rows = core.basicRows(
    entaxi,
    prosklisiTitle,
    entaxiCatalog.formatEntaxiProjectTitles(entaxi)
  );
  const shownRows = modification ? modificationOverviewRows(rows, entaxi) : rows;
  const html = modification
    ? buildModificationMailHtml({
      appName,
      senderName: reply.name,
      rows: shownRows,
      modificationRows: core.modificationRows(modification, modificationAmountLabels(entaxi, modification)),
      missingDecision: files.found.length === 0,
      missingModification: !modFile || !modFile.found,
      missingNames: files.missing,
      changeText: excerpt
    })
    : buildEntaxiMailHtml({
      appName,
      senderName: reply.name,
      rows: shownRows,
      missingDecision: files.found.length === 0,
      missingNames: files.missing
    });
  const subjectPrefix = modification ? 'Τροποποίηση ένταξης' : 'Νέα ένταξη';
  const subject = `${appName} · ${subjectPrefix} · ${String(entaxi.subject || '').trim()}`.slice(0, 180);
  const reportName = 'Αναφορά ένταξης.pdf';
  const reportPath = path.join(os.tmpdir(), `ergohub-entaxi-${Date.now()}.pdf`);
  fs.writeFileSync(reportPath, reportBuffer);
  const attachments = files.found.map((file) => ({ filename: file.filename, path: file.path }));
  if (modFile && modFile.found) {
    const taken = files.found.some((file) => file.filename === modFile.found.filename);
    attachments.push({
      filename: taken ? `Τροποποίηση - ${modFile.found.filename}` : modFile.found.filename,
      path: modFile.found.path
    });
  }
  attachments.push({ filename: reportName, path: reportPath });
  const logo = emailService.buildLogoAttachment();
  if (logo) attachments.push(logo);
  try {
    if (!isE2EProcess()) {
      if (!emailService.isConfigured(emailConfig)) {
        return { success: false, error: 'Το email της εφαρμογής δεν έχει ρυθμιστεί.' };
      }
      const transporter = emailService.createTransporter(emailConfig);
      const fromAddress = `"${reply.name.replace(/"/g, '')} μέσω ${appName}" <${emailService.getGmailAuth(emailConfig).user}>`;
      await transporter.sendMail({
        from: fromAddress,
        to: to.email,
        replyTo: reply.email,
        subject,
        html,
        attachments
      });
    } else {
      captureE2EMail({ to: to.email, subject, html, replyTo: reply.email });
    }
  } catch (error) {
    return { success: false, error: error.message || 'Η αποστολή δεν ολοκληρώθηκε.' };
  } finally {
    try { fs.unlinkSync(reportPath); } catch { /* ignore */ }
  }
  const entry = core.dispatchEntry({
    at: new Date().toISOString(),
    to: to.email,
    toLabel: to.label,
    byUsername: actor && actor.username,
    byName: actor && (actor.fullName || actor.username),
    kind: modification ? 'modification' : 'entaxi',
    modificationId: modification && modification.modificationId
  });
  const mailDispatches = appendDispatch(entaxisDir, entaxi.entaxiId, entry);
  if (setAsDefault) {
    saveDefault(dataDir, {
      usernames: to.usernames || [],
      emails: to.emails || [],
      updatedAt: entry.at,
      updatedBy: entry.byUsername
    });
  }
  return {
    success: true,
    dispatch: entry,
    mailDispatches,
    missingDecision: files.missing,
    missingModification: modification ? !(modFile && modFile.found) : false,
    attached: attachments
      .filter((file) => file.filename !== 'ergohub-logo.png')
      .map((file) => file.filename)
  };
}

module.exports = {
  loadDefault,
  saveDefault,
  sendEntaxiMail,
  buildEntaxiMailHtml
};
