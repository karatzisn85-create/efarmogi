/**
 * Κατάλογος προσκλήσεων: ισχύουσα λήξη, καρτέλες, αναζήτηση,
 * υποχρεωτικά νέας πρόσκλησης και διαγραφή.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (typeof root === 'object' && root) {
    root.ErgoHubProsklisiCatalog = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function calendarApi() {
    try {
      if (typeof require === 'function') return require('./calendarDeadlines');
    } catch (e) { /* harness */ }
    return (root && root.ErgoHubCalendarDeadlines) || {};
  }

  function cardApi() {
    try {
      if (typeof require === 'function') return require('./subprojectCard');
    } catch (e) { /* harness */ }
    return (root && root.ErgoHubSubprojectCard) || {};
  }

  var PROSKLISI_VIEW_TABS = {
    ACTIVE: 'active',
    EXPIRED: 'expired',
    SUBMITTED: 'submitted'
  };

  var PROSKLISI_STATUS_SUBMITTED = 'Υποβληθέν ΤΔΠ';
  var PROSKLISI_STATUS_OPTIONS = [
    'Υπό Ωρίμανση',
    'Υπό Υποβολή',
    PROSKLISI_STATUS_SUBMITTED
  ];

  function normalizeProsklisiStatus(status) {
    var s = String(status || '').trim();
    if (s === 'Υποβληθέν') return PROSKLISI_STATUS_SUBMITTED;
    return s;
  }

  function parseProsklisiDeadline(dateString) {
    return calendarApi().parseProsklisiDeadline(dateString);
  }

  function isUsableDeadlineValue(value) {
    if (value == null) return false;
    var s = String(value).trim();
    return !!s && s !== '-';
  }

  function toProsklisiDateInputValue(value) {
    if (!isUsableDeadlineValue(value)) return '';
    var raw = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    var parsed = parseProsklisiDeadline(value);
    if (parsed && !Number.isNaN(parsed.getTime())) {
      var y = parsed.getFullYear();
      var m = String(parsed.getMonth() + 1).padStart(2, '0');
      var d = String(parsed.getDate()).padStart(2, '0');
      return y + '-' + m + '-' + d;
    }
    return '';
  }

  function resolveProsklisiModificationFormValue(modification, field, invitation) {
    var sources = [
      modification && modification.modifiedData ? modification.modifiedData[field] : undefined,
      modification && modification.changes && modification.changes[field]
        ? modification.changes[field].current
        : undefined,
      modification ? modification[field] : undefined,
      invitation ? invitation[field] : undefined
    ];
    for (var i = 0; i < sources.length; i += 1) {
      if (!isUsableDeadlineValue(sources[i])) continue;
      if (field === 'deadline' || field === 'modificationDocumentDate') {
        return toProsklisiDateInputValue(sources[i]) || String(sources[i]).trim();
      }
      return sources[i];
    }
    return '';
  }

  function resolveProsklisiModificationFormValues(modification, invitation) {
    var fields = ['title', 'axis', 'fundingSource', 'code', 'deadline', 'budgetRange', 'status'];
    var out = {};
    for (var i = 0; i < fields.length; i += 1) {
      out[fields[i]] = resolveProsklisiModificationFormValue(modification, fields[i], invitation);
    }
    out.status = normalizeProsklisiStatus(out.status) || 'Υπό Ωρίμανση';
    return out;
  }

  function sameProsklisiFormValue(field, left, right) {
    if (field === 'deadline' || field === 'modificationDocumentDate') {
      return toProsklisiDateInputValue(left) === toProsklisiDateInputValue(right);
    }
    if (field === 'status') {
      return normalizeProsklisiStatus(left) === normalizeProsklisiStatus(right);
    }
    return String(left || '') === String(right || '');
  }

  function formatProsklisiChangeValue(field, value, formatDateFn) {
    var raw = value == null ? '' : String(value).trim();
    if (!raw || raw === '-') return '(κενό)';
    if (field === 'deadline' || field === 'modificationDocumentDate') {
      if (typeof formatDateFn === 'function') {
        var formatted = formatDateFn(value);
        if (formatted != null && String(formatted).trim() && String(formatted).trim() !== '-') {
          return String(formatted);
        }
      }
      var input = toProsklisiDateInputValue(value);
      if (input && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
        return input.slice(8, 10) + '/' + input.slice(5, 7) + '/' + input.slice(0, 4);
      }
      return raw;
    }
    if (field === 'status') return normalizeProsklisiStatus(raw) || '(κενό)';
    return String(value);
  }

  function modificationTimeMs(mod) {
    var documentDate = mod && mod.modificationDocumentDate;
    if (documentDate) {
      var parsedDocument = parseProsklisiDeadline(documentDate);
      if (parsedDocument) return parsedDocument.getTime();
      var parsedDocumentFallback = Date.parse(documentDate);
      if (!Number.isNaN(parsedDocumentFallback)) return parsedDocumentFallback;
    }
    var candidates = [mod && mod.createdAt, mod && mod.updatedAt];
    for (var i = 0; i < candidates.length; i += 1) {
      var c = candidates[i];
      if (!c) continue;
      var parsed = parseProsklisiDeadline(c);
      if (parsed) return parsed.getTime();
      var t = Date.parse(c);
      if (!Number.isNaN(t)) return t;
    }
    return 0;
  }

  function sortModificationsChronologically(modifications) {
    return (modifications || []).slice().sort(function (a, b) {
      var ta = modificationTimeMs(a);
      var tb = modificationTimeMs(b);
      if (ta !== tb) return ta - tb;
      return String((a && a.createdAt) || '').localeCompare(String((b && b.createdAt) || ''));
    });
  }

  function getOriginalProsklisiDeadline(prosklisi, modifications) {
    var mods = sortModificationsChronologically(modifications || []);
    var deadlineChanges = mods.filter(function (m) {
      return m && m.changes && m.changes.deadline;
    });
    for (var i = 0; i < deadlineChanges.length; i += 1) {
      var orig = deadlineChanges[i].changes.deadline.original;
      if (isUsableDeadlineValue(orig)) return orig;
    }
    return (prosklisi && prosklisi.deadline) || '';
  }

  function modificationExplicitlyChangesDeadline(mod) {
    if (!mod) return false;
    if (mod.changes && Object.prototype.hasOwnProperty.call(mod.changes, 'deadline')) {
      return isUsableDeadlineValue(mod.changes.deadline && mod.changes.deadline.current);
    }
    if (mod.changes && Object.keys(mod.changes).length > 0) return false;
    return isUsableDeadlineValue(mod.modifiedData && mod.modifiedData.deadline);
  }

  function modificationDeadlineCurrent(mod) {
    if (!modificationExplicitlyChangesDeadline(mod)) return '';
    if (isUsableDeadlineValue(mod && mod.changes && mod.changes.deadline && mod.changes.deadline.current)) {
      return mod.changes.deadline.current;
    }
    if (isUsableDeadlineValue(mod && mod.modifiedData && mod.modifiedData.deadline)) {
      return mod.modifiedData.deadline;
    }
    return '';
  }

  function getEffectiveProsklisiDeadline(prosklisi, modifications) {
    var mods = sortModificationsChronologically(modifications || []);
    var deadlineChanges = mods.filter(function (m) {
      return isUsableDeadlineValue(modificationDeadlineCurrent(m));
    });
    if (deadlineChanges.length > 0) {
      var deadline = deadlineChanges[0].changes && deadlineChanges[0].changes.deadline
        ? deadlineChanges[0].changes.deadline.original
        : '';
      if (!isUsableDeadlineValue(deadline)) {
        deadline = (prosklisi && prosklisi.deadline) || '';
      }
      for (var i = 0; i < deadlineChanges.length; i += 1) {
        deadline = modificationDeadlineCurrent(deadlineChanges[i]);
      }
      return deadline;
    }
    return (prosklisi && prosklisi.deadline) || '';
  }

  function isProsklisiDeadlineControlledByModification(prosklisi, modifications) {
    var mods = modifications || (prosklisi && prosklisi.modifications) || [];
    if (!mods.length) return false;
    var original = toProsklisiDateInputValue(getOriginalProsklisiDeadline(prosklisi, mods));
    var effective = toProsklisiDateInputValue(getEffectiveProsklisiDeadline(prosklisi, mods));
    return !!effective && original !== effective;
  }

  var PROSKLISI_SYNC_FIELDS = ['title', 'axis', 'fundingSource', 'code', 'deadline', 'budgetRange', 'status'];

  function modificationExplicitlyChangesField(mod, field) {
    if (field === 'deadline') return modificationExplicitlyChangesDeadline(mod);
    return !!(mod && mod.changes && Object.prototype.hasOwnProperty.call(mod.changes, field));
  }

  function modificationFieldCurrent(mod, field) {
    if (!modificationExplicitlyChangesField(mod, field)) return undefined;
    if (field === 'deadline') return modificationDeadlineCurrent(mod);
    if (mod.changes && mod.changes[field] && mod.changes[field].current !== undefined) {
      return mod.changes[field].current;
    }
    return undefined;
  }

  function getEffectiveProsklisiField(prosklisi, modifications, field) {
    if (field === 'deadline') return getEffectiveProsklisiDeadline(prosklisi, modifications);
    var mods = sortModificationsChronologically(modifications || []);
    var changed = mods.filter(function (m) {
      return modificationExplicitlyChangesField(m, field);
    });
    if (!changed.length) return prosklisi ? prosklisi[field] : undefined;
    var value = changed[0].changes && changed[0].changes[field]
      ? changed[0].changes[field].original
      : undefined;
    if (value === undefined && prosklisi) value = prosklisi[field];
    for (var i = 0; i < changed.length; i += 1) {
      var current = modificationFieldCurrent(changed[i], field);
      if (current !== undefined) value = current;
    }
    if (field === 'status' && value != null && String(value).trim()) {
      return normalizeProsklisiStatus(value);
    }
    return value;
  }

  function getProsklisiSyncedFieldsAfterRemoval(prosklisi, removedModification, remainingModifications) {
    var remaining = remainingModifications || [];
    var fields = {};
    PROSKLISI_SYNC_FIELDS.forEach(function (key) {
      if (key === 'deadline') {
        fields[key] = getProsklisiDeadlineAfterModificationRemoval(
          prosklisi,
          removedModification,
          remaining
        );
        return;
      }
      var baseline = {};
      baseline[key] = prosklisi ? prosklisi[key] : undefined;
      var stillChanged = remaining.some(function (m) {
        return modificationExplicitlyChangesField(m, key);
      });
      if (!stillChanged) {
        var removedOriginal = removedModification && removedModification.changes && removedModification.changes[key]
          ? removedModification.changes[key].original
          : undefined;
        if (removedOriginal !== undefined) baseline[key] = removedOriginal;
      }
      fields[key] = getEffectiveProsklisiField(baseline, remaining, key);
    });
    return fields;
  }

  function getProsklisiSyncedFieldsFromModification(prosklisi, savedModification, nextModifications, previousModification) {
    var reverted = { changes: {} };
    if (previousModification && previousModification.changes) {
      Object.keys(previousModification.changes).forEach(function (key) {
        if (savedModification && savedModification.changes && savedModification.changes[key]) return;
        reverted.changes[key] = previousModification.changes[key];
      });
    }
    return getProsklisiSyncedFieldsAfterRemoval(prosklisi, reverted, nextModifications || []);
  }

  function getProsklisiDeadlineAfterModificationRemoval(prosklisi, removedModification, remainingModifications) {
    var remaining = remainingModifications || [];
    var stillChanged = false;
    for (var i = 0; i < remaining.length; i += 1) {
      if (modificationExplicitlyChangesDeadline(remaining[i])) {
        stillChanged = true;
        break;
      }
    }
    var baselineDeadline = (prosklisi && prosklisi.deadline) || '';
    if (!stillChanged) {
      var removedOriginal = removedModification && removedModification.changes && removedModification.changes.deadline
        ? removedModification.changes.deadline.original
        : '';
      if (isUsableDeadlineValue(removedOriginal)) baselineDeadline = removedOriginal;
    }
    return getEffectiveProsklisiDeadline({ deadline: baselineDeadline }, remaining);
  }

  function getProsklisiDeadlineUrgency(deadline, now) {
    var d = parseProsklisiDeadline(deadline);
    if (!d) return 'none';
    var today = now ? new Date(now) : new Date();
    today.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);
    var diffDays = Math.round((d.getTime() - today.getTime()) / 86400000);
    if (diffDays < 0) return 'expired';
    if (diffDays <= 7) return 'urgent';
    if (diffDays <= 30) return 'soon';
    return 'ok';
  }

  function getProsklisiDeadlineDaysLeft(deadline, now) {
    var d = parseProsklisiDeadline(deadline);
    if (!d) return null;
    var today = now ? new Date(now) : new Date();
    today.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);
    return Math.round((d.getTime() - today.getTime()) / 86400000);
  }

  function isProsklisiDeadlineExpiringSoon(deadline, withinDays, now) {
    var windowDays = withinDays == null ? 30 : withinDays;
    var urgency = getProsklisiDeadlineUrgency(deadline, now);
    if (urgency === 'expired' || urgency === 'urgent' || urgency === 'soon') {
      if (windowDays <= 7) return urgency === 'expired' || urgency === 'urgent';
      return true;
    }
    return false;
  }

  function isProsklisiDeadlineUpcomingSoon(deadline, withinDays, now) {
    var windowDays = withinDays == null ? 30 : withinDays;
    var urgency = getProsklisiDeadlineUrgency(deadline, now);
    if (urgency !== 'urgent' && urgency !== 'soon') return false;
    if (windowDays <= 7) return urgency === 'urgent';
    return true;
  }

  function getLatestProsklisiModificationDate(modifications) {
    var mods = sortModificationsChronologically(modifications || []);
    if (!mods.length) return '';
    var last = mods[mods.length - 1] || {};
    return last.modificationDocumentDate || last.createdAt || '';
  }

  function prosklisiHasModifications(prosklisi, modsMap) {
    var mods = (modsMap && prosklisi && modsMap[prosklisi.prosklisiId])
      || (prosklisi && prosklisi.modifications)
      || [];
    return Array.isArray(mods) && mods.length > 0;
  }

  function pushUniqueProsklisiAda(out, seen, val) {
    var s = String(val || '').trim();
    if (!s || seen[s]) return;
    seen[s] = true;
    out.push(s);
  }

  function collectProsklisiDiavgeiaAdaValues(prosklisi, modifications, adaFromMap) {
    var out = [];
    var seen = {};
    pushUniqueProsklisiAda(out, seen, adaFromMap);
    var p = prosklisi || {};
    pushUniqueProsklisiAda(out, seen, p.diavgeiaAda);
    if (p.diavgeiaMeta) pushUniqueProsklisiAda(out, seen, p.diavgeiaMeta.ada);
    var registry = Array.isArray(p.documentRegistry) ? p.documentRegistry : [];
    for (var i = 0; i < registry.length; i++) {
      var entry = registry[i];
      if (entry && entry.source === 'diavgeia') {
        pushUniqueProsklisiAda(out, seen, entry.ada || entry.adam);
      }
    }
    var mods = Array.isArray(modifications)
      ? modifications
      : (Array.isArray(p.modifications) ? p.modifications : []);
    for (var j = 0; j < mods.length; j++) {
      var mod = mods[j] || {};
      if (mod.diavgeiaMeta) pushUniqueProsklisiAda(out, seen, mod.diavgeiaMeta.ada);
      if (mod.diavgeiaDocument) pushUniqueProsklisiAda(out, seen, mod.diavgeiaDocument.ada);
      pushUniqueProsklisiAda(out, seen, mod.diavgeiaAda);
    }
    return out;
  }

  function getProsklisiDiavgeiaAdaText(prosklisi, modifications, adaFromMap) {
    return collectProsklisiDiavgeiaAdaValues(prosklisi, modifications, adaFromMap).join(' · ');
  }

  function prosklisiHasDiavgeiaAda(prosklisi, adaFromMap, modifications) {
    return collectProsklisiDiavgeiaAdaValues(prosklisi, modifications, adaFromMap).length > 0;
  }

  function prosklisiHasRelatedEntaxi(prosklisi, countsById) {
    var n = countsById && prosklisi ? countsById[prosklisi.prosklisiId] : 0;
    return Number(n) > 0;
  }

  function isProsklisiSubmittedStatus(status) {
    return calendarApi().isProsklisiSubmittedStatus(status);
  }

  function getProsklisiViewTab(prosklisi, modifications, now) {
    if (isProsklisiSubmittedStatus(prosklisi && prosklisi.status)) {
      return PROSKLISI_VIEW_TABS.SUBMITTED;
    }
    var deadline = getEffectiveProsklisiDeadline(prosklisi, modifications || []);
    if (getProsklisiDeadlineUrgency(deadline, now) === 'expired') {
      return PROSKLISI_VIEW_TABS.EXPIRED;
    }
    return PROSKLISI_VIEW_TABS.ACTIVE;
  }

  function deadlineSortKey(prosklisi, modificationsById) {
    var mods = (modificationsById && prosklisi && modificationsById[prosklisi.prosklisiId]) || [];
    var d = parseProsklisiDeadline(getEffectiveProsklisiDeadline(prosklisi, mods));
    return d ? d.getTime() : null;
  }

  function compareActiveProskliseis(a, b, modificationsById) {
    var ta = deadlineSortKey(a, modificationsById || {});
    var tb = deadlineSortKey(b, modificationsById || {});
    if (ta == null && tb == null) return 0;
    if (ta == null) return 1;
    if (tb == null) return -1;
    return ta - tb;
  }

  function compareExpiredProskliseis(a, b, modificationsById) {
    var ta = deadlineSortKey(a, modificationsById || {});
    var tb = deadlineSortKey(b, modificationsById || {});
    if (ta == null && tb == null) return 0;
    if (ta == null) return 1;
    if (tb == null) return -1;
    return tb - ta;
  }

  function compareProskliseisByDeadline(a, b) {
    var da = parseProsklisiDeadline(a && a.deadline);
    var db = parseProsklisiDeadline(b && b.deadline);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return da.getTime() - db.getTime();
  }

  function partitionProskliseisByViewTab(proskliseis, modificationsById, now) {
    var modsMap = modificationsById || {};
    var out = {};
    out[PROSKLISI_VIEW_TABS.ACTIVE] = [];
    out[PROSKLISI_VIEW_TABS.EXPIRED] = [];
    out[PROSKLISI_VIEW_TABS.SUBMITTED] = [];
    (proskliseis || []).forEach(function (p) {
      var tab = getProsklisiViewTab(p, modsMap[p.prosklisiId] || [], now);
      out[tab].push(p);
    });
    out[PROSKLISI_VIEW_TABS.ACTIVE].sort(function (a, b) {
      return compareActiveProskliseis(a, b, modsMap);
    });
    out[PROSKLISI_VIEW_TABS.EXPIRED].sort(function (a, b) {
      return compareExpiredProskliseis(a, b, modsMap);
    });
    out[PROSKLISI_VIEW_TABS.SUBMITTED].sort(function (a, b) {
      return String((a && a.title) || '').localeCompare(String((b && b.title) || ''), 'el', { sensitivity: 'base' });
    });
    return out;
  }

  function normalizeLinkedOrimanthiProposals(list) {
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    list.forEach(function (item) {
      if (!item) return;
      var id = String(item.id || item.proposalId || '').trim();
      if (!id || seen[id]) return;
      seen[id] = true;
      out.push({
        id: id,
        title: String(item.title || '').trim(),
        projectCategory: String(item.projectCategory || '').trim(),
        status: String(item.status || '').trim(),
        municipalUnit: String(item.municipalUnit || '').trim()
      });
    });
    return out;
  }

  function linkedOrimanthiTitlesOf(prosklisi) {
    return normalizeLinkedOrimanthiProposals(prosklisi && prosklisi.linkedOrimanthiProposals)
      .map(function (row) { return row.title; })
      .filter(Boolean);
  }

  function detachOrimanthiProposal(prosklisi, proposalId) {
    var id = String(proposalId || '').trim();
    return normalizeLinkedOrimanthiProposals(prosklisi && prosklisi.linkedOrimanthiProposals)
      .filter(function (row) { return row.id !== id; });
  }

  function linkedTitlesText(prosklisi) {
    return [linkedProjectTitlesOf(prosklisi).join(' '), linkedOrimanthiTitlesOf(prosklisi).join(' ')]
      .filter(Boolean)
      .join(' ');
  }

  function isProsklisiUnlinked(prosklisi) {
    var noProjects = !Array.isArray(prosklisi && prosklisi.linkedProjects) || prosklisi.linkedProjects.length === 0;
    var noOrimanthi = normalizeLinkedOrimanthiProposals(prosklisi && prosklisi.linkedOrimanthiProposals).length === 0;
    return noProjects && noOrimanthi;
  }

  function prosklisiMatchesQuickSearch(prosklisi, searchTerm, extra) {
    var term = String(searchTerm || '').trim();
    if (!term) return true;
    var card = cardApi();
    var contains = card.containsSearchTerm || function () { return false; };
    var p = prosklisi || {};
    var ada = (extra && extra.diavgeiaAda) || '';
    return contains(p.title, term)
      || contains(p.axis, term)
      || contains(p.fundingSource, term)
      || contains(p.code, term)
      || contains(p.status, term)
      || contains(p.budgetRange, term)
      || contains(linkedTitlesText(p), term)
      || contains(ada, term);
  }

  function showNewProsklisiButton(userRole) {
    return userRole !== 'USER' && userRole !== 'ENGINEER';
  }

  function showProsklisiDeleteAction(userRole) {
    return showNewProsklisiButton(userRole);
  }

  /**
   * Ίδια υποχρεωτικά με τη φόρμα πρόσκλησης: μόνο τίτλος και άξονας, με trim.
   */
  function collectProsklisiRequiredErrors(formData) {
    var fd = formData || {};
    var errors = {};
    if (!String(fd.title || '').trim()) {
      errors.title = 'Ο τίτλος είναι υποχρεωτικός';
    }
    if (!String(fd.axis || '').trim()) {
      errors.axis = 'Ο άξονας προτεραιότητας είναι υποχρεωτικός';
    }
    return errors;
  }

  function evaluateProsklisiDelete(prosklisiId) {
    if (!String(prosklisiId || '').trim()) {
      return { ok: false, reason: 'missing-id' };
    }
    return { ok: true };
  }

  function removeProsklisiFromList(proskliseis, prosklisiId) {
    var id = String(prosklisiId || '').trim();
    var list = Array.isArray(proskliseis) ? proskliseis : [];
    if (!id) return list.slice();
    return list.filter(function (p) {
      return String((p && p.prosklisiId) || '') !== id;
    });
  }

  function parseProsklisiAmount(val) {
    if (val == null || val === '') return NaN;
    if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
    var cleaned = String(val).trim().replace(/[^\d,.-]/g, '');
    if (!cleaned) return NaN;
    var hasComma = cleaned.indexOf(',') !== -1;
    var hasDot = cleaned.indexOf('.') !== -1;
    var normalized;
    if (hasComma && hasDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (hasComma) {
      normalized = cleaned.replace(',', '.');
    } else if (hasDot) {
      var dotCount = (cleaned.match(/\./g) || []).length;
      if (dotCount === 1) {
        var frac = cleaned.split('.')[1] || '';
        normalized = frac.length <= 2 ? cleaned : cleaned.replace(/\./g, '');
      } else {
        normalized = cleaned.replace(/\./g, '');
      }
    } else {
      normalized = cleaned;
    }
    var n = parseFloat(normalized);
    return Number.isFinite(n) ? n : NaN;
  }

  function parseProsklisiBudgetRange(text) {
    var raw = String(text || '').trim();
    if (!raw) return null;
    var parts = raw.split(/\s*(?:έως|εως|[-–—/])\s*/i).filter(Boolean);
    var amounts = [];
    parts.forEach(function (part) {
      var n = parseProsklisiAmount(part);
      if (Number.isFinite(n)) amounts.push(n);
    });
    if (!amounts.length) {
      var fallback = parseProsklisiAmount(raw);
      if (!Number.isFinite(fallback)) return null;
      return { min: fallback, max: fallback };
    }
    return {
      min: Math.min.apply(null, amounts),
      max: Math.max.apply(null, amounts)
    };
  }

  function prosklisiMatchesBudgetWindow(prosklisi, minBudget, maxBudget) {
    var range = parseProsklisiBudgetRange(prosklisi && prosklisi.budgetRange);
    if (!range) return false;
    var minRaw = String(minBudget == null ? '' : minBudget).trim();
    var maxRaw = String(maxBudget == null ? '' : maxBudget).trim();
    if (minRaw) {
      var minQ = parseProsklisiAmount(minRaw);
      if (Number.isFinite(minQ) && range.min + 0.001 < minQ) return false;
    }
    if (maxRaw) {
      var maxQ = parseProsklisiAmount(maxRaw);
      if (Number.isFinite(maxQ) && range.max - 0.001 > maxQ) return false;
    }
    return true;
  }

  function linkedProjectIdentity(project) {
    if (!project) return '';
    if (typeof project === 'string') return String(project).trim();
    return String(project.id || project.projectId || '').trim();
  }

  function normalizeLinkedProjects(list) {
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    list.forEach(function (item) {
      if (!item) return;
      if (typeof item === 'string') {
        var asText = String(item).trim();
        if (!asText || seen[asText]) return;
        seen[asText] = true;
        out.push({ id: asText, projectId: asText, title: asText });
        return;
      }
      var id = linkedProjectIdentity(item);
      var title = String(item.title || item.projectTitle || '').trim();
      var key = id || title;
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push({
        id: id || title,
        projectId: String(item.projectId || item.id || id || title).trim(),
        title: title || id
      });
    });
    return out;
  }

  function linkedProjectTitlesOf(prosklisi) {
    return (prosklisi && Array.isArray(prosklisi.linkedProjects) ? prosklisi.linkedProjects : [])
      .map(function (lp) {
        return typeof lp === 'string' ? lp : ((lp && (lp.title || lp.projectTitle)) || '');
      })
      .map(function (t) { return String(t || '').trim(); })
      .filter(Boolean);
  }

  function uniqueLinkedProjectTitles(proskliseis) {
    var seen = {};
    var out = [];
    (proskliseis || []).forEach(function (p) {
      linkedProjectTitlesOf(p).forEach(function (title) {
        if (seen[title]) return;
        seen[title] = true;
        out.push(title);
      });
    });
    return out.sort(function (a, b) {
      return a.localeCompare(b, 'el', { sensitivity: 'base' });
    });
  }

  function uniqueLinkedOrimanthiTitles(proskliseis) {
    var seen = {};
    var out = [];
    (proskliseis || []).forEach(function (p) {
      linkedOrimanthiTitlesOf(p).forEach(function (title) {
        if (seen[title]) return;
        seen[title] = true;
        out.push(title);
      });
    });
    return out.sort(function (a, b) {
      return a.localeCompare(b, 'el', { sensitivity: 'base' });
    });
  }

  function prosklisiLinksOrimanthiTitle(prosklisi, title) {
    var want = String(title || '').trim();
    if (!want) return true;
    return linkedOrimanthiTitlesOf(prosklisi).indexOf(want) !== -1;
  }

  function findProskliseisLinkedToOrimanthi(proskliseis, proposalId) {
    var id = String(proposalId || '').trim();
    if (!id) return [];
    return (proskliseis || []).filter(function (p) {
      return normalizeLinkedOrimanthiProposals(p && p.linkedOrimanthiProposals)
        .some(function (row) { return row.id === id; });
    });
  }

  function findOrimanthiLinksForProject(proskliseis, project) {
    var pid = String((project && (project.projectId || project.id)) || '').trim();
    var sid = String((project && project.subprojectId) || '').trim();
    var title = String((project && (project.projectTitle || project.title)) || '').trim();
    var seen = {};
    var out = [];
    (proskliseis || []).forEach(function (p) {
      var rows = normalizeLinkedOrimanthiProposals(p && p.linkedOrimanthiProposals);
      if (!rows.length) return;
      var matchesSub = sid && String(p.linkedSubprojectId || '') === sid;
      var matchesProject = (p.linkedProjects || []).some(function (lp) {
        var lpId = String((lp && (lp.id || lp.projectId)) || '').trim();
        var lpTitle = String((lp && (lp.title || lp.projectTitle)) || '').trim();
        return (pid && lpId === pid) || (title && lpTitle === title);
      });
      if (!matchesSub && !matchesProject) return;
      rows.forEach(function (row) {
        if (!row.id || seen[row.id]) return;
        seen[row.id] = true;
        out.push(row);
      });
    });
    return out;
  }

  var EMPTY_ORIMANTHI_LINKS = [];
  var ORIMANTHI_LINK_FIELDS = ['id', 'title', 'projectCategory', 'status', 'municipalUnit'];

  function sameOrimanthiLinkList(left, right) {
    if (left === right) return true;
    if (!left || !right || left.length !== right.length) return false;
    for (var i = 0; i < left.length; i++) {
      var a = left[i] || {};
      var b = right[i] || {};
      for (var f = 0; f < ORIMANTHI_LINK_FIELDS.length; f++) {
        var key = ORIMANTHI_LINK_FIELDS[f];
        if (String(a[key] || '') !== String(b[key] || '')) return false;
      }
    }
    return true;
  }

  // Μία λίστα ανά υποέργο. Η άδεια λίστα είναι πάντα το ίδιο αντικείμενο.
  // Αν η προηγούμενη λίστα λέει τα ίδια, κρατιέται ώστε η κάρτα να μην ξαναζωγραφίζεται.
  function orimanthiLinksBySubproject(proskliseis, projects, previous) {
    var prev = previous && typeof previous === 'object' ? previous : null;
    var map = {};
    var list = Array.isArray(projects) ? projects : [];
    for (var i = 0; i < list.length; i++) {
      var project = list[i];
      var sid = String(project && project.subprojectId || '').trim();
      if (!sid || Object.prototype.hasOwnProperty.call(map, sid)) continue;
      var next = findOrimanthiLinksForProject(proskliseis, project);
      if (!next.length) {
        map[sid] = EMPTY_ORIMANTHI_LINKS;
        continue;
      }
      var old = prev ? prev[sid] : null;
      map[sid] = (old && old.length && sameOrimanthiLinkList(old, next)) ? old : next;
    }
    return map;
  }

  function prosklisiLinksProjectTitle(prosklisi, title) {
    var want = String(title || '').trim();
    if (!want) return true;
    return linkedProjectTitlesOf(prosklisi).indexOf(want) !== -1;
  }

  function applyProsklisiAdvancedFilters(proskliseis, options) {
    var opts = options || {};
    var advanced = opts.advancedFilters || {};
    var modsMap = opts.modificationsById || {};
    var list = Array.isArray(proskliseis) ? proskliseis.slice() : [];
    var projectFilter = String(opts.projectFilter || '').trim();
    if (projectFilter) {
      list = list.filter(function (p) {
        return String((p && p.title) || '') === projectFilter
          || prosklisiLinksProjectTitle(p, projectFilter);
      });
    }
    if (String(advanced.axis || '').trim()) {
      list = list.filter(function (p) { return String((p && p.axis) || '') === String(advanced.axis).trim(); });
    }
    if (String(advanced.fundingSource || '').trim()) {
      list = list.filter(function (p) {
        return String((p && p.fundingSource) || '') === String(advanced.fundingSource).trim();
      });
    }
    if (String(advanced.linkedProject || '').trim()) {
      list = list.filter(function (p) {
        return prosklisiLinksProjectTitle(p, advanced.linkedProject);
      });
    }
    if (String(advanced.linkedOrimanthi || '').trim()) {
      list = list.filter(function (p) {
        return prosklisiLinksOrimanthiTitle(p, advanced.linkedOrimanthi);
      });
    }
    if (String(advanced.minBudget || '').trim() || String(advanced.maxBudget || '').trim()) {
      list = list.filter(function (p) {
        return prosklisiMatchesBudgetWindow(p, advanced.minBudget, advanced.maxBudget);
      });
    }
    var adaPresence = String(advanced.diavgeiaAda || '').trim();
    if (adaPresence === 'yes' || adaPresence === 'no') {
      var adaMap = opts.diavgeiaAdaById || {};
      list = list.filter(function (p) {
        var hasAda = prosklisiHasDiavgeiaAda(
          p,
          p && adaMap[p.prosklisiId],
          modsMap[p.prosklisiId] || (p && p.modifications)
        );
        return adaPresence === 'yes' ? hasAda : !hasAda;
      });
    }
    var entaxiPresence = String(advanced.relatedEntaxi || '').trim();
    if (entaxiPresence === 'yes' || entaxiPresence === 'no') {
      var counts = opts.relatedEntaxiCountById || {};
      list = list.filter(function (p) {
        var hasEntaxi = prosklisiHasRelatedEntaxi(p, counts);
        return entaxiPresence === 'yes' ? hasEntaxi : !hasEntaxi;
      });
    }
    if (advanced.dateFrom || advanced.dateTo) {
      list = list.filter(function (p) {
        var deadline = getEffectiveProsklisiDeadline(p, modsMap[p.prosklisiId] || []);
        if (!deadline) return false;
        if (advanced.dateFrom) {
          var fromCmp = compareProskliseisByDeadline({ deadline: deadline }, { deadline: advanced.dateFrom });
          if (fromCmp < 0) return false;
        }
        if (advanced.dateTo) {
          var toCmp = compareProskliseisByDeadline({ deadline: deadline }, { deadline: advanced.dateTo });
          if (toCmp > 0) return false;
        }
        return true;
      });
    }
    if (opts.selectedProsklisiId) {
      list = list.filter(function (p) { return p && p.prosklisiId === opts.selectedProsklisiId; });
    }
    return list;
  }

  var PROSKLISI_EXPORT_SCOPE = {
    VISIBLE_TAB: 'visibleTab',
    ALL_FILTERED: 'allFiltered'
  };

  var PROSKLISI_EXPORT_FORMAT = {
    EXCEL: 'excel',
    PDF: 'pdf'
  };

  function uniqueSortedProsklisiFieldValues(proskliseis, field) {
    var seen = {};
    var out = [];
    (proskliseis || []).forEach(function (p) {
      var v = String((p && p[field]) || '').trim();
      if (field === 'status') v = normalizeProsklisiStatus(v);
      if (!v || seen[v]) return;
      seen[v] = true;
      out.push(v);
    });
    return out.sort(function (a, b) {
      return a.localeCompare(b, 'el', { sensitivity: 'base' });
    });
  }

  function statusesForProsklisiViewTab(statuses, viewTab) {
    var list = uniqueSortedProsklisiFieldValues(
      (statuses || []).map(function (s) { return { status: s }; }),
      'status'
    );
    if (viewTab === PROSKLISI_VIEW_TABS.SUBMITTED) {
      return list.filter(isProsklisiSubmittedStatus);
    }
    if (viewTab === PROSKLISI_VIEW_TABS.ACTIVE || viewTab === PROSKLISI_VIEW_TABS.EXPIRED) {
      return list.filter(function (s) { return !isProsklisiSubmittedStatus(s); });
    }
    return list;
  }

  function collectProsklisiFilterChips(options) {
    var opts = options || {};
    var advanced = opts.advancedFilters || {};
    var chips = [];
    var search = String(opts.searchTerm || '').trim();
    if (search) {
      chips.push({ id: 'search', label: 'Αναζήτηση: «' + search + '»' });
    }
    if (opts.quickSearchStatus) {
      chips.push({ id: 'status', label: 'Κατάσταση: ' + opts.quickSearchStatus });
    }
    if (opts.showExpiringSoonOnly) {
      chips.push({ id: 'expiringSoon', label: 'Λήγουν σύντομα' });
    }
    if (opts.showUnlinkedOnly) {
      chips.push({ id: 'unlinked', label: 'Χωρίς έργο' });
    }
    if (opts.showWithModificationsOnly) {
      chips.push({ id: 'withModifications', label: 'Με τροποποιήσεις' });
    }
    if (String(advanced.axis || '').trim()) {
      chips.push({ id: 'axis', label: 'Άξονας: ' + String(advanced.axis).trim() });
    }
    if (String(advanced.fundingSource || '').trim()) {
      chips.push({ id: 'fundingSource', label: 'Πηγή: ' + String(advanced.fundingSource).trim() });
    }
    if (String(advanced.linkedProject || '').trim()) {
      chips.push({ id: 'linkedProject', label: 'Έργο: ' + String(advanced.linkedProject).trim() });
    }
    if (String(advanced.linkedOrimanthi || '').trim()) {
      chips.push({ id: 'linkedOrimanthi', label: 'Ωρίμανση: ' + String(advanced.linkedOrimanthi).trim() });
    }
    if (String(advanced.minBudget || '').trim()) {
      chips.push({ id: 'minBudget', label: 'Π/Υ από ' + String(advanced.minBudget).trim() });
    }
    if (String(advanced.maxBudget || '').trim()) {
      chips.push({ id: 'maxBudget', label: 'Π/Υ έως ' + String(advanced.maxBudget).trim() });
    }
    if (String(advanced.dateFrom || '').trim()) {
      chips.push({ id: 'dateFrom', label: 'Λήξη από ' + String(advanced.dateFrom).trim() });
    }
    if (String(advanced.dateTo || '').trim()) {
      chips.push({ id: 'dateTo', label: 'Λήξη έως ' + String(advanced.dateTo).trim() });
    }
    if (advanced.diavgeiaAda === 'yes') {
      chips.push({ id: 'diavgeiaAda', label: 'Με ΑΔΑ Διαύγειας' });
    } else if (advanced.diavgeiaAda === 'no') {
      chips.push({ id: 'diavgeiaAda', label: 'Χωρίς ΑΔΑ Διαύγειας' });
    }
    if (advanced.relatedEntaxi === 'yes') {
      chips.push({ id: 'relatedEntaxi', label: 'Με σχετική ένταξη' });
    } else if (advanced.relatedEntaxi === 'no') {
      chips.push({ id: 'relatedEntaxi', label: 'Χωρίς σχετική ένταξη' });
    }
    return chips;
  }

  function countProsklisiActiveFilters(options) {
    return collectProsklisiFilterChips(options).length;
  }

  function resolveProsklisiExportRows(scope, lists) {
    var pack = lists || {};
    var visible = Array.isArray(pack.visibleRows) ? pack.visibleRows : [];
    var allFiltered = Array.isArray(pack.allFilteredRows) ? pack.allFilteredRows : [];
    if (scope === PROSKLISI_EXPORT_SCOPE.ALL_FILTERED) return allFiltered.slice();
    return visible.slice();
  }

  function buildProsklisiExportRecord(prosklisi, extras) {
    extras = extras || {};
    var p = prosklisi || {};
    var mods = Array.isArray(extras.modifications)
      ? extras.modifications
      : (Array.isArray(p.modifications) ? p.modifications : []);
    var record = {};
    Object.keys(p).forEach(function (key) {
      record[key] = p[key];
    });
    record.originalDeadline = extras.originalDeadline != null
      ? extras.originalDeadline
      : getOriginalProsklisiDeadline(p, mods);
    record.deadline = getEffectiveProsklisiDeadline(p, mods);
    record.lastModificationDate = extras.lastModificationDate != null
      ? extras.lastModificationDate
      : getLatestProsklisiModificationDate(mods);
    record.modificationsCount = extras.modificationsCount != null
      ? extras.modificationsCount
      : mods.length;
    record.diavgeiaAda = extras.diavgeiaAda != null
      ? extras.diavgeiaAda
      : getProsklisiDiavgeiaAdaText(p, mods);
    if (extras.linkedProjectsLabel != null) record.linkedProjectsLabel = extras.linkedProjectsLabel;
    if (extras.linkedOrimanthiLabel != null) record.linkedOrimanthiLabel = extras.linkedOrimanthiLabel;
    else record.linkedOrimanthiLabel = linkedOrimanthiTitlesOf(p).join(' · ');
    if (extras.relatedEntaxeisCount != null) record.relatedEntaxeisCount = extras.relatedEntaxeisCount;
    return record;
  }

  function escapeProsklisiExportHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildProsklisiExportHtml(options) {
    var opts = options || {};
    var columns = Array.isArray(opts.columns) ? opts.columns : [];
    var rows = Array.isArray(opts.rows) ? opts.rows : [];
    var meta = opts.meta || {};
    var org = String(meta.organizationName || '').trim();
    var scopeLabel = String(meta.scopeLabel || '').trim();
    var exportedAt = String(meta.exportedAt || '').trim();
    var filters = Array.isArray(meta.filterSummary)
      ? meta.filterSummary.map(function (item) { return String(item || '').trim(); }).filter(Boolean)
      : [];
    var brand = org ? org + '  |  Δημιουργήθηκε με ERGOHUB' : 'Δημιουργήθηκε με ERGOHUB';
    var headerCells = columns.map(function (col) {
      return '<th>' + escapeProsklisiExportHtml((col && (col.label || col.id)) || '') + '</th>';
    }).join('');
    var bodyRows = rows.map(function (row, index) {
      var cells = columns.map(function (col) {
        var id = col && col.id;
        var val = row && id ? row[id] : '';
        return '<td>' + escapeProsklisiExportHtml(val) + '</td>';
      }).join('');
      return '<tr class="' + (index % 2 ? 'odd' : 'even') + '">' + cells + '</tr>';
    }).join('');
    var filterLine = filters.length
      ? '<p class="filters">Ισχύουν: ' + escapeProsklisiExportHtml(filters.join(' · ')) + '</p>'
      : '';
    return '<!DOCTYPE html><html lang="el"><head><meta charset="utf-8"/><title>Εξαγωγή Προσκλήσεων</title><style>'
      + 'body{margin:0;padding:0;font-family:"Segoe UI",Arial,sans-serif;color:#1e293b;background:#fff;font-size:10pt;-webkit-print-color-adjust:exact;print-color-adjust:exact;}'
      + '.header{background:linear-gradient(135deg,#4f46e5 0%,#4338ca 100%);color:#fff;padding:18px 22px;}'
      + '.brand{font-size:9px;font-weight:800;letter-spacing:.14em;opacity:.88;margin:0 0 6px;}'
      + 'h1{margin:0 0 6px;font-size:18px;}'
      + '.sub{margin:0;font-size:11px;opacity:.92;}'
      + '.content{padding:16px 22px 20px;}'
      + '.filters{margin:0 0 12px;color:#4338ca;font-weight:600;font-size:10px;}'
      + 'table{width:100%;border-collapse:collapse;table-layout:auto;}'
      + 'th{background:#4f46e5;color:#fff;font-size:9px;padding:6px 5px;text-align:center;border:1px solid #4338ca;}'
      + 'td{padding:5px;border:1px solid #e2e8f0;font-size:9px;text-align:center;vertical-align:top;}'
      + 'tr.even td{background:#eef2ff;}'
      + '.foot{margin-top:14px;padding-top:8px;border-top:1px solid #c7d2fe;color:#4338ca;font-size:9px;font-style:italic;text-align:center;}'
      + '</style></head><body><div class="header"><p class="brand">ERGOHUB</p>'
      + '<h1>Εξαγωγή Προσκλήσεων</h1>'
      + '<p class="sub">' + escapeProsklisiExportHtml(scopeLabel || (rows.length + ' προσκλήσεις'))
      + (exportedAt ? ' · ' + escapeProsklisiExportHtml(exportedAt) : '')
      + '</p></div><div class="content">'
      + filterLine
      + '<table><thead><tr>' + headerCells + '</tr></thead><tbody>' + bodyRows + '</tbody></table>'
      + '<p class="foot">' + escapeProsklisiExportHtml(brand) + '</p>'
      + '</div></body></html>';
  }

  function applyProsklisiDailyFilters(proskliseis, options) {
    var opts = options || {};
    var modsMap = opts.modificationsById || {};
    var now = opts.now;
    var list = Array.isArray(proskliseis) ? proskliseis.slice() : [];
    if (String(opts.searchTerm || '').trim()) {
      list = list.filter(function (p) {
        return prosklisiMatchesQuickSearch(p, opts.searchTerm, {
          diavgeiaAda: opts.diavgeiaAdaById && p.prosklisiId
            ? (opts.diavgeiaAdaById[p.prosklisiId] || '')
            : ''
        });
      });
    }
    if (opts.quickSearchStatus) {
      list = list.filter(function (p) { return p.status === opts.quickSearchStatus; });
    }
    if (opts.showExpiringSoonOnly) {
      list = list.filter(function (p) {
        var deadline = getEffectiveProsklisiDeadline(p, modsMap[p.prosklisiId] || []);
        return isProsklisiDeadlineUpcomingSoon(deadline, 30, now);
      });
    }
    if (opts.showUnlinkedOnly) {
      list = list.filter(isProsklisiUnlinked);
    }
    if (opts.showWithModificationsOnly) {
      list = list.filter(function (p) {
        return prosklisiHasModifications(p, modsMap);
      });
    }
    if (opts.sortByDeadline || opts.showExpiringSoonOnly) {
      list = list.slice().sort(function (a, b) {
        return compareProskliseisByDeadline(
          { deadline: getEffectiveProsklisiDeadline(a, modsMap[a.prosklisiId] || []) },
          { deadline: getEffectiveProsklisiDeadline(b, modsMap[b.prosklisiId] || []) }
        );
      });
    }
    return list;
  }

  return {
    PROSKLISI_VIEW_TABS: PROSKLISI_VIEW_TABS,
    parseProsklisiDeadline: parseProsklisiDeadline,
    getEffectiveProsklisiDeadline: getEffectiveProsklisiDeadline,
    getOriginalProsklisiDeadline: getOriginalProsklisiDeadline,
    isProsklisiDeadlineControlledByModification: isProsklisiDeadlineControlledByModification,
    sortModificationsChronologically: sortModificationsChronologically,
    modificationExplicitlyChangesDeadline: modificationExplicitlyChangesDeadline,
    getProsklisiDeadlineAfterModificationRemoval: getProsklisiDeadlineAfterModificationRemoval,
    getEffectiveProsklisiField: getEffectiveProsklisiField,
    getProsklisiSyncedFieldsAfterRemoval: getProsklisiSyncedFieldsAfterRemoval,
    getProsklisiSyncedFieldsFromModification: getProsklisiSyncedFieldsFromModification,
    PROSKLISI_SYNC_FIELDS: PROSKLISI_SYNC_FIELDS,
    getProsklisiDeadlineUrgency: getProsklisiDeadlineUrgency,
    getProsklisiDeadlineDaysLeft: getProsklisiDeadlineDaysLeft,
    isProsklisiDeadlineExpiringSoon: isProsklisiDeadlineExpiringSoon,
    isProsklisiDeadlineUpcomingSoon: isProsklisiDeadlineUpcomingSoon,
    getLatestProsklisiModificationDate: getLatestProsklisiModificationDate,
    prosklisiHasModifications: prosklisiHasModifications,
    getProsklisiDiavgeiaAdaText: getProsklisiDiavgeiaAdaText,
    toProsklisiDateInputValue: toProsklisiDateInputValue,
    resolveProsklisiModificationFormValues: resolveProsklisiModificationFormValues,
    sameProsklisiFormValue: sameProsklisiFormValue,
    formatProsklisiChangeValue: formatProsklisiChangeValue,
    prosklisiHasDiavgeiaAda: prosklisiHasDiavgeiaAda,
    prosklisiHasRelatedEntaxi: prosklisiHasRelatedEntaxi,
    PROSKLISI_STATUS_SUBMITTED: PROSKLISI_STATUS_SUBMITTED,
    PROSKLISI_STATUS_OPTIONS: PROSKLISI_STATUS_OPTIONS,
    normalizeProsklisiStatus: normalizeProsklisiStatus,
    isProsklisiSubmittedStatus: isProsklisiSubmittedStatus,
    getProsklisiViewTab: getProsklisiViewTab,
    compareActiveProskliseis: compareActiveProskliseis,
    compareExpiredProskliseis: compareExpiredProskliseis,
    compareProskliseisByDeadline: compareProskliseisByDeadline,
    partitionProskliseisByViewTab: partitionProskliseisByViewTab,
    linkedTitlesText: linkedTitlesText,
    isProsklisiUnlinked: isProsklisiUnlinked,
    prosklisiMatchesQuickSearch: prosklisiMatchesQuickSearch,
    showNewProsklisiButton: showNewProsklisiButton,
    showProsklisiDeleteAction: showProsklisiDeleteAction,
    collectProsklisiRequiredErrors: collectProsklisiRequiredErrors,
    evaluateProsklisiDelete: evaluateProsklisiDelete,
    removeProsklisiFromList: removeProsklisiFromList,
    applyProsklisiDailyFilters: applyProsklisiDailyFilters,
    applyProsklisiAdvancedFilters: applyProsklisiAdvancedFilters,
    parseProsklisiAmount: parseProsklisiAmount,
    parseProsklisiBudgetRange: parseProsklisiBudgetRange,
    prosklisiMatchesBudgetWindow: prosklisiMatchesBudgetWindow,
    uniqueLinkedProjectTitles: uniqueLinkedProjectTitles,
    linkedProjectTitlesOf: linkedProjectTitlesOf,
    uniqueLinkedOrimanthiTitles: uniqueLinkedOrimanthiTitles,
    prosklisiLinksOrimanthiTitle: prosklisiLinksOrimanthiTitle,
    findProskliseisLinkedToOrimanthi: findProskliseisLinkedToOrimanthi,
    findOrimanthiLinksForProject: findOrimanthiLinksForProject,
    orimanthiLinksBySubproject: orimanthiLinksBySubproject,
    EMPTY_ORIMANTHI_LINKS: EMPTY_ORIMANTHI_LINKS,
    linkedProjectIdentity: linkedProjectIdentity,
    normalizeLinkedProjects: normalizeLinkedProjects,
    prosklisiLinksProjectTitle: prosklisiLinksProjectTitle,
    normalizeLinkedOrimanthiProposals: normalizeLinkedOrimanthiProposals,
    linkedOrimanthiTitlesOf: linkedOrimanthiTitlesOf,
    detachOrimanthiProposal: detachOrimanthiProposal,
    PROSKLISI_EXPORT_SCOPE: PROSKLISI_EXPORT_SCOPE,
    PROSKLISI_EXPORT_FORMAT: PROSKLISI_EXPORT_FORMAT,
    uniqueSortedProsklisiFieldValues: uniqueSortedProsklisiFieldValues,
    statusesForProsklisiViewTab: statusesForProsklisiViewTab,
    collectProsklisiFilterChips: collectProsklisiFilterChips,
    countProsklisiActiveFilters: countProsklisiActiveFilters,
    resolveProsklisiExportRows: resolveProsklisiExportRows,
    buildProsklisiExportRecord: buildProsklisiExportRecord,
    buildProsklisiExportHtml: buildProsklisiExportHtml
  };
});
