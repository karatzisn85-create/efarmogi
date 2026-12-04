/**
 * Διαβάζει τα νέα εισερχόμενα του Gmail που ήδη στέλνει η εφαρμογή.
 * Μια απάντηση μπαίνει στη συνομιλία μόνο αν έχει το σημάδι της υπόθεσης
 * και ο αποστολέας είναι συνάδελφος που συμμετέχει.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { isE2EProcess } = require('./e2eMode');
const { loadEmailConfig, isConfigured, getGmailAuth } = require('./taskAssignmentEmailService');
const mailReply = require('../app/core/mailReply');

const STATE_FILE = 'inbound-mail-cursor.json';
const POLL_MS = 3 * 60 * 1000;
const MAX_ATTACHMENTS = 8;

function statePath(dataDir) {
  return path.join(dataDir, 'config', STATE_FILE);
}

function loadState(dataDir) {
  try {
    return JSON.parse(fs.readFileSync(statePath(dataDir), 'utf8'));
  } catch {
    return null;
  }
}

function saveState(dataDir, state) {
  const fp = statePath(dataDir);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  const { safeWriteJSON } = require('./safeWrite');
  safeWriteJSON(fp, state);
}

function addressOf(from) {
  if (!from) return '';
  if (typeof from === 'string') {
    const match = from.match(/<([^>]+)>/);
    return (match ? match[1] : from).trim();
  }
  if (from.address) return String(from.address).trim();
  const first = Array.isArray(from.value) ? from.value[0] : null;
  return first && first.address ? String(first.address).trim() : '';
}

function rememberSeen(state, messageId) {
  if (!messageId) return;
  const seen = Array.isArray(state.seen) ? state.seen : [];
  if (!seen.includes(messageId)) seen.push(messageId);
  state.seen = seen.slice(-400);
}

/** Άδεια λίστα σημαίνει ότι δεν υπάρχουν μηνύματα. Αποτυχία δεν είναι άδεια λίστα. */
function interpretSearchResult(found, threw) {
  if (threw || !Array.isArray(found)) return { ok: false, uids: [] };
  return { ok: true, uids: found };
}

