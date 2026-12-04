/**
 * Εκκρεμότητες: ποιος βλέπει τι, σειρά λίστας, προθεσμία.
 * Καθαρή λογική — χωρίς αρχεία και χωρίς ρόλο που στέλνει η οθόνη ως αυθεντία.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (typeof root === 'object' && root) {
    root.ErgoHubPendingItems = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function sameUser(a, b) {
    return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  }

  function isManagerRole(role) {
    var r = String(role || '').toUpperCase();
    return r === 'ADMIN' || r === 'SUPERADMIN';
  }

  function isActiveUser(user) {
    return !!(user && user.active !== false && user.approved !== false && user.username);
  }

  function canCreatePending(user) {
    return isActiveUser(user);
  }

  function isParticipant(item, username) {
    return (item && item.participants || []).some(function (p) { return sameUser(p, username); });
  }

  function canSeePending(item, user) {
    if (!item || !isActiveUser(user)) return false;
    if (isManagerRole(user.role)) return true;
    if (sameUser(item.createdBy, user.username)) return true;
    return isParticipant(item, user.username);
  }

  function canManagePending(item, user) {
    if (!item || !isActiveUser(user)) return false;
    if (isManagerRole(user.role)) return true;
    return sameUser(item.createdBy, user.username);
  }

  function canCommentPending(item, user) {
    if (!item || item.status === 'done') return false;
    return canSeePending(item, user);
  }

  function startOfDay(date) {
    var d = date instanceof Date ? new Date(date.getTime()) : new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function dueDateValue(item) {
    var raw = String(item && item.dueDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
    var d = new Date(raw + 'T23:59:00');
    if (isNaN(d.getTime())) return null;
    return d;
  }

  function daysUntilDue(item, now) {
    var due = dueDateValue(item);
    if (!due) return null;
    var today = startOfDay(now || new Date());
    var dueDay = startOfDay(due);
    return Math.round((dueDay.getTime() - today.getTime()) / 86400000);
  }

  function isOverdue(item, now) {
    if (!item || item.status === 'done') return false;
    var days = daysUntilDue(item, now);
    return days != null && days < 0;
  }

  function deadlineChip(item, now) {
    if (!item || !item.dueDate) return { tone: 'none', label: 'Χωρίς προθεσμία' };
    if (item.status === 'done') return { tone: 'done', label: 'Ολοκληρώθηκε' };
    var days = daysUntilDue(item, now);
    if (days == null) return { tone: 'none', label: 'Χωρίς προθεσμία' };
    if (days < 0) return { tone: 'overdue', label: 'Έληξε' };
    if (days === 0) return { tone: 'soon', label: 'Λήγει σήμερα' };
    if (days === 1) return { tone: 'soon', label: 'Λήγει αύριο' };
    if (days <= 7) return { tone: 'soon', label: 'Σε ' + days + ' ημέρες' };
    return { tone: 'ok', label: 'Σε ' + days + ' ημέρες' };
  }

  function matchesFilter(item, filter, now) {
    var key = filter || 'open';
    var open = item && item.status !== 'done';
    if (key === 'done') return !open;
    if (!open) return false;
    if (key === 'overdue') return isOverdue(item, now);
    if (key === 'withDue') return !!dueDateValue(item);
    if (key === 'withoutDue') return !dueDateValue(item);
    return true;
  }

  function foldSearchText(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ά/g, 'α')
      .replace(/έ/g, 'ε')
      .replace(/ή/g, 'η')
      .replace(/ί/g, 'ι')
      .replace(/ό/g, 'ο')
      .replace(/ύ/g, 'υ')
      .replace(/ώ/g, 'ω')
      .replace(/ΐ/g, 'ι')
      .replace(/ΰ/g, 'υ');
  }

  function matchesSearch(item, search) {
    var q = foldSearchText(String(search || '').trim());
    if (!q) return true;
    var comments = (item && item.comments || []).map(function (c) { return c && c.text; });
    var fileNames = (item && item.files || []).map(function (file) { return file && file.name; });
    (item && item.comments || []).forEach(function (comment) {
      (comment && comment.files || []).forEach(function (file) {
        if (file && file.name) fileNames.push(file.name);
      });
    });
    var blob = foldSearchText([
      item && item.title,
      item && item.note,
      item && item.createdBy,
      item && item.creatorName
    ].concat(item && item.participants || []).concat(item && item.participantNames || []).concat(
      (item && item.externalRecipients || []).map(function (row) {
        return [row && row.name, row && row.email].filter(Boolean).join(' ');
      })
    ).concat(comments).concat(fileNames).join(' '));
    return blob.indexOf(q) !== -1;
  }

  function mailThread(item) {
    var rows = [];
    (item && item.comments || []).forEach(function (comment) {
      if (!comment) return;
      rows.push({
        at: comment.createdAt || '',
        author: comment.author || '',
        authorName: comment.authorName || '',
        text: comment.text || '',
        via: comment.via === 'email' ? 'email' : 'app',
        files: (comment.files || []).map(function (file) { return file && file.name; }).filter(Boolean)
      });
    });
    (item && item.files || []).forEach(function (file) {
      if (!file || file.commentId) return;
      rows.push({
        at: file.uploadedAt || '',
        author: file.uploadedBy || '',
        text: '',
        via: 'file',
        files: [file.name].filter(Boolean)
      });
    });
    rows.sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
    return rows;
  }

  function namesWithoutEmail(participants, colleagues) {
    var wanted = {};
    (participants || []).forEach(function (name) {
      wanted[String(name || '').trim().toLowerCase()] = true;
    });
    var names = [];
    (colleagues || []).forEach(function (person) {
      if (!person || person.hasEmail) return;
      var key = String(person.username || '').trim().toLowerCase();
      if (!wanted[key]) return;
      names.push(person.fullName || person.username);
    });
    return names;
  }

  function sortRank(item, now) {
    if (!item || item.status === 'done') return 3;
    if (isOverdue(item, now)) return 0;
    if (dueDateValue(item)) return 1;
    return 2;
  }

  function sortPendingItems(items, now) {
    var clock = now || new Date();
    return (items || []).slice().sort(function (a, b) {
      var ra = sortRank(a, clock);
      var rb = sortRank(b, clock);
      if (ra !== rb) return ra - rb;
      if (ra === 0 || ra === 1) {
        var da = String(a.dueDate || '');
        var db = String(b.dueDate || '');
        if (da !== db) return da < db ? -1 : 1;
      }
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }

  function filterPendingItems(items, options) {
    var opts = options || {};
    var now = opts.now || new Date();
    var list = (items || []).filter(function (item) {
      return matchesFilter(item, opts.filter, now) && matchesSearch(item, opts.search);
    });
    return sortPendingItems(list, now);
  }

  return {
    sameUser: sameUser,
    isManagerRole: isManagerRole,
    canCreatePending: canCreatePending,
    canSeePending: canSeePending,
    canManagePending: canManagePending,
    canCommentPending: canCommentPending,
    daysUntilDue: daysUntilDue,
    isOverdue: isOverdue,
    deadlineChip: deadlineChip,
    matchesFilter: matchesFilter,
    foldSearchText: foldSearchText,
    namesWithoutEmail: namesWithoutEmail,
    mailThread: mailThread,
    sortPendingItems: sortPendingItems,
    filterPendingItems: filterPendingItems
  };
});
