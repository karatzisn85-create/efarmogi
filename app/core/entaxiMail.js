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

  function splitEmailParts(value) {
    return String(value || '').split(/[\s,;]+/).map(normalizeEmail).filter(Boolean);
  }

  function storedRecipients(record) {
    var row = record || {};
    if (Array.isArray(row.usernames) || Array.isArray(row.emails)) {
      return {
        usernames: (row.usernames || []).map(text).filter(Boolean),
        emails: (row.emails || []).map(text).filter(Boolean)
      };
    }
    if (row.kind === 'email') {
      return { usernames: [], emails: text(row.email) ? [text(row.email)] : [] };
    }
    if (row.kind === 'user' || text(row.username)) {
      return { usernames: text(row.username) ? [text(row.username)] : [], emails: [] };
    }
    return { usernames: [], emails: [] };
  }

  function collectRecipients(record, users) {
    var stored = storedRecipients(record);
    var recipients = [];
    var problems = [];
    var seen = Object.create(null);
    function push(row) {
      if (seen[row.email]) return;
      seen[row.email] = true;
      recipients.push(row);
    }
    stored.usernames.forEach(function (name) {
      var user = findUser(users, name);
      if (!user) {
        problems.push('Ο χρήστης δεν είναι πια διαθέσιμος.');
        return;
      }
      var email = normalizeEmail(user.email);
      if (!isEmail(email)) {
        problems.push((personLabel(user) || 'Ο χρήστης') + ' δεν έχει email στον λογαριασμό του.');
        return;
      }
      push({ kind: 'user', email: email, label: personLabel(user), username: user.username });
    });
    stored.emails.forEach(function (raw) {
      splitEmailParts(raw).forEach(function (email) {
        if (!isEmail(email)) {
          problems.push('Το email «' + email + '» δεν είναι έγκυρο.');
          return;
        }
        push({ kind: 'email', email: email, label: email, username: '' });
      });
    });
    return { recipients: recipients, problems: problems };
  }

  function packRecipients(collected) {
    var recipients = collected.recipients;
    var usernames = recipients.filter(function (row) { return row.kind === 'user'; }).map(function (row) { return row.username; });
    var emails = recipients.filter(function (row) { return row.kind === 'email'; }).map(function (row) { return row.email; });
    return {
      ok: true,
      recipients: recipients,
      usernames: usernames,
      emails: emails,
      email: recipients.map(function (row) { return row.email; }).join(', '),
      label: recipients.map(function (row) { return row.label; }).join(', '),
      kind: emails.length && !usernames.length ? 'email' : (usernames.length === 1 && !emails.length ? 'user' : ''),
      username: usernames[0] || ''
    };
  }

  function evaluateRecipients(input) {
    var opts = input || {};
    var collected = collectRecipients({
      usernames: opts.usernames,
      emails: opts.emails,
      kind: opts.kind,
      username: opts.username,
      email: opts.email
    }, opts.users);
    if (collected.problems.length) return { ok: false, error: collected.problems[0] };
    if (!collected.recipients.length) return { ok: false, error: 'Διαλέξτε τουλάχιστον έναν παραλήπτη.' };
    if (collected.recipients.length > 30) return { ok: false, error: 'Μέχρι 30 παραλήπτες σε μία αποστολή.' };
    return packRecipients(collected);
  }

  function evaluateRecipient(input) {
    var many = evaluateRecipients(input);
    if (!many.ok) return many;
    var first = many.recipients[0];
    return {
      ok: true,
      kind: first.kind,
      email: first.email,
      label: first.label,
      username: first.username || ''
    };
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
    var stored = storedRecipients(record);
    if (!stored.usernames.length && !stored.emails.length) {
      return { kind: '', username: '', email: '', label: '', problem: '', usernames: [], emails: [] };
    }
    var collected = collectRecipients(stored, users);
    var packed = packRecipients({ recipients: collected.recipients, problems: [] });
    var problem = collected.problems.join(' ');
    if (stored.usernames.length === 1 && !collected.recipients.some(function (row) { return row.kind === 'user'; })) {
      problem = problem || 'Ο προεπιλεγμένος χρήστης δεν είναι πια διαθέσιμος.';
    }
    return {
      kind: packed.kind,
      username: packed.username,
      email: packed.emails.length === 1 && !packed.usernames.length ? packed.emails[0] : '',
      label: packed.label,
      problem: problem,
      usernames: packed.usernames,
      emails: packed.emails
    };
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
    evaluateRecipients: evaluateRecipients,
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
