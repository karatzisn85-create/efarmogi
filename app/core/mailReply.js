/**
 * Ταίριασμα απάντησης email με μία εκκρεμότητα ή έναν χώρο εργασίας.
 * Το σημάδι μπορεί να είναι στο θέμα ή μέσα στο μήνυμα. Το νήμα (In-Reply-To) είναι εφεδρικό.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (typeof root === 'object' && root) {
    root.ErgoHubMailReply = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MARKER_RE = /\[EH-([pw])-([a-f0-9]{8,16})\]/i;
  var CONVERSATION_CODE_RE = /κωδικ[οό]ς συνομιλ[ιί]ας:\s*([a-f0-9]{8,16})/i;
  var BLOCKED_EXT = {
    exe: true, bat: true, cmd: true, com: true, scr: true, ps1: true, vbs: true,
    js: true, jse: true, msi: true, dll: true, hta: true, cpl: true, jar: true
  };

  function normalizeEmail(value) {
    return String(value || '').trim().toLowerCase();
  }

  function extractMailMarker(text) {
    var source = String(text || '');
    var match = source.match(MARKER_RE);
    if (match) return { kind: match[1].toLowerCase(), token: match[2].toLowerCase() };
    var plain = source.match(CONVERSATION_CODE_RE);
    if (!plain) return null;
    return { kind: 'p', token: plain[1].toLowerCase() };
  }

  function stripConversationCode(text) {
    return String(text || '')
      .replace(MARKER_RE, '')
      .replace(/κωδικ[οό]ς συνομιλ[ιί]ας:\s*[a-f0-9]{8,16}/ig, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function appendMailMarker(subject, token, kind) {
    var base = String(subject || '').trim();
    var t = String(token || '').trim().toLowerCase();
    if (!t) return base;
    var k = kind === 'p' ? 'p' : 'w';
    var marker = '[EH-' + k + '-' + t + ']';
    if (base.toLowerCase().indexOf(marker.toLowerCase()) !== -1) return base;
    return (base ? base + ' ' : '') + marker;
  }

  function stripQuotedReply(text) {
    var raw = String(text || '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').trim();
    if (!raw) return '';
    var lines = raw.split('\n');
    var kept = [];
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      var trimmed = line.trim();
      if (/^>/.test(trimmed)) break;
      if (/^On .+wrote:\s*$/i.test(trimmed)) break;
      if (/^Στις .+έγραψε:\s*$/i.test(trimmed)) break;
      if (/^-{2,}\s*Original Message\s*-{2,}/i.test(trimmed)) break;
      if (/^_{8,}$/.test(trimmed)) break;
      if (/^Από:\s.+/i.test(trimmed) && i > 0) break;
      if (/^From:\s.+/i.test(trimmed) && i > 0) break;
      if (/^-----/.test(trimmed)) break;
      kept.push(line);
    }
    return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function htmlToText(html) {
    return String(html || '')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function collectReferenceIds(parsed) {
    var ids = [];
    var push = function (value) {
      var v = String(value || '').trim();
      if (!v) return;
      if (ids.indexOf(v) === -1) ids.push(v);
    };
    if (!parsed) return ids;
    push(parsed.inReplyTo);
    var refs = parsed.references;
    if (Array.isArray(refs)) refs.forEach(push);
    else if (typeof refs === 'string') refs.split(/\s+/).forEach(push);
    return ids;
  }

  function senderIsAllowed(fromEmail, allowedEmails) {
    var from = normalizeEmail(fromEmail);
    if (!from || from.indexOf('@') === -1) return false;
    return (allowedEmails || []).some(function (email) {
      return normalizeEmail(email) === from;
    });
  }

  function isOwnMailbox(fromEmail, mailboxUser) {
    return normalizeEmail(fromEmail) !== '' && normalizeEmail(fromEmail) === normalizeEmail(mailboxUser);
  }

  function extensionOf(name) {
    var base = String(name || '').split(/[/\\]/).pop();
    var dot = base.lastIndexOf('.');
    if (dot < 0) return '';
    return base.slice(dot + 1).toLowerCase();
  }

  function attachmentAllowed(name, byteLength, limits) {
    var opts = limits || {};
    var maxBytes = opts.maxBytes || (15 * 1024 * 1024);
    var ext = extensionOf(name);
    if (!ext || BLOCKED_EXT[ext]) return false;
    if (!Number.isFinite(byteLength) || byteLength < 0 || byteLength > maxBytes) return false;
    return true;
  }

  return {
    extractMailMarker: extractMailMarker,
    stripConversationCode: stripConversationCode,
    appendMailMarker: appendMailMarker,
    stripQuotedReply: stripQuotedReply,
    htmlToText: htmlToText,
    collectReferenceIds: collectReferenceIds,
    senderIsAllowed: senderIsAllowed,
    isOwnMailbox: isOwnMailbox,
    attachmentAllowed: attachmentAllowed,
    normalizeEmail: normalizeEmail
  };
});