function createInboundReplyPoller(deps) {
  const {
    getDataDir,
    getPendingService,
    getTaskService,
    onPendingReply,
    onTaskReply
  } = deps;

  let timer = null;
  let kickTimer = null;
  let running = false;
  let stopped = false;

  async function handleParsed(parsed, mailboxUser) {
    const messageId = String(parsed.messageId || '').trim();
    const from = addressOf(parsed.from);
    if (mailReply.isOwnMailbox(from, mailboxUser)) return { skipped: 'own' };
    const marker = mailReply.extractMailMarker([
      parsed.subject || '',
      parsed.text || '',
      mailReply.htmlToText(parsed.html || '')
    ].join('\n'));
    const referencedIds = mailReply.collectReferenceIds(parsed);
    if (!marker && !referencedIds.length) return { skipped: 'no-marker' };

    const pendingSvc = getPendingService();
    const taskSvc = getTaskService();
    const kind = marker ? marker.kind : '';
    const token = marker ? marker.token : '';

    let target = null;
    let route = '';
    if (kind === 'p' && pendingSvc) {
      target = pendingSvc.findForInbound({ token, referencedIds });
      route = target ? 'pending' : '';
    } else if (kind === 'w' && taskSvc) {
      target = taskSvc.findForInbound({ token, referencedIds });
      route = target ? 'task' : '';
    }
    if (!target && pendingSvc) {
      const found = pendingSvc.findForInbound({ token: kind === 'p' ? token : '', referencedIds });
      if (found) {
        target = found;
        route = 'pending';
      }
    }
    if (!target && taskSvc) {
      const found = taskSvc.findForInbound({ token: kind === 'w' ? token : '', referencedIds });
      if (found) {
        target = found;
        route = 'task';
      }
    }
    if (!target) return { skipped: 'unknown' };

    const allowed = route === 'pending'
      ? pendingSvc.allowedReplyEmails(target)
      : taskSvc.allowedReplyEmails(target);
    if (!mailReply.senderIsAllowed(from, allowed)) return { skipped: 'sender' };

    const users = route === 'pending'
      ? pendingSvc && deps.loadUsers ? deps.loadUsers() : []
      : deps.loadUsers ? deps.loadUsers() : [];
    const author = (users || []).find((u) => mailReply.normalizeEmail(u.email) === mailReply.normalizeEmail(from));
    const externalAuthor = route === 'pending'
      ? (target.externalRecipients || []).find((row) => mailReply.normalizeEmail(row && row.email) === mailReply.normalizeEmail(from))
      : null;
    if (!author && !externalAuthor) return { skipped: 'sender' };

    const plain = mailReply.stripConversationCode(
      mailReply.stripQuotedReply(parsed.text || mailReply.htmlToText(parsed.html || ''))
    );
    const tempFiles = [];
    const attachments = Array.isArray(parsed.attachments) ? parsed.attachments : [];
    for (const att of attachments) {
      if (tempFiles.length >= MAX_ATTACHMENTS) break;
      if (att.contentDisposition === 'inline' && !att.filename) continue;
      const name = att.filename || 'synimmeno';
      const buf = att.content;
      const size = Buffer.isBuffer(buf) ? buf.length : 0;
      if (!mailReply.attachmentAllowed(name, size)) continue;
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ergohub-reply-'));
      const dest = path.join(dir, String(name).replace(/[<>:"/\\|?*]/g, '_'));
      fs.writeFileSync(dest, buf);
      tempFiles.push(dest);
    }
    if (!plain && !tempFiles.length) return { skipped: 'empty' };

    const payload = {
      token: route === 'pending' ? (kind === 'p' ? token : target.mailToken) : (kind === 'w' ? token : target.mailToken),
      referencedIds,
      authorUsername: author ? author.username : '',
      replyEmail: from,
      text: plain,
      newFiles: tempFiles,
      emailMessageId: messageId
    };
    const result = route === 'pending'
      ? pendingSvc.appendEmailReply(payload)
      : taskSvc.appendEmailReply(payload);
    tempFiles.forEach((fp) => {
      try { fs.rmSync(path.dirname(fp), { recursive: true, force: true }); } catch { /* ignore */ }
    });
    if (!result || !result.success) return { skipped: result && result.error ? result.error : 'save' };
    if (result.duplicate) return { skipped: 'duplicate' };
    if (route === 'pending' && typeof onPendingReply === 'function') {
      onPendingReply({
        itemId: target.id,
        authorUsername: author ? author.username : '',
        authorEmail: from,
        commentId: result.commentId,
        title: target.title,
        authorName: result.authorName || (author && (author.fullName || author.username)) || (externalAuthor && externalAuthor.name) || from
      });
    }
    if (route === 'task' && typeof onTaskReply === 'function') {
      onTaskReply({ taskId: target.id, title: target.title, authorName: result.authorName || author.fullName || author.username });
    }
    return { ingested: route };
  }

  async function pollOnce() {
    if (running || stopped) return;
    const dataDir = getDataDir();
    if (!dataDir || isE2EProcess()) return;
    const emailConfig = loadEmailConfig(dataDir);
    if (!isConfigured(emailConfig)) return;
    const auth = getGmailAuth(emailConfig);
    if (!auth) return;

    let ImapFlow;
    let simpleParser;
    try {
      ImapFlow = require('imapflow').ImapFlow;
      simpleParser = require('mailparser').simpleParser;
    } catch (err) {
      console.warn('[inbound] Οι βιβλιοθήκες ανάγνωσης email δεν είναι διαθέσιμες:', err?.message || err);
      return;
    }

    running = true;
    const client = new ImapFlow({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: { user: auth.user, pass: auth.pass },
      logger: false,
      connectionTimeout: 20000,
      greetingTimeout: 20000
    });
    let lock = null;
    try {
      await client.connect();
      lock = await client.getMailboxLock('INBOX');
      const box = client.mailbox;
      const uidValidity = box && box.uidValidity != null ? String(box.uidValidity) : '';
      const uidNext = box && box.uidNext ? Number(box.uidNext) : 1;
      let state = loadState(dataDir);
      const fresh = !state || state.uidValidity !== uidValidity || !state.initialized;
      if (fresh) {
        state = { uidValidity, lastUid: 0, initialized: true, seen: [] };
      }
      let uids = [];
      if (fresh) {
        const since = new Date();
        since.setDate(since.getDate() - 21);
        let searchOk = false;
        try {
          const found = await client.search({ since });
          const parsed = interpretSearchResult(found, false);
          searchOk = parsed.ok;
          uids = parsed.uids;
        } catch {
          searchOk = false;
        }
        if (!searchOk) return;
        if (!uids.length) {
          state.lastUid = Math.max(0, uidNext - 1);
          saveState(dataDir, state);
          return;
        }
      } else {
        const fromUid = Number(state.lastUid || 0) + 1;
        if (fromUid >= uidNext) return;
        let searchOk = false;
        try {
          const found = await client.search({ uid: `${fromUid}:*` });
          const parsed = interpretSearchResult(found, false);
          searchOk = parsed.ok;
          uids = parsed.uids;
        } catch {
          searchOk = false;
        }
        if (!searchOk) return;
        if (!uids.length) {
          state.lastUid = Math.max(state.lastUid || 0, uidNext - 1);
          saveState(dataDir, state);
          return;
        }
      }
      uids.sort((a, b) => a - b);
      for (const uid of uids) {
        if (stopped) break;
        let msg = null;
        try {
          msg = await client.fetchOne(uid, { source: true }, { uid: true });
        } catch (err) {
          console.warn('[inbound] fetch failed:', err?.message || err);
          break;
        }
        if (!msg || !msg.source) break;
        let parsed = null;
        try {
          parsed = await simpleParser(msg.source);
        } catch {
          parsed = null;
        }
        if (!parsed) {
          state.lastUid = uid;
          continue;
        }
        const messageId = String(parsed.messageId || '').trim();
        if (messageId && (state.seen || []).includes(messageId)) {
          state.lastUid = uid;
          continue;
        }
        try {
          await handleParsed(parsed, auth.user);
        } catch (err) {
          console.warn('[inbound] reply skipped:', err?.message || err);
          break;
        }
        rememberSeen(state, messageId);
        state.lastUid = uid;
      }
      saveState(dataDir, state);
    } catch (err) {
      console.warn('[inbound] Δεν διαβάστηκαν τα εισερχόμενα:', err?.message || err);
    } finally {
      running = false;
      try { if (lock) lock.release(); } catch { /* ignore */ }
      try { await client.logout(); } catch { /* ignore */ }
    }
  }

  function start() {
    stopped = false;
    if (timer) return;
    kickTimer = setTimeout(() => { pollOnce(); }, 20000);
    timer = setInterval(() => { pollOnce(); }, POLL_MS);
  }

  function stop() {
    stopped = true;
    if (kickTimer) clearTimeout(kickTimer);
    if (timer) clearInterval(timer);
    kickTimer = null;
    timer = null;
  }

  return { start, stop, pollOnce };
}

module.exports = { createInboundReplyPoller, interpretSearchResult };
