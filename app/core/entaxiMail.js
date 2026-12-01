/**
 * Αποστολή ένταξης: παραλήπτης, βασικά στοιχεία, προεπιλογή γραφείου.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof root === 'object' && root) root.ErgoHubEntaxiMail = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_TOTAL_BYTES = 20 * 1024 * 1024;

  function text(value) {
    return String(value || '').trim();
  }

  function normalizeEmail(value) {
    return text(value).toLowerCase();
  }

  function isEmail(value) {
    var email = normalizeEmail(value);
    return email.indexOf('@') > 0 && email.indexOf(' ') === -1 && email.length <= 180;
  }

  function activeUsers(users) {
    return (users || []).filter(function (user) {
      return user && user.active !== false && user.approved !== false && text(user.username);
    });
  }

  function findUser(users, username) {
    var key = text(username).toLowerCase();
    if (!key) return null;
    var found = null;
    activeUsers(users).forEach(function (user) {
      if (!found && text(user.username).toLowerCase() === key) found = user;
    });
    return found;
  }

  function personLabel(user) {
    if (!user) return '';
    return text(user.fullName) || text(user.username);
  }

  function evaluateRecipient(input) {
    var opts = input || {};
    var kind = opts.kind === 'email' ? 'email' : 'user';
    if (kind === 'email') {
      var typed = normalizeEmail(opts.email);
      if (!isEmail(typed)) return { ok: false, error: 'Γράψτε ένα έγκυρο email.' };
      return { ok: true, kind: 'email', email: typed, label: typed, username: '' };
    }
    var user = findUser(opts.users, opts.username);
    if (!user) return { ok: false, error: 'Διαλέξτε χρήστη της εφαρμογής.' };
    var email = normalizeEmail(user.email);
    if (!isEmail(email)) {
      return { ok: false, error: (personLabel(user) || 'Ο χρήστης') + ' δεν έχει email στον λογαριασμό του.' };
    }
    return { ok: true, kind: 'user', email: email, label: personLabel(user), username: user.username };
  }

  function evaluateReplyTarget(user, label) {
    var who = label || 'την ένταξη';
    if (!user) return { ok: false, error: 'Δεν βρέθηκε ποιος κατέγραψε ' + who + '.' };
    var email = normalizeEmail(user.email);
    if (!isEmail(email)) {
      return {
        ok: false,
        error: (personLabel(user) || ('Όποιος κατέγραψε ' + who)) + ' δεν έχει email. Η απάντηση δεν έχει πού να πάει.'
      };
    }
    return { ok: true, email: email, name: personLabel(user), username: user.username };
  }

  function formatDate(value) {
    var raw = text(value);
    var match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return raw;
    return match[3] + '/' + match[2] + '/' + match[1];
  }

  function fileBaseName(item) {
    var name = '';
    if (typeof item === 'string') name = item.trim();
    else if (item && typeof item === 'object') name = text(item.fileName || item.name);
    return name.replace(/^.*[/\\]/, '');
  }

  function decisionFileNames(entaxi) {
    var row = entaxi || {};
    var list = Array.isArray(row.entaxiPDFs) && row.entaxiPDFs.length
      ? row.entaxiPDFs
      : (row.entaxiPDF ? [row.entaxiPDF] : []);
    var names = [];
    var seen = Object.create(null);
    list.forEach(function (item) {
      var name = fileBaseName(item);
      var key = name.toLowerCase();
      if (!name || seen[key]) return;
      seen[key] = true;
      names.push(name);
    });
    return names;
  }

  function basicRows(entaxi, prosklisiTitle, projectTitle) {
    var row = entaxi || {};
    var ada = text(row.diavgeiaAda)
      || text(row.diavgeiaMeta && row.diavgeiaMeta.ada)
      || text(row.diavgeiaDocument && row.diavgeiaDocument.ada);
    var pairs = [
      ['Θέμα', text(row.subject)],
      ['Ημερομηνία εγγράφου', formatDate(row.documentDate)],
      ['Φορέας', text(row.fundingAuthority)],
      ['Ποσό', text(row.initialAmount)],
      ['Έργο', text(projectTitle) || text(row.projectTitle)],
      ['Πρόσκληση', text(prosklisiTitle)],
      ['ΟΠΣ', text(row.opsCode)],
      ['ΑΔΑ', ada],
      ['Δικαιούχος', text(row.beneficiary)]
    ];
    return pairs.filter(function (pair) { return pair[1]; });
  }

  function describeDefault(record, users) {
    if (!record || (record.kind !== 'user' && record.kind !== 'email')) {
      return { kind: '', username: '', email: '', label: '', problem: '' };
    }
    if (record.kind === 'email') {
      var email = normalizeEmail(record.email);
      if (!isEmail(email)) return { kind: 'email', username: '', email: '', label: '', problem: 'Ο προεπιλεγμένος email δεν είναι έγκυρος.' };
      return { kind: 'email', username: '', email: email, label: email, problem: '' };
    }
    var user = findUser(users, record.username);
    if (!user) {
      return { kind: 'user', username: text(record.username), email: '', label: '', problem: 'Ο προεπιλεγμένος χρήστης δεν είναι πια διαθέσιμος.' };
    }
    var userEmail = normalizeEmail(user.email);
    if (!isEmail(userEmail)) {
      return {
        kind: 'user',
        username: user.username,
        email: '',
        label: personLabel(user),
        problem: personLabel(user) + ' δεν έχει πλέον email.'
      };
    }
    return { kind: 'user', username: user.username, email: userEmail, label: personLabel(user), problem: '' };
  }

  function findAnyUser(users, username) {
    var key = text(username).toLowerCase();
    if (!key) return null;
    var found = null;
    (users || []).forEach(function (user) {
      if (!found && user && text(user.username).toLowerCase() === key) found = user;
    });
    return found;
  }

  function resolveReplyUser(stored, actor, users, label) {
    var who = label || 'την ένταξη';
    var storedName = text(stored && stored.username);
    if (storedName) {
      var user = findAnyUser(users, storedName);
      if (!user) {
        return {
          ok: false,
          error: 'Όποιος κατέγραψε ' + who + ' δεν βρίσκεται πια στους χρήστες. Η απάντηση δεν έχει πού να πάει.'
        };
      }
      var reply = evaluateReplyTarget(user, who);
      if (!reply.ok) return reply;
      return { ok: true, user: user, stamp: false };
    }
    if (!actor) return { ok: false, error: 'Δεν βρέθηκε ποιος κατέγραψε ' + who + '.' };
    var actorReply = evaluateReplyTarget(actor, who);
    if (!actorReply.ok) return actorReply;
    return { ok: true, user: actor, stamp: true };
  }

  function modificationRows(mod, amounts) {
    var row = mod || {};
    var money = amounts || {};
    var ada = text(row.diavgeiaAda)
      || text(row.diavgeiaMeta && row.diavgeiaMeta.ada)
      || text(row.diavgeiaDocument && row.diavgeiaDocument.ada);
    var pairs = [
      ['Ημερομηνία', formatDate(row.date || row.documentDate)],
      ['Ποσό πριν', text(money.previous)],
      ['Νέο ποσό', text(money.next)],
      ['Μεταβολή', text(money.delta)],
      ['Νέα προθεσμία ΝοΔε', formatDate(row.legalCommitmentDeadline)],
      ['Νέα λήξη πράξης', formatDate(row.endDate)],
      ['ΑΔΑ', ada]
    ];
    return pairs.filter(function (pair) { return pair[1]; });
  }

  function dispatchEntry(input) {
    var opts = input || {};
    return {
      at: text(opts.at),
      to: normalizeEmail(opts.to),
      toLabel: text(opts.toLabel) || normalizeEmail(opts.to),
      byUsername: text(opts.byUsername),
      byName: text(opts.byName),
      kind: opts.kind === 'modification' ? 'modification' : 'entaxi',
      modificationId: text(opts.modificationId)
    };
  }

  function totalWithinLimit(sizes) {
    var total = 0;
    (sizes || []).forEach(function (size) { total += Number(size) || 0; });
    return { ok: total <= MAX_TOTAL_BYTES, total: total, limit: MAX_TOTAL_BYTES };
  }

  return {
    MAX_TOTAL_BYTES: MAX_TOTAL_BYTES,
    normalizeEmail: normalizeEmail,
    isEmail: isEmail,
    personLabel: personLabel,
    findUser: findUser,
    evaluateRecipient: evaluateRecipient,
    evaluateReplyTarget: evaluateReplyTarget,
    resolveReplyUser: resolveReplyUser,
    basicRows: basicRows,
    decisionFileNames: decisionFileNames,
    modificationRows: modificationRows,
    describeDefault: describeDefault,
    dispatchEntry: dispatchEntry,
    totalWithinLimit: totalWithinLimit
  };
});
