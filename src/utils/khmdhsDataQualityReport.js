/** Βοηθητικά για έλεγχο πληρότητας στοιχείων ΚΗΜΔΗΣ (renderer) */

import { normalizeAmountForCompare } from './projectFormPhases';
import { collectAllChainAdams, contractRowFieldKey } from './khmdhsChainFormAccess';
import {
  parseGreekAmountString,
  isMultipleContractsForm,
  resolveEffectivePayableAmountGrossForPayments,
  resolveStoredApeAmount,
} from './khmdhsFields';
import {
  buildSupplementaryOverrideKey,
  hasFieldOverride,
  isTrackedKhmdhsScalarField,
  KHMDHS_OVERRIDE_FIELD_LABELS,
  recordKhmdhsFieldOverride,
} from './khmdhsFieldOverrides';
import {
  applyPaymentRolesToProject,
  mergePaymentLabelsFromProject,
  mergePaymentRolesFromProject,
  PAYMENT_DOCUMENT_ROLE_LABELS,
  validatePaymentRoleDraft,
} from './khmdhsPaymentDocumentRoles';
import { rebuildPaymentsReconciliationItem } from './khmdhsPaymentsReconciliationItem';
import { computePaymentsReconciliationFromForm } from './khmdhsPaymentReconciliation';
import { isProgrammaticContractTitle } from './khmdhsSubstantiveContractSymv';

export const KHMDHS_REVIEW_STATUS = {
  COMPLETE: 'complete',
  NEEDS_REVIEW: 'needs_review',
  MISSING: 'missing',
};

export const KHMDHS_RESOLUTION_SOURCE = {
  KHMDHS_APPLIED: 'khmdhs_applied',
  USER_MANUAL: 'user_manual',
  USER_CONFIRMED: 'user_confirmed',
};

const CONTRACT_AMOUNT_FIELDS = new Set(['contractAmount', 'contractDate', 'contractEndDate']);

export function reviewItemKey(item) {
  if (!item?.fieldId) return '';
  if (item.chainAdam) return `${item.fieldId}::${normalizeAdamForLookup(item.chainAdam)}`;
  if (item.supplementaryIndex != null) {
    return `${item.fieldId}::supp::${item.supplementaryIndex}`;
  }
  const contractAdam = CONTRACT_AMOUNT_FIELDS.has(item.fieldId)
    ? reviewItemContractAdam(item)
    : '';
  if (contractAdam) {
    return `${item.fieldId}::${contractAdam}`;
  }
  const idx = item.contractIndex != null ? String(item.contractIndex) : 'shared';
  return `${item.fieldId}::${idx}`;
}

/** Παλιό κλειδί με αριθμό γραμμής — μόνο για ανάγνωση ήδη αποθηκευμένων επιβεβαιώσεων. */
export function legacyReviewItemKey(item) {
  if (!item?.fieldId || item.chainAdam || item.supplementaryIndex != null) return '';
  if (!reviewItemContractAdam(item) || !CONTRACT_AMOUNT_FIELDS.has(item.fieldId)) return '';
  if (item.contractIndex == null) return '';
  return `${item.fieldId}::${item.contractIndex}`;
}

export function getReviewResolution(review, item) {
  if (!review || !item) return null;
  const key = reviewItemKey(item);
  if (key && review.resolutions?.[key]) return review.resolutions[key];
  const legacy = legacyReviewItemKey(item);
  if (legacy && review.resolutions?.[legacy]) return review.resolutions[legacy];
  if (CONTRACT_AMOUNT_FIELDS.has(item.fieldId) && reviewItemContractAdam(item)) {
    if (item.contractIndex == null) {
      const shared = `${item.fieldId}::shared`;
      if (review.resolutions?.[shared]) return review.resolutions[shared];
      const first = `${item.fieldId}::0`;
      if (review.resolutions?.[first]) return review.resolutions[first];
    }
  }
  return null;
}

/**
 * Μεταφέρει επιβεβαιώσεις ποσού από τον αριθμό γραμμής στον κωδικό της σύμβασης.
 * Αν η αποθηκευμένη τιμή ανήκει σε άλλη γραμμή, δεν τη δένει με αυτή τη σύμβαση.
 */
export function alignReviewResolutionsToContractAdams(review, formData = null) {
  if (!review?.items?.length || !formData) return review;
  const resolutions = { ...(review.resolutions || {}) };
  const acknowledged = new Set(review.acknowledgedFieldIds || []);
  let changed = false;

  const ownersByLegacyValue = (item, previous) => {
    const matches = (review.items || []).filter((other) => {
      if (other.fieldId !== item.fieldId) return false;
      if (!normalizeAdamForLookup(other.contractAdam)) return false;
      const formVal = getFormValueForReviewItem(formData, other);
      if (!String(formVal || '').trim()) return false;
      return normalizeReviewFieldValue(other, previous.value) === normalizeReviewFieldValue(other, formVal);
    });
    return matches;
  };

  (review.items || []).forEach((item) => {
    const key = reviewItemKey(item);
    const legacy = legacyReviewItemKey(item);
    if (!key || !legacy || key === legacy) return;

    const previous = resolutions[legacy] || null;
    if (!resolutions[key] && previous) {
      const formVal = getFormValueForReviewItem(formData, item);
      const previousMatchesForm = !String(formVal || '').trim()
        || normalizeReviewFieldValue(item, previous.value) === normalizeReviewFieldValue(item, formVal);
      if (previousMatchesForm) {
        resolutions[key] = previous;
        changed = true;
      } else {
        const owners = ownersByLegacyValue(item, previous);
        if (owners.length === 1) {
          const ownerKey = reviewItemKey(owners[0]);
          if (ownerKey && !resolutions[ownerKey]) {
            resolutions[ownerKey] = previous;
            changed = true;
          }
        }
      }
    }
    if (acknowledged.has(legacy)) {
      acknowledged.add(key);
      acknowledged.delete(legacy);
      changed = true;
    }
  });

  (review.items || []).forEach((item) => {
    const legacy = legacyReviewItemKey(item);
    if (legacy && resolutions[legacy]) {
      delete resolutions[legacy];
      changed = true;
    }
  });

  if (!changed) return review;
  return {
    ...review,
    resolutions,
    acknowledgedFieldIds: [...acknowledged],
  };
}

/**
 * Η ανανέωση έγραφε την επιβεβαίωση με τον αριθμό γραμμής της κάρτας.
 * Αν η τιμή δεν είναι το ποσό αυτής της σύμβασης, επαναφέρουμε το ποσό που έχει ήδη η κάρτα.
 */
function restoreContractResolutionsRewrittenByRowOrder(review, formData) {
  if (!review?.items?.length || !formData) return review;
  let next = review;
  (review.items || []).forEach((item) => {
    if (!CONTRACT_AMOUNT_FIELDS.has(item.fieldId) || !reviewItemContractAdam(item)) return;
    const formVal = String(getFormValueForReviewItem(formData, item) || '').trim();
    if (!formVal) return;
    const resolution = getReviewResolution(next, item);
    if (!resolution?.value) return;
    if (normalizeReviewFieldValue(item, resolution.value) === normalizeReviewFieldValue(item, formVal)) return;
    const rewrittenByPlan = /κατανομή SYMV/i.test(String(resolution.note || ''));
    if (!rewrittenByPlan) return;
    next = resolveReviewItem(next, item, {
      value: formVal,
      source: resolution.source || KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
      note: resolution.note || '',
      meta: resolution.meta || null,
    });
  });
  return next;
}

/**
 * Μετά από εφαρμοσμένη κατανομή, το ποσό που έχει ήδη η κάρτα για κύρια ή παράλληλη
 * σύμβαση δεν ξαναζητιέται επειδή η παλιά αναφορά έδενε όλες τις γραμμές στο ίδιο κλειδί.
 */
function restoreAppliedPlanContractAmounts(review, formData) {
  if (!review?.items?.length || !formData) return review;
  if (!String(formData.khmdhsSymvPlanAppliedAt || '').trim()) return review;
  let next = review;
  (review.items || []).forEach((item) => {
    if (item.fieldId !== 'contractAmount' && item.fieldId !== 'contractDate') return;
    const adam = reviewItemContractAdam(item);
    if (!adam) return;
    const role = planRoleForContractAdam(formData, adam);
    if (role && role !== 'main' && role !== 'parallel') return;
    const onCard = (formData.contracts || []).some(
      (row) => normalizeAdamForLookup(row?.khmdhsAdam) === adam
    ) || normalizeAdamForLookup(formData.khmdhsAdam) === adam;
    if (!onCard) return;
    const formVal = String(getFormValueForReviewItem(formData, item) || '').trim();
    if (!formVal) return;
    const existing = getReviewResolution(next, item);
    const conflict = getResolutionConflict(next, item);
    const suggestionBelongsElsewhere = !!(conflict && (next.items || []).some((other) => (
      other !== item
      && other.fieldId === item.fieldId
      && normalizeReviewFieldValue(other, parseReviewDisplayValue(other))
        === normalizeReviewFieldValue(other, conflict.previousSuggestion)
    )));
    if (
      existing?.value
      && normalizeReviewFieldValue(item, existing.value) === normalizeReviewFieldValue(item, formVal)
      && (!conflict || !suggestionBelongsElsewhere)
    ) {
      return;
    }
    next = resolveReviewItem(next, item, {
      value: formVal,
      source: existing?.source || KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
      note: existing?.note || 'Ορίστηκε στη κατανομή SYMV',
      meta: existing?.meta || null,
    });
  });
  return next;
}

/** Σταθερό κλειδί επίλυσης χαρακτηρισμού πράξης — πάντα κανονικοποιημένο ΑΔΑΜ */
export function chainKindReviewResolutionKey(adam) {
  return `chainKindReview::${normalizeAdamForLookup(adam)}`;
}

export function normalizeKhmdhsAdam(adam) {
  return normalizeAdamForLookup(adam);
}

function normalizeAdamForLookup(adam) {
  return String(adam || '').trim().toUpperCase().replace(/\*+$/, '');
}

/** Εύρεση γραμμής συμπληρωματικής από κωδικό πράξης (προτεραιότητα έναντι index) */
export function findSupplementaryRowIndex(formData, adam) {
  const norm = normalizeAdamForLookup(adam);
  if (!norm) return -1;
  return (formData?.supplementaryContracts || []).findIndex(
    (c) => normalizeAdamForLookup(c?.khmdhsAdam) === norm
  );
}

function contractRowIndexForReviewItem(formData, item) {
  const adam = reviewItemContractAdam(item);
  if (adam) {
    const idx = (formData?.contracts || []).findIndex(
      (c) => normalizeAdamForLookup(c?.khmdhsAdam) === adam
    );
    if (idx >= 0) return idx;
  }
  if (item?.contractIndex != null && formData?.contracts?.[item.contractIndex]) {
    return item.contractIndex;
  }
  return null;
}

function reviewItemContractAdam(item) {
  const direct = normalizeAdamForLookup(item?.contractAdam || '');
  if (direct) return direct;
  const hit = (item?.references || []).find((ref) => /κωδικός σύμβασης/i.test(String(ref?.label || '')));
  return normalizeAdamForLookup(hit?.value || '');
}

/** Παλιές αναφορές κράτησαν τον κωδικό μόνο στις αναφορές και έβαζαν όλες τις γραμμές στο 0. */
function backfillReviewContractAdams(review, formData) {
  if (!review?.items?.length) return review;
  let changed = false;
  const items = review.items.map((item) => {
    if (!CONTRACT_AMOUNT_FIELDS.has(item?.fieldId) || item.chainAdam) return item;
    if (normalizeAdamForLookup(item.contractAdam)) return item;
    const adam = reviewItemContractAdam(item);
    if (!adam) return item;
    changed = true;
    const rowIndex = (formData?.contracts || []).findIndex(
      (row) => normalizeAdamForLookup(row?.khmdhsAdam) === adam
    );
    return {
      ...item,
      contractAdam: adam,
      contractIndex: rowIndex >= 0 ? rowIndex : item.contractIndex,
    };
  });
  return changed ? { ...review, items } : review;
}

/** Σε «Μια Σύμβαση» το κοινό πεδίο ανήκει μόνο στη σύμβαση της κάρτας. */
function singleContractScalarMatchesItem(formData, item) {
  const itemAdam = reviewItemContractAdam(item);
  if (!itemAdam) return true;
  const cardAdam = normalizeAdamForLookup(formData?.khmdhsAdam || '');
  if (!cardAdam) return true;
  return itemAdam === cardAdam;
}

function readContractReviewField(formData, item, rowField, scalarField) {
  const rowIndex = contractRowIndexForReviewItem(formData, item);
  if (rowIndex != null) {
    return String(formData.contracts[rowIndex]?.[rowField] || '').trim();
  }
  if (isMultipleContractsForm(formData?.implementationForm)) return '';
  if (!singleContractScalarMatchesItem(formData, item)) return '';
  return String(formData?.[scalarField] || '').trim();
}

function patchContractReviewField(formData, item, rowField, scalarField, value) {
  const rowIndex = contractRowIndexForReviewItem(formData, item);
  if (rowIndex != null) {
    const contracts = [...(formData.contracts || [])];
    contracts[rowIndex] = { ...contracts[rowIndex], [rowField]: value };
    return { contracts };
  }
  if (isMultipleContractsForm(formData?.implementationForm)) return null;
  if (!singleContractScalarMatchesItem(formData, item)) return null;
  return { [scalarField]: value };
}

function readSupplementaryField(formData, item, fieldKey) {
  const rowKey = fieldKey === 'supplementaryAmount' ? 'amount' : 'date';
  if (item?.chainAdam) {
    const idx = findSupplementaryRowIndex(formData, item.chainAdam);
    if (idx >= 0) return String(formData.supplementaryContracts[idx]?.[rowKey] || '').trim();
  }
  if (item?.supplementaryIndex != null) {
    return String(formData.supplementaryContracts?.[item.supplementaryIndex]?.[rowKey] || '').trim();
  }
  return '';
}

function patchSupplementaryField(formData, item, value) {
  if (!item) return null;
  const rowKey = item.fieldId === 'supplementaryAmount' ? 'amount' : 'date';
  const supp = [...(formData.supplementaryContracts || [])];
  let idx = item.chainAdam ? findSupplementaryRowIndex(formData, item.chainAdam) : -1;
  if (idx < 0 && item.supplementaryIndex != null) idx = item.supplementaryIndex;
  if (idx < 0 || !supp[idx]) {
    const adam = String(item.chainAdam || '').trim();
    if (!adam) return null;
    supp.push({
      date: '',
      amount: '',
      comments: '',
      khmdhsAdam: adam,
      khmdhsDerived: true,
      [rowKey]: value,
    });
    return { supplementaryContracts: supp, hasSupplementaryContracts: true };
  }
  supp[idx] = { ...supp[idx], [rowKey]: value };
  return { supplementaryContracts: supp, hasSupplementaryContracts: true };
}

function supplementaryChainAdam(item, formData) {
  if (item?.chainAdam) return item.chainAdam;
  const idx = item?.supplementaryIndex;
  if (idx == null || !formData) return '';
  return String(formData.supplementaryContracts?.[idx]?.khmdhsAdam || '').trim();
}

function planRoleForContractAdam(formData, adam) {
  const want = normalizeAdamForLookup(adam);
  if (!want) return '';
  const found = (formData?.khmdhsSymvChainPlan?.items || []).find(
    (entry) => normalizeAdamForLookup(entry?.adam) === want
  );
  return String(found?.role || '').trim();
}

function contractTitleForAdam(formData, adam) {
  const want = normalizeAdamForLookup(adam);
  if (!want) return '';
  const snaps = formData?.khmdhsAdamChainMeta?.contractSnapshotsByAdam || {};
  const snap = snaps[want] || snaps[adam];
  if (snap?.title) return String(snap.title);
  const histories = [
    ...(formData?.khmdhsContractChainHistory || []),
    ...((formData?.contracts || []).flatMap((row) => row?.khmdhsContractChainHistory || [])),
  ];
  const hit = histories.find((entry) => normalizeAdamForLookup(entry?.adam) === want);
  return String(hit?.snapshot?.title || hit?.title || hit?.label || '');
}

/**
 * Ποσό/ημερομηνία σύμβασης ζητιούνται μόνο για κύρια ή παράλληλη σύμβαση.
 * Ενδιάμεσος κρίκος, παράταση ή αποκλεισμός δεν είναι δεύτερη σύμβαση της κάρτας.
 */
export function isNonContractAmountDeferred(review, item, formData) {
  if (!item) return false;
  if (
    item.fieldId !== 'contractAmount'
    && item.fieldId !== 'contractDate'
    && item.fieldId !== 'contractEndDate'
  ) {
    return false;
  }
  const adam = reviewItemContractAdam(item) || normalizeAdamForLookup(item.chainAdam);
  if (!adam) return false;

  const role = planRoleForContractAdam(formData, adam);
  if (role === 'main' || role === 'parallel') return false;
  if (role && role !== 'main' && role !== 'parallel') return true;

  const kind = review?.resolutions?.[chainKindReviewResolutionKey(adam)]?.value;
  if (
    kind === 'other'
    || kind === 'programmatic'
    || kind === 'extension'
    || kind === 'ape'
    || kind === 'modification'
  ) {
    return true;
  }
  if (isProgrammaticContractTitle(contractTitleForAdam(formData, adam))) return true;
  return false;
}

/** Ποσό/ημ/νία συμπληρωματικής — μόνο μετά τον χαρακτηρισμό της πράξης */
export function isSupplementaryFieldDeferred(review, item, formData) {
  if (!item) return false;
  if (item.fieldId !== 'supplementaryAmount' && item.fieldId !== 'supplementaryDate') return false;
  const adam = supplementaryChainAdam(item, formData);
  if (!adam) return false;
  const choice = review?.resolutions?.[chainKindReviewResolutionKey(adam)];
  // Αποκλεισμός από κατανομή SYMV (παλιά κενή value ή σημείωση).
  const note = String(choice?.note || '');
  if (note.includes('Αποκλείστηκε στη κατανομή SYMV')) return true;
  if (choice?.value && choice.value !== 'modification') return true;
  const kindItem = getReviewItem(review, 'chainKindReview', null, null, adam);
  if (kindItem && !choice) return true;
  return false;
}

export function getReviewItem(review, fieldId, contractIndex = null, supplementaryIndex = null, chainAdam = null) {
  if (!review?.items?.length || !fieldId) return null;
  const normChain = chainAdam != null ? normalizeAdamForLookup(chainAdam) : null;
  return review.items.find((item) => {
    if (item.fieldId !== fieldId) return false;
    if (normChain != null) return normalizeAdamForLookup(item.chainAdam) === normChain;
    if (item.chainAdam) return false;
    if (supplementaryIndex != null) return item.supplementaryIndex === supplementaryIndex;
    if (contractIndex != null) return item.contractIndex === contractIndex;
    return item.contractIndex == null && item.supplementaryIndex == null;
  }) || null;
}

function emptyReviewBase() {
  return {
    items: [],
    hasActionRequired: false,
    generatedAt: null,
    context: null,
    acknowledgedAt: null,
    acknowledgedFieldIds: [],
    resolutions: {},
    resolutionHistory: [],
  };
}

function filterReviewItemsByExcludedAdams(items, excludedAdams) {
  const excluded = excludedAdams instanceof Set ? excludedAdams : new Set(excludedAdams || []);
  if (!excluded.size) return items;
  return (items || []).filter((item) => {
    if (item?.chainAdam && excluded.has(normalizeAdamForLookup(item.chainAdam))) return false;
    return true;
  });
}

/** Κρατά μόνο επιλύσεις που αντιστοιχούν σε υπάρχοντα review items */
export function pruneResolutionsToItems(review) {
  if (!review) return review;
  const itemKeys = new Set();
  (review.items || []).forEach((item) => {
    const key = reviewItemKey(item);
    const legacy = legacyReviewItemKey(item);
    if (key) itemKeys.add(key);
    if (legacy) itemKeys.add(legacy);
  });
  const resolutions = {};
  Object.entries(review.resolutions || {}).forEach(([key, val]) => {
    if (itemKeys.has(key)) resolutions[key] = val;
  });
  const acknowledgedFieldIds = (review.acknowledgedFieldIds || []).filter((k) => itemKeys.has(k));
  return { ...review, resolutions, acknowledgedFieldIds };
}

/** Αφαιρεί επιλύσεις για πράξεις που δεν υπάρχουν πλέον στην αλυσίδα */
export function pruneResolutionsByChainAdams(review, chainAdams = []) {
  if (!review) return review;
  const adamSet = new Set((chainAdams || []).map(normalizeAdamForLookup).filter(Boolean));
  if (!adamSet.size) return review;

  const resolutions = { ...(review.resolutions || {}) };
  Object.keys(resolutions).forEach((key) => {
    if (key.startsWith('chainKindReview::')) {
      const adam = normalizeAdamForLookup(key.slice('chainKindReview::'.length));
      if (!adamSet.has(adam)) delete resolutions[key];
      return;
    }
    const parts = key.split('::');
    const maybeAdam = parts[parts.length - 1];
    if (
      parts[0]?.startsWith('supplementary')
      && maybeAdam
      && !maybeAdam.startsWith('supp')
      && !adamSet.has(normalizeAdamForLookup(maybeAdam))
    ) {
      delete resolutions[key];
    }
  });

  const acknowledgedFieldIds = (review.acknowledgedFieldIds || []).filter((k) => {
    if (resolutions[k] != null) return true;
    return (review.items || []).some((item) => reviewItemKey(item) === k);
  });
  return { ...review, resolutions, acknowledgedFieldIds };
}

/**
 * Συγχώνευση αναφοράς μετά από ανάκτηση ΚΗΜΔΗΣ — διατηρεί επιλύσεις χρήστη όπου ισχύουν.
 */
export function mergeKhmdhsReviewAfterFetch(existing, incoming, form, {
  contractIndex = null,
  singleContractRefresh = false,
} = {}) {
  const excluded = new Set(
    (form?.khmdhsUserEdits?.excludedChainAdams || []).map(normalizeAdamForLookup).filter(Boolean)
  );
  const incomingItems = filterReviewItemsByExcludedAdams(incoming?.items || [], excluded);
  const filteredIncoming = incomingItems.length
    ? { ...incoming, items: incomingItems }
    : incoming;
  // Η νέα αναφορά κρατά τον κωδικό σύμβασης στις αναφορές. Αν δεν περάσει
  // στο πεδίο πριν τη συγχώνευση, η επιβεβαίωση μένει σε άλλο κλειδί και χάνεται.
  const existingReady = existing ? backfillReviewContractAdams(existing, form) : existing;
  const incomingReady = filteredIncoming?.items
    ? {
      ...filteredIncoming,
      items: backfillReviewContractAdams({ items: filteredIncoming.items }, form).items,
    }
    : filteredIncoming;

  let merged = mergeDataQualityReviews(existingReady, incomingReady, {
    contractIndex,
    singleContractRefresh,
  });
  merged = pruneResolutionsToItems(merged);
  merged = pruneResolutionsByChainAdams(merged, collectAllChainAdams(form));
  return merged;
}

/** Μία εγγραφή χαρακτηρισμού ανά ΑΔΑΜ — αποφυγή διπλοτύπων από παράλληλα fetches */
function dedupeChainKindReviewItems(items) {
  const seen = new Set();
  return (items || []).filter((item) => {
    if (item?.fieldId !== 'chainKindReview' || !item.chainAdam) return true;
    const key = normalizeAdamForLookup(item.chainAdam);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Η επίλυση ακολουθεί τη σύμβαση (ΑΔΑΜ), όχι τη θέση στη λίστα.
 * Αλλιώς, αν αλλάξει η σειρά, η επιβεβαίωση της μίας κολλάει στην άλλη
 * και η σωστή ξαναζητιέται.
 */
function resolutionForMergedItem(base, item) {
  if (!item?.fieldId) return null;
  const adam = reviewItemContractAdam(item);
  if (adam) {
    const previous = (base.items || []).find((old) => (
      old.fieldId === item.fieldId
      && reviewItemContractAdam(old) === adam
    ));
    if (previous) {
      const carried = getReviewResolution(base, previous);
      if (carried) return carried;
    }
    const indexKey = legacyReviewItemKey(item) || reviewItemKey(item);
    const indexOwner = (base.items || []).find((old) => (
      old.fieldId === item.fieldId
      && (legacyReviewItemKey(old) === indexKey || reviewItemKey(old) === indexKey)
    ));
    const ownerAdam = reviewItemContractAdam(indexOwner);
    if (ownerAdam && ownerAdam !== adam) return null;
  }
  return getReviewResolution(base, item);
}

export function mergeDataQualityReviews(existing, incoming, {
  contractIndex = null,
  singleContractRefresh = false,
} = {}) {
  const existingWithAdams = existing && typeof existing === 'object'
    ? backfillReviewContractAdams(existing, null)
    : existing;
  const alignedExisting = existingWithAdams && typeof existingWithAdams === 'object'
    ? alignReviewResolutionsToContractAdams(existingWithAdams)
    : existingWithAdams;
  const base = alignedExisting && typeof alignedExisting === 'object'
    ? {
      ...alignedExisting,
      items: [...(alignedExisting.items || [])],
      resolutions: { ...(alignedExisting.resolutions || {}) },
      resolutionHistory: [...(alignedExisting.resolutionHistory || [])],
      acknowledgedFieldIds: [...(alignedExisting.acknowledgedFieldIds || [])],
    }
    : emptyReviewBase();

  const incomingItems = Array.isArray(incoming?.items)
    ? backfillReviewContractAdams({ items: incoming.items }, null).items
    : [];
  if (!incomingItems.length) return base;

  const tagged = incomingItems.map((item) => {
    if (contractIndex == null) return item;
    if (item.supplementaryIndex != null) {
      return { ...item, contractIndex };
    }
    if (
      item.fieldId === 'contractDate'
      || item.fieldId === 'contractAmount'
      || item.fieldId === 'chainKindReview'
    ) {
      // Η παράλληλη σύμβαση έχει ήδη δικό της δείκτη και ΑΔΑΜ.
      // Αν μπει παντού ο δείκτης της ανάκτησης, δύο συμβάσεις μοιράζονται
      // την ίδια επίλυση και το ποσό της μίας σβήνει το ποσό της άλλης.
      if (item.contractIndex != null || reviewItemContractAdam(item)) return item;
      return { ...item, contractIndex };
    }
    return item;
  });

  const replaceKeys = new Set(tagged.map(reviewItemKey));
  let kept;
  if (singleContractRefresh) {
    kept = [];
  } else if (contractIndex != null) {
    kept = (base.items || []).filter((item) => {
      if (replaceKeys.has(reviewItemKey(item))) return false;
      if (item.contractIndex === contractIndex) return false;
      return true;
    });
  } else {
    kept = (base.items || []).filter((item) => !replaceKeys.has(reviewItemKey(item)));
  }

  const mergedItems = dedupeChainKindReviewItems([...kept, ...tagged]);
  const resolutions = {};
  mergedItems.forEach((item) => {
    const key = reviewItemKey(item);
    const carried = resolutionForMergedItem(base, item);
    if (carried) resolutions[key] = carried;
  });
  const acknowledgedFieldIds = (base.acknowledgedFieldIds || []).filter((k) => (
    resolutions[k] || mergedItems.some((item) => reviewItemKey(item) === k)
  ));
  Object.keys(resolutions).forEach((key) => {
    if (!acknowledgedFieldIds.includes(key)) acknowledgedFieldIds.push(key);
  });

  return {
    ...base,
    items: mergedItems,
    resolutions,
    acknowledgedFieldIds,
    generatedAt: incoming.generatedAt || new Date().toISOString(),
    context: incoming.context || base.context,
    hasActionRequired: mergedItems.some(
      (item) => item.status === KHMDHS_REVIEW_STATUS.NEEDS_REVIEW
        || item.status === KHMDHS_REVIEW_STATUS.MISSING
    ),
  };
}

/** Τρέχον συμβατικό ποσό (με ΦΠΑ) από τη φόρμα — για επαναϋπολογισμό ενταλμάτων. */
export function resolveFormContractAmountGrossForPayments(formData, contractIndex = null) {
  return resolveEffectivePayableAmountGrossForPayments(formData, contractIndex);
}

function paymentsReferenceAmount(item) {
  const ref = (item?.references || []).find((r) => /τελικό πληρωτέο|συμβατικό ποσό/i.test(String(r?.label || '')));
  if (!ref?.value) return null;
  return parseGreekAmountString(ref.value);
}

function paymentsItemChanged(before, after) {
  if (!before || !after) return false;
  const beforeRecon = before.paymentsReconciliation;
  const afterRecon = after.paymentsReconciliation;
  if (!beforeRecon || !afterRecon) {
    const refBefore = paymentsReferenceAmount(before);
    const refAfter = paymentsReferenceAmount(after);
    if (refBefore != null && refAfter != null) {
      return Math.abs(refBefore - refAfter) > 0.5;
    }
    return false;
  }
  if (!!beforeRecon.coFinancingPattern !== !!afterRecon.coFinancingPattern) return true;
  if (Math.abs((beforeRecon.rawTotalGross || 0) - (afterRecon.rawTotalGross || 0)) > 0.01) return true;
  if (Math.abs((beforeRecon.estimatedContractorPaymentGross || 0) - (afterRecon.estimatedContractorPaymentGross || 0)) > 0.01) {
    return true;
  }
  const refBefore = paymentsReferenceAmount(before);
  const refAfter = paymentsReferenceAmount(after);
  if (refBefore != null && refAfter != null && Math.abs(refBefore - refAfter) > 0.5) return true;
  return false;
}

function clearStaleItemAcknowledgment(review, item) {
  const key = reviewItemKey(item);
  const ack = new Set(review.acknowledgedFieldIds || []);
  ack.delete(key);
  const resolutions = { ...(review.resolutions || {}) };
  delete resolutions[key];
  return { ...review, acknowledgedFieldIds: [...ack], resolutions };
}

/** Ενημέρωση ειδοποιήσεων που εξαρτώνται από το τρέχον συμβατικό ποσό. */
export function refreshAmountDependentReviewItems(review, formData) {
  if (!review?.items?.length || !formData) return review;

  let nextReview = review;
  const items = review.items.map((item) => {
    if (item.fieldId !== 'paymentsReconciliation') return item;

    const formGross = resolveFormContractAmountGrossForPayments(formData, item.contractIndex);
    if (formGross == null) return item;

    const apeRaw = item.contractIndex != null
      ? resolveStoredApeAmount(formData, item.contractIndex)
      : resolveStoredApeAmount(formData);

    const refreshed = rebuildPaymentsReconciliationItem(item, {
      formData,
      formContractAmountGross: formGross,
      apeAmount: apeRaw,
    });

    if (paymentsItemChanged(item, refreshed)) {
      const key = reviewItemKey(item);
      const resolution = nextReview?.resolutions?.[key];
      const hadPaymentClassification = resolution?.value === 'classified'
        || !!(resolution?.meta?.paymentRoles && Object.keys(resolution.meta.paymentRoles).length);
      const acknowledgedExceed = resolution?.meta?.acknowledgedPayableExceeds === true;
      const nowClassified = !refreshed.paymentsReconciliation?.needsClassification
        && !refreshed.paymentsReconciliation?.needsReview
        && refreshed.paymentsReconciliation?.hasUserClassification;
      if (!(hadPaymentClassification && (nowClassified || acknowledgedExceed))) {
        nextReview = clearStaleItemAcknowledgment(nextReview, item);
      }
    }
    return refreshed;
  });

  return { ...nextReview, items };
}

export function reconcileReviewState(review, formData) {
  if (!review) return review;
  review = backfillReviewContractAdams(review, formData);
  review = restoreContractResolutionsRewrittenByRowOrder(review, formData);
  review = restoreAppliedPlanContractAmounts(review, formData);
  review = alignReviewResolutionsToContractAdams(review, formData);
  let syncedForm = syncFormFromSupplementaryResolutions(formData, review);
  let synced = syncSupplementaryResolutionsToFormValues(review, syncedForm);
  const refreshed = refreshAmountDependentReviewItems(synced, syncedForm);
  return {
    ...refreshed,
    hasActionRequired: getUnresolvedReviewItems(refreshed, syncedForm).length > 0,
  };
}

/** Γράφει στην φόρμα ποσά/ημ/νίες συμπληρωματικής από ήδη αποθηκευμένες επιλύσεις (μετά χαρακτηρισμό). */
function syncFormFromSupplementaryResolutions(formData, review) {
  if (!review?.items?.length || !formData) return formData;
  let next = formData;
  let changed = false;

  (review.items || []).forEach((item) => {
    if (item.fieldId !== 'supplementaryAmount' && item.fieldId !== 'supplementaryDate') return;

    const adam = supplementaryChainAdam(item, next) || item.chainAdam;
    if (!adam) return;
    if (review?.resolutions?.[chainKindReviewResolutionKey(adam)]?.value !== 'modification') return;

    const resVal = review?.resolutions?.[reviewItemKey(item)]?.value;
    if (!String(resVal || '').trim()) return;
    if (String(getFormValueForReviewItem(next, item) || '').trim()) return;

    const patch = buildReviewFieldPatch(next, item, resVal);
    if (patch) {
      next = { ...next, ...patch };
      changed = true;
    }
  });

  return changed ? next : formData;
}

/** Ευθυγράμμιση επιλύσεων ποσού/ημ/νίας συμπληρωματικής με τις τιμές της φόρμας (μετά χαρακτηρισμό). */
function syncSupplementaryResolutionsToFormValues(review, formData) {
  if (!review?.items?.length || !formData) return review;
  let next = review;

  (review.items || []).forEach((item) => {
    if (item.fieldId !== 'supplementaryAmount' && item.fieldId !== 'supplementaryDate') return;

    const adam = supplementaryChainAdam(item, formData) || item.chainAdam;
    if (!adam) return;

    const kindKey = chainKindReviewResolutionKey(adam);
    if (next.resolutions?.[kindKey]?.value !== 'modification') return;

    const formVal = getFormValueForReviewItem(formData, item);
    if (!String(formVal || '').trim()) return;

    const key = reviewItemKey(item);
    const existing = next.resolutions?.[key];
    if (
      existing
      && normalizeReviewFieldValue(item, existing.value) === normalizeReviewFieldValue(item, formVal)
    ) {
      return;
    }

    next = resolveReviewItem(next, item, {
      value: formVal,
      source: existing?.source || KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
    });
  });

  return next;
}

export function normalizeReviewFieldValue(item, value) {
  if (value == null || value === '') return '';
  const fid = item?.fieldId || '';
  if (fid.includes('Amount') || fid === 'projectBudget') {
    return normalizeAmountForCompare(String(value));
  }
  if (fid.includes('Date') || fid === 'contractProcessStartDate') {
    const s = String(value).trim();
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return s.slice(0, 10);
  }
  return String(value).trim();
}

function confirmedReviewFieldSticksWhenBlank(fieldId) {
  return fieldId === 'contractAmount'
    || fieldId === 'contractDate'
    || fieldId === 'contractEndDate'
    || fieldId === 'projectBudget'
    || fieldId === 'assignmentProcedure'
    || fieldId === 'contractProcessStartDate';
}

export function isReviewItemResolved(review, formData, item) {
  if (!item) return true;
  if (item.status === KHMDHS_REVIEW_STATUS.COMPLETE) return true;

  const key = reviewItemKey(item);
  const resolution = getReviewResolution(review, item);

  if (item.fieldId === 'chainKindReview') {
    return !!resolution;
  }

  if (item.fieldId === 'paymentsReconciliation') {
    const liveRecon = computePaymentsReconciliationFromForm(formData, item);
    const roles = mergePaymentRolesFromProject(formData, review, item);
    const active = (liveRecon?.entries || []).filter((e) => e?.active && e?.adam);
    if (!liveRecon?.needsClassification && !liveRecon?.needsReview) return true;
    if (active.length === 0) return !!resolution;
    const allClassified = active.every((e) => roles[String(e.adam || '').trim().toUpperCase()]);
    if (!allClassified) return false;
    if (liveRecon?.countableExceedsContract) {
      return !!(resolution?.meta?.acknowledgedPayableExceeds
        && (resolution?.meta?.paymentRoles || resolution?.value === 'classified'));
    }
    return !!(resolution?.meta?.paymentRoles || resolution?.value === 'classified');
  }

  if (isSupplementaryFieldDeferred(review, item, formData)) return true;
  if (isNonContractAmountDeferred(review, item, formData)) return true;

  if (resolution?.value != null && String(resolution.value).trim() !== '') {
    if (item.fieldId === 'supplementaryAmount' || item.fieldId === 'supplementaryDate') {
      const adam = supplementaryChainAdam(item, formData) || item.chainAdam;
      if (adam && review?.resolutions?.[chainKindReviewResolutionKey(adam)]?.value === 'modification') {
        return true;
      }
    }
    // Για acknowledge-type items, οποιαδήποτε αποθηκευμένη τιμή επίλυσης σημαίνει επιβεβαίωση.
    if (getReviewFieldInputKind(item) === 'acknowledge') return true;
    const formVal = getFormValueForReviewItem(formData, item);
    const sameForm = normalizeReviewFieldValue(item, formVal)
      === normalizeReviewFieldValue(item, resolution.value);
    // Κενό πεδίο μετά από ανάκτηση δεν ακυρώνει επιβεβαίωση που ήδη δόθηκε.
    const blankAfterFetch = !String(formVal || '').trim()
      && confirmedReviewFieldSticksWhenBlank(item.fieldId);
    if (sameForm || blankAfterFetch) {
      // Η πρόταση του ΚΗΜΔΗΣ άλλαξε — ζητάμε ξανά επιβεβαίωση, μία φορά.
      if (getResolutionConflict(review, item)) return false;
      return true;
    }
    // Μετά χαρακτηρισμό τροποποίησης: η φόρμα έχει υπολογισμένη διαφορά, η επίλυση μπορεί
    // να κρατά το ποσό που πληκτολόγησε ο χρήστης (π.χ. «νέο σύνολο») — δεν ξανα-εμφανίζουμε το βήμα.
    if (
      (item.fieldId === 'supplementaryAmount' || item.fieldId === 'supplementaryDate')
      && String(formVal || '').trim()
    ) {
      const adam = supplementaryChainAdam(item, formData) || item.chainAdam;
      if (adam && review?.resolutions?.[chainKindReviewResolutionKey(adam)]?.value === 'modification') {
        return true;
      }
    }
    return false;
  }

  const ack = new Set(review?.acknowledgedFieldIds || []);
  if (item.status === KHMDHS_REVIEW_STATUS.NEEDS_REVIEW && ack.has(key)) {
    // Τα informational items (paymentsReconciliation κ.ά.) δεν έχουν form value —
    // αρκεί η επιβεβαίωση από τον χρήστη (acknowledgment) για να θεωρηθούν επιλυμένα.
    const noFormValue = ['chainKindReview'];
    return !!getFormValueForReviewItem(formData, item) || noFormValue.includes(item.fieldId);
  }

  if (item.status === KHMDHS_REVIEW_STATUS.MISSING) {
    return !!getFormValueForReviewItem(formData, item);
  }

  return false;
}

export function khmdhsFieldRequiresManualInput(review, fieldId, contractIndex = null, supplementaryIndex = null, formData = null) {
  const item = getReviewItem(review, fieldId, contractIndex, supplementaryIndex);
  if (!item) return false;
  if (formData && isReviewItemResolved(review, formData, item)) return false;
  return item.status === KHMDHS_REVIEW_STATUS.MISSING
    || item.status === KHMDHS_REVIEW_STATUS.NEEDS_REVIEW;
}

export function supplementaryReviewLocked(review, fieldId, supplementaryIndex, formData = null) {
  const item = getReviewItem(review, fieldId, null, supplementaryIndex);
  if (!item) return false;
  if (item.status === KHMDHS_REVIEW_STATUS.COMPLETE) return true;
  if (formData && isReviewItemResolved(review, formData, item)) return true;
  return false;
}

export function getFormValueForReviewItem(formData, item) {
  if (!formData || !item) return '';
  const { fieldId, contractIndex } = item;
  if (fieldId === 'projectBudget') return String(formData.projectBudget || '').trim();
  if (fieldId === 'assignmentProcedure') return String(formData.assignmentProcedure || '').trim();
  if (fieldId === 'contractProcessStartDate') {
    return String(formData.contractProcessStartDate || '').trim();
  }
  if (fieldId === 'contractDate') {
    return readContractReviewField(formData, item, 'date', 'contractDate');
  }
  if (fieldId === 'contractAmount') {
    return readContractReviewField(formData, item, 'amount', 'contractAmount');
  }
  if (fieldId === 'contractEndDate') {
    return readContractReviewField(formData, item, 'contractEndDate', 'contractEndDate');
  }
  if (fieldId === 'supplementaryAmount') {
    return readSupplementaryField(formData, item, 'supplementaryAmount');
  }
  if (fieldId === 'supplementaryDate') {
    return readSupplementaryField(formData, item, 'supplementaryDate');
  }
  return '';
}

export function getUnresolvedReviewItems(review, formData) {
  if (!review?.items?.length) return [];
  const aligned = formData
    ? alignReviewResolutionsToContractAdams(
      restoreAppliedPlanContractAmounts(
        restoreContractResolutionsRewrittenByRowOrder(
          backfillReviewContractAdams(review, formData),
          formData
        ),
        formData
      ),
      formData
    )
    : review;
  return aligned.items.filter((item) => {
    if (isSupplementaryFieldDeferred(aligned, item, formData)) return false;
    if (isNonContractAmountDeferred(aligned, item, formData)) return false;
    return !isReviewItemResolved(aligned, formData, item);
  });
}

export function getUserResolvedReviewItems(review, formData) {
  if (!review?.items?.length) return [];
  return review.items.filter((item) => {
    const key = reviewItemKey(item);
    const userClassifiedPayments = item.fieldId === 'paymentsReconciliation'
      && (() => {
        const liveRecon = computePaymentsReconciliationFromForm(formData, item);
        return !!(liveRecon?.hasUserClassification && !liveRecon?.needsClassification);
      })();

    if (item.status === KHMDHS_REVIEW_STATUS.COMPLETE && !userClassifiedPayments) return false;
    if (!isReviewItemResolved(review, formData, item)) return false;
    if (getReviewResolution(review, item)) return true;
    return userClassifiedPayments;
  });
}

export function getKhmdhsCompleteReviewItems(review) {
  return (review?.items || []).filter((item) => item.status === KHMDHS_REVIEW_STATUS.COMPLETE);
}

export function getResolutionConflict(review, item) {
  const res = getReviewResolution(review, item);
  if (!res?.khmdhsSuggestedValue) return null;
  const newSuggested = parseReviewDisplayValue(item);
  if (!newSuggested) return null;
  if (normalizeReviewFieldValue(item, newSuggested)
    !== normalizeReviewFieldValue(item, res.khmdhsSuggestedValue)) {
    return {
      previousSuggestion: res.khmdhsSuggestedValue,
      currentSuggestion: newSuggested,
    };
  }
  return null;
}

export function formatResolutionSourceLabel(source) {
  switch (source) {
    case KHMDHS_RESOLUTION_SOURCE.KHMDHS_APPLIED:
      return 'Πρόταση ΚΗΜΔΗΣ';
    case KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED:
      return 'Επιβεβαιώθηκε με έγγραφα';
    case KHMDHS_RESOLUTION_SOURCE.USER_MANUAL:
      return 'Χειροκίνητη καταχώριση';
    default:
      return 'Επιλύθηκε';
  }
}

export function formatResolutionDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('el-GR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
    });
  } catch {
    return '';
  }
}

function metaWithoutCharacterizationAlign(meta) {
  if (!meta || typeof meta !== 'object') return null;
  if (!meta.alignedFromCharacterization) return meta;
  const next = { ...meta };
  delete next.alignedFromCharacterization;
  return Object.keys(next).length ? next : null;
}

export function resolveReviewItem(review, item, { value = '', source, resolvedBy = '', note = '', meta = null } = {}) {
  if (!review || !item) return review;
  const key = reviewItemKey(item);
  const prev = getReviewResolution(review, item);
  const resolutions = { ...(review.resolutions || {}) };
  const legacy = legacyReviewItemKey(item);
  if (legacy && legacy !== key) delete resolutions[legacy];
  resolutions[key] = {
    value: value != null ? String(value) : '',
    source: source || KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
    resolvedAt: new Date().toISOString(),
    resolvedBy,
    khmdhsStatusAtResolve: item.status,
    khmdhsSuggestedValue: parseReviewDisplayValue(item) || String(item.displayValue || '').replace(/\s*€\s*$/i, '').trim(),
    label: item.label || '',
    note: note || '',
    // Νέα επιβεβαίωση του υπαλλήλου ακυρώνει το σημάδι «το έβαλε ο χαρακτηρισμός».
    meta: meta && typeof meta === 'object' ? meta : metaWithoutCharacterizationAlign(prev?.meta),
  };
  const history = [
    ...(review.resolutionHistory || []),
    {
      key,
      action: prev ? 'updated' : 'created',
      at: new Date().toISOString(),
      oldValue: prev?.value || '',
      newValue: value != null ? String(value) : '',
      user: resolvedBy,
    },
  ].slice(-100);

  return {
    ...review,
    resolutions,
    resolutionHistory: history,
    acknowledgedFieldIds: [
      ...new Set([...(review.acknowledgedFieldIds || []), key]),
    ],
  };
}

export function revokeReviewResolution(review, key) {
  if (!review || !key) return review;
  const resolutions = { ...(review.resolutions || {}) };
  delete resolutions[key];
  const acknowledgedFieldIds = (review.acknowledgedFieldIds || []).filter((k) => k !== key);
  const history = [
    ...(review.resolutionHistory || []),
    { key, action: 'revoked', at: new Date().toISOString(), oldValue: '', newValue: '', user: '' },
  ].slice(-100);
  return { ...review, resolutions, acknowledgedFieldIds, resolutionHistory: history };
}

/** Επαναφορά τιμής φόρμας μετά από αναίρεση επίλυσης (όχι χαρακτηρισμός) */
export function revertScalarFieldForRevokedItem(formData, item, resolution) {
  if (!item || item.fieldId === 'chainKindReview') return null;
  const revertValue = resolution?.khmdhsSuggestedValue != null
    ? String(resolution.khmdhsSuggestedValue)
    : '';
  return buildReviewFieldPatch(formData, item, revertValue);
}

export function isChainKindReviewKey(key) {
  return String(key || '').startsWith('chainKindReview::');
}

export function validateKhmdhsDataQualityReview(formData) {
  const review = formData?.khmdhsDataQualityReview;
  if (!review?.hasActionRequired) return {};

  const errors = {};
  getUnresolvedReviewItems(review, formData).forEach((item) => {
    const key = reviewItemKey(item);
    if (item.status === KHMDHS_REVIEW_STATUS.MISSING) {
      let errKey = item.manualFieldKey;
      if (item.supplementaryIndex != null) {
        errKey = item.fieldId === 'supplementaryAmount'
          ? `supplementaryAmount${item.supplementaryIndex}`
          : `supplementaryDate${item.supplementaryIndex}`;
      } else if (item.contractIndex != null) {
        errKey = `${item.manualFieldKey}${item.contractIndex}`;
      }
      errors[errKey] = item.message || `Συμπληρώστε: ${item.label}`;
    } else if (item.status === KHMDHS_REVIEW_STATUS.NEEDS_REVIEW) {
      errors[`khmdhsReview_${key}`] = `Απαιτείται έλεγχος: ${item.label}`;
    }
  });

  if (Object.keys(errors).length && !errors.khmdhsDataQualityReview) {
    errors.khmdhsDataQualityReview = 'Υπάρχουν στοιχεία ΚΗΜΔΗΣ που χρειάζονται έλεγχο ή συμπλήρωση στην αναφορά.';
  }
  return errors;
}

export function acknowledgeDataQualityReview(review, acknowledgedFieldIds = [], formData = null) {
  if (!review) return null;
  const incoming = Array.isArray(acknowledgedFieldIds) ? acknowledgedFieldIds : [];
  const merged = new Set([...(review.acknowledgedFieldIds || []), ...incoming]);
  const next = {
    ...review,
    acknowledgedFieldIds: [...merged],
    acknowledgedAt: new Date().toISOString(),
  };
  if (formData) {
    return reconcileReviewState(next, formData);
  }
  return next;
}

export function countReviewItemsByStatus(review) {
  const counts = { complete: 0, needs_review: 0, missing: 0 };
  (review?.items || []).forEach((item) => {
    if (counts[item.status] != null) counts[item.status] += 1;
  });
  return counts;
}

const SECTION_ORDER = ['modification', 'contract', 'payments', 'case'];

function reviewItemDisplayPriority(item) {
  if (item?.fieldId === 'chainKindReview') return 0;
  if (item?.status === KHMDHS_REVIEW_STATUS.MISSING) return 1;
  if (item?.fieldId === 'paymentsReconciliation') return 4;
  if (item?.fieldId === 'supplementaryDate') return 2;
  if (item?.fieldId === 'supplementaryAmount') return 3;
  return 2;
}

/** Σύντομος οδηγός ενέργειας για ειδοποιήσεις / FAB */
export function getReviewItemUserGuide(item) {
  if (!item) {
    return { title: '', hint: '', cta: 'Άνοιγμα', priority: 99, icon: '📋' };
  }

  if (item.fieldId === 'chainKindReview') {
    const adam = item.chainAdam || extractKhmdhsAdamFromItem(item) || '';
    return {
      title: 'Χαρακτηρισμός εγγράφου',
      hint: adam
        ? `Δηλώστε τι είναι το ${adam} (συμπληρωματική, παράταση κ.λπ.)`
        : 'Επιλέξτε τι είδους έγγραφο είναι αυτή η πράξη',
      cta: 'Χαρακτηρισμός',
      priority: 0,
      icon: '🏷️',
    };
  }

  if (item.fieldId === 'paymentsReconciliation') {
    return {
      title: 'Έλεγχος ενταλμάτων πληρωμής',
      hint: 'Το ΚΗΜΔΗΣ δηλώνει ποσά στους κωδικούς PAY που μπορεί να μην είναι τα ποσά των ενταλμάτων. Ελέγξτε κάθε έγγραφο.',
      cta: 'Έλεγχος',
      priority: 4,
      icon: '💳',
    };
  }

  if (item.status === KHMDHS_REVIEW_STATUS.MISSING) {
    return {
      title: item.label || 'Συμπλήρωση στοιχείου',
      hint: 'Δεν βρέθηκε στο ΚΗΜΔΗΣ — συμπληρώστε από τα έγγραφά σας',
      cta: 'Συμπλήρωση',
      priority: 1,
      icon: '✏️',
    };
  }

  if (item.status === KHMDHS_REVIEW_STATUS.NEEDS_REVIEW) {
    return {
      title: item.label || 'Έλεγχος στοιχείου',
      hint: 'Ελέγξτε την πρόταση ΚΗΜΔΗΣ και επιβεβαιώστε ή διορθώστε',
      cta: 'Έλεγχος',
      priority: 2,
      icon: '⚠️',
    };
  }

  return {
    title: item.label || 'Στοιχείο',
    hint: item.message || '',
    cta: 'Προβολή',
    priority: 50,
    icon: '📋',
  };
}

/**
 * Μοντέλο παρουσίασης κάρτας ελέγχου: μία ερώτηση + κύρια ενέργεια,
 * λεπτομέρειες (ποιος/πότε/κωδικός/context) σε moreLines για «Περισσότερα».
 * Δεν περιλαμβάνει πεδία επεξεργασίας.
 */
export function buildReviewItemCollapsedView(item, { review = null } = {}) {
  const guide = getReviewItemUserGuide(item);
  const action = getReviewActionDescriptor(item);
  const title = String(guide.title || item?.label || '').trim();
  const question = String(guide.hint || item?.message || title || 'Ελέγξτε το στοιχείο').trim();
  const primaryCta = String(action.saveLabel || guide.cta || 'Επιβεβαίωση').trim();
  const moreLines = [];
  const seen = new Set();

  const pushLine = (line) => {
    const text = String(line || '').trim();
    if (!text || text === question || seen.has(text)) return;
    seen.add(text);
    moreLines.push(text);
  };

  if (title && title !== question) {
    pushLine(title);
  }

  pushLine(buildReviewContextLine(item));

  if (item?.message) {
    pushLine(item.message);
  }

  const adam = extractKhmdhsAdamFromItem(item);
  if (adam) {
    pushLine(`Κωδικός: ${adam}`);
  }

  (item?.references || []).forEach((ref) => {
    if (ref?.label && ref?.value) {
      pushLine(`${ref.label}: ${ref.value}`);
    }
  });

  normalizeReviewSearchSteps(item, action).forEach((step, index) => {
    pushLine(`${index + 1}. ${step}`);
  });

  if (review && item) {
    const resolution = getReviewResolution(review, item);
    if (resolution) {
      if (resolution.resolvedBy) {
        pushLine(`Από: ${resolution.resolvedBy}`);
      }
      if (resolution.resolvedAt) {
        const when = formatResolutionDate(resolution.resolvedAt);
        if (when) pushLine(`Ημερομηνία: ${when}`);
      }
      if (resolution.source) {
        pushLine(formatResolutionSourceLabel(resolution.source));
      }
    }
  }

  let statusLabel = 'Έλεγχος';
  if (item?.fieldId === 'chainKindReview') {
    statusLabel = 'Επιλέξτε τύπο';
  } else if (item?.status === KHMDHS_REVIEW_STATUS.MISSING) {
    statusLabel = 'Λείπει';
  } else if (item?.status === KHMDHS_REVIEW_STATUS.COMPLETE) {
    statusLabel = 'Ολοκληρώθηκε';
  }

  return {
    question,
    title,
    primaryCta,
    moreLines,
    icon: guide.icon || '📋',
    statusLabel,
  };
}

/** Ταξινόμηση εκκρεμών — πρώτα χαρακτηρισμός εγγράφων, μετά συμπληρώσεις */
export function sortReviewItemsByUserPriority(items) {
  return [...(items || [])].sort((a, b) => {
    const pa = getReviewItemUserGuide(a).priority;
    const pb = getReviewItemUserGuide(b).priority;
    if (pa !== pb) return pa - pb;
    return String(a.label || '').localeCompare(String(b.label || ''), 'el');
  });
}

export function groupReviewItemsBySection(items) {
  const list = Array.isArray(items) ? items : [];
  const groups = new Map();
  list.forEach((item) => {
    const key = item.section || 'case';
    if (!groups.has(key)) {
      groups.set(key, {
        section: key,
        sectionLabel: item.sectionLabel || key,
        items: [],
      });
    }
    groups.get(key).items.push(item);
  });
  return SECTION_ORDER
    .filter((k) => groups.has(k))
    .map((k) => {
      const group = groups.get(k);
      return {
        ...group,
        items: [...group.items].sort(
          (a, b) => reviewItemDisplayPriority(a) - reviewItemDisplayPriority(b)
        ),
      };
    })
    .concat(
      [...groups.values()]
        .filter((g) => !SECTION_ORDER.includes(g.section))
        .map((g) => ({
          ...g,
          items: [...g.items].sort(
            (a, b) => reviewItemDisplayPriority(a) - reviewItemDisplayPriority(b)
          ),
        }))
    );
}

export function filterReviewItems(items, filter) {
  const list = Array.isArray(items) ? items : [];
  if (filter === 'all') return list;
  if (filter === 'complete') {
    return list.filter((i) => i.status === KHMDHS_REVIEW_STATUS.COMPLETE);
  }
  return list.filter(
    (i) => i.status === KHMDHS_REVIEW_STATUS.MISSING
      || i.status === KHMDHS_REVIEW_STATUS.NEEDS_REVIEW
  );
}

export function normalizeReviewSearchSteps(item, action = null) {
  if (Array.isArray(action?.steps) && action.steps.length) return action.steps;
  if (Array.isArray(item?.searchSteps)) return item.searchSteps;
  return [];
}

export function getReviewFieldInputKind(item) {
  if (!item) return 'text';
  const fieldId = String(item.fieldId || '');
  if (fieldId === 'chainKindReview') return 'chainKindReview';
  if (fieldId === 'paymentsReconciliation') return 'paymentClassification';
  if (fieldId === 'assignmentProcedure') return 'assignmentProcedure';
  if (fieldId.includes('Amount') || fieldId === 'projectBudget') return 'amount';
  if (fieldId.includes('Date') || fieldId === 'contractProcessStartDate') return 'date';
  return 'text';
}

export function getReviewFieldAnchorId(item) {
  if (!item?.fieldId) return '';
  const { fieldId, contractIndex, supplementaryIndex } = item;
  if (fieldId === 'chainKindReview') return 'khmdhs-chain-history';
  if (fieldId === 'supplementaryDate') return `khmdhs-supp-date-${supplementaryIndex ?? 0}`;
  if (fieldId === 'supplementaryAmount') return `khmdhs-supp-amount-${supplementaryIndex ?? 0}`;
  if (fieldId === 'contractDate') {
    return contractIndex != null ? `khmdhs-contract-date-${contractIndex}` : 'khmdhs-contract-date';
  }
  if (fieldId === 'contractAmount') {
    return contractIndex != null ? `khmdhs-contract-amount-${contractIndex}` : 'khmdhs-contract-amount';
  }
  if (fieldId === 'projectBudget') return 'khmdhs-project-budget';
  if (fieldId === 'assignmentProcedure') return 'khmdhs-assignment-procedure';
  if (fieldId === 'contractProcessStartDate') return 'khmdhs-process-start';
  return `khmdhs-field-${fieldId}`;
}

export function parseReviewDisplayValue(item) {
  const v = String(item?.displayValue || '').trim();
  if (!v) return '';
  const fid = item.fieldId || '';
  if (fid.includes('Amount') || fid === 'projectBudget') {
    return v.replace(/\s*€\s*$/i, '').trim();
  }
  if (fid.includes('Date') || fid === 'contractProcessStartDate') {
    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  }
  return v;
}

export function getInitialEditorValue(item, formData) {
  const current = getFormValueForReviewItem(formData, item);
  if (current) return current;
  return parseReviewDisplayValue(item);
}

export function getReviewActionDescriptor(item) {
  if (!item) return { type: 'none', verb: '', gotoLabel: 'Δείτε στη φόρμα' };
  if (item.fieldId === 'paymentsReconciliation') {
    return {
      type: 'paymentClassification',
      verb: 'Χαρακτηρισμός εγγράφων',
      gotoLabel: 'Δείτε εντάλματα',
      checkLabel: 'Επιβεβαιώνω τους χαρακτηρισμούς',
      saveLabel: 'Αποθήκευση χαρακτηρισμών',
      steps: normalizeReviewSearchSteps(item),
    };
  }
  if (item.fieldId === 'chainKindReview') {
    return {
      type: 'chainKindReview',
      verb: 'Χαρακτηρισμός εγγράφου',
      gotoLabel: 'Δείτε ιστορικό αλυσίδας',
      checkLabel: 'Επιβεβαιώνω τον χαρακτηρισμό',
      saveLabel: 'Αποθήκευση χαρακτηρισμού',
    };
  }
  if (item.fieldId === 'paymentsReconciliation') {
    return {
      type: 'acknowledge',
      verb: 'Έλεγχος ενταλμάτων',
      gotoLabel: 'Δείτε εντάλματα',
      checkLabel: 'Ελέγχθηκαν τα εντάλματα — τα ποσά είναι σωστά',
      saveLabel: 'Εντάξει — ελέγχθηκαν',
      steps: normalizeReviewSearchSteps(item),
    };
  }
  if (item.status === KHMDHS_REVIEW_STATUS.MISSING) {
    return {
      type: 'fill',
      verb: 'Συμπλήρωση',
      gotoLabel: 'Δείτε στη φόρμα',
      saveLabel: 'Αποθήκευση τιμής',
    };
  }
  if (item.status === KHMDHS_REVIEW_STATUS.NEEDS_REVIEW) {
    return {
      type: 'verify',
      verb: 'Έλεγχος',
      gotoLabel: 'Δείτε στη φόρμα',
      applyLabel: 'Χρήση πρότασης ΚΗΜΔΗΣ',
      saveLabel: 'Επιβεβαίωση',
    };
  }
  return { type: 'none', verb: '', gotoLabel: 'Δείτε στη φόρμα' };
}

export function canApplySuggestedReviewValue(item, formData) {
  if (!item?.displayValue) return false;
  if (item.fieldId === 'chainKindReview' || item.fieldId === 'assignmentProcedure') return false;
  const parsed = parseReviewDisplayValue(item);
  if (!parsed) return false;
  const current = getFormValueForReviewItem(formData, item);
  return normalizeReviewFieldValue(item, current) !== normalizeReviewFieldValue(item, parsed);
}

export function buildReviewFieldPatch(formData, item, explicitValue) {
  const value = explicitValue != null && explicitValue !== ''
    ? String(explicitValue)
    : parseReviewDisplayValue(item);
  if (!value || !item) return null;
  if (item.fieldId === 'chainKindReview') return {};
  const { fieldId } = item;

  if (fieldId === 'projectBudget') return { projectBudget: value };
  if (fieldId === 'contractProcessStartDate') return { contractProcessStartDate: value };
  if (fieldId === 'assignmentProcedure') return { assignmentProcedure: value };
  if (fieldId === 'contractDate') {
    return patchContractReviewField(formData, item, 'date', 'contractDate', value);
  }
  if (fieldId === 'contractAmount') {
    return patchContractReviewField(formData, item, 'amount', 'contractAmount', value);
  }
  if (fieldId === 'contractEndDate') {
    return patchContractReviewField(formData, item, 'contractEndDate', 'contractEndDate', value);
  }
  if (fieldId === 'supplementaryDate' || fieldId === 'supplementaryAmount') {
    return patchSupplementaryField(formData, item, value);
  }
  return null;
}

export function applyAllSuggestedReviewValues(formData, review) {
  let draft = formData;
  let changed = false;
  getUnresolvedReviewItems(review, formData).forEach((item) => {
    if (!canApplySuggestedReviewValue(item, draft)) return;
    const patch = buildReviewFieldPatch(draft, item);
    if (!patch) return;
    draft = { ...draft, ...patch };
    changed = true;
  });
  return changed ? draft : null;
}

/** Συμπλήρωση κενών πεδίων φόρμας από ολοκληρωμένα στοιχεία αναφοράς ελέγχου (πριν αποθήκευση) */
export function syncKhmdhsCompleteReviewFieldsToForm(formData) {
  const review = formData?.khmdhsDataQualityReview;
  if (!review?.items?.length) return formData;

  let draft = { ...formData };
  let changed = false;
  const multi = Array.isArray(draft.contracts) && draft.contracts.length > 0;

  const applyValue = (fieldId, contractIndex, value, sourceItem = null) => {
    if (value == null || value === '') return;
    const patch = buildReviewFieldPatch(draft, sourceItem || {
      fieldId,
      contractIndex: contractIndex ?? null,
    }, value);
    if (patch) {
      draft = { ...draft, ...patch };
      changed = true;
    }
  };

  review.items.forEach((item) => {
    if (item.status !== KHMDHS_REVIEW_STATUS.COMPLETE) return;
    const parsed = parseReviewDisplayValue(item);
    if (!parsed) return;

    if (item.fieldId === 'contractAmount') {
      const empty = !readContractReviewField(draft, item, 'amount', 'contractAmount');
      if (empty) applyValue('contractAmount', item.contractIndex, parsed, item);
    } else if (item.fieldId === 'contractDate') {
      const empty = !readContractReviewField(draft, item, 'date', 'contractDate');
      if (empty) applyValue('contractDate', item.contractIndex, parsed, item);
    } else if (item.fieldId === 'projectBudget' && !String(draft.projectBudget || '').trim()) {
      applyValue('projectBudget', null, parsed);
    } else if (item.fieldId === 'assignmentProcedure' && !String(draft.assignmentProcedure || '').trim()) {
      applyValue('assignmentProcedure', null, parsed);
    } else if (item.fieldId === 'contractProcessStartDate' && !String(draft.contractProcessStartDate || '').trim()) {
      applyValue('contractProcessStartDate', null, parsed);
    } else if (
      (item.fieldId === 'supplementaryAmount' || item.fieldId === 'supplementaryDate')
      && !multi
    ) {
      const idx = item.supplementaryIndex != null
        ? item.supplementaryIndex
        : findSupplementaryRowIndex(draft, item.chainAdam);
      if (idx >= 0) {
        const rowKey = item.fieldId === 'supplementaryAmount' ? 'amount' : 'date';
        if (!String(draft.supplementaryContracts?.[idx]?.[rowKey] || '').trim()) {
          const patch = patchSupplementaryField(draft, { ...item, supplementaryIndex: idx }, parsed);
          if (patch) {
            draft = { ...draft, ...patch };
            changed = true;
          }
        }
      }
    }
  });

  return changed ? draft : formData;
}

export function reviewItemToOverrideFieldKey(formData, item) {
  if (!item?.fieldId) return null;
  const { fieldId } = item;
  if (fieldId === 'contractAmount' || fieldId === 'contractDate' || fieldId === 'contractEndDate') {
    const rowField = fieldId === 'contractAmount'
      ? 'amount'
      : fieldId === 'contractDate'
        ? 'date'
        : 'contractEndDate';
    const rowIndex = contractRowIndexForReviewItem(formData, item);
    if (rowIndex != null) return contractRowFieldKey(rowIndex, rowField);
    if (isMultipleContractsForm(formData?.implementationForm)) return null;
    return fieldId;
  }
  if (fieldId === 'projectBudget') return 'projectBudget';
  if (fieldId === 'assignmentProcedure') return 'assignmentProcedure';
  if (fieldId === 'contractProcessStartDate') return 'contractProcessStartDate';
  if (fieldId === 'supplementaryAmount' || fieldId === 'supplementaryDate') {
    const subField = fieldId === 'supplementaryAmount' ? 'amount' : 'date';
    const idx = item.supplementaryIndex != null
      ? item.supplementaryIndex
      : findSupplementaryRowIndex(formData, item.chainAdam);
    const contract = idx >= 0
      ? (formData.supplementaryContracts || [])[idx]
      : { khmdhsAdam: item.chainAdam };
    return buildSupplementaryOverrideKey(subField, contract);
  }
  return null;
}

function findReviewItemForContractField(review, form, fieldId, contractIndex) {
  const items = review?.items || [];
  if (contractIndex != null) {
    const adam = normalizeAdamForLookup(form?.contracts?.[contractIndex]?.khmdhsAdam || '');
    if (adam) {
      const byAdam = items.find((item) => (
        item.fieldId === fieldId
        && !item.chainAdam
        && reviewItemContractAdam(item) === adam
      ));
      if (byAdam) return byAdam;
    }
  }
  return getReviewItem(review, fieldId, contractIndex, null);
}

/**
 * Ημερομηνία, ποσό ή λήξη που επιβεβαίωσε ή έγραψε ο υπάλληλος
 * δεν αντικαθίσταται από την επόμενη ανάκτηση.
 */
export function isKhmdhsContractFieldUserProtected(form, review, fieldId, contractIndex = null) {
  const rowField = fieldId === 'contractAmount'
    ? 'amount'
    : fieldId === 'contractDate'
      ? 'date'
      : fieldId === 'contractEndDate'
        ? 'contractEndDate'
        : null;
  const fieldKey = contractIndex != null && rowField
    ? contractRowFieldKey(contractIndex, rowField)
    : fieldId;
  if (hasFieldOverride(form, fieldKey)) return true;

  const item = findReviewItemForContractField(review, form, fieldId, contractIndex);
  if (!item) return false;
  const resolution = getReviewResolution(review, item);
  if (!resolution?.value || !String(resolution.value).trim()) return false;
  // Και η αποδοχή της πρότασης είναι απόφαση του υπαλλήλου.
  // Αν την αφήναμε απροστάτευτη, η επόμενη ανάκτηση ξαναέγραφε ή άδειαζε
  // το πεδίο και το υποέργο ξαναζητούσε ενέργεια.
  return true;
}

/** Τιμή που έχει ήδη επιβεβαιώσει ο υπάλληλος — για επαναφορά αν η ανάκτηση την άδειασε. */
export function userResolvedContractFieldValue(form, review, fieldId, contractIndex = null) {
  const item = findReviewItemForContractField(review, form, fieldId, contractIndex);
  if (!item) return '';
  const value = getReviewResolution(review, item)?.value;
  return value != null ? String(value).trim() : '';
}

/**
 * Ο υπάλληλος έγραψε δική του τιμή, διαφορετική από την πρόταση.
 * Η απλή αποδοχή της πρότασης δεν μετράει εδώ: μια ορθή επανάληψη ή μια
 * παράταση πρέπει ακόμη να ενημερώνει την κάρτα.
 */
export function isKhmdhsContractFieldManuallyDivergent(form, review, fieldId, contractIndex = null) {
  const rowField = fieldId === 'contractAmount'
    ? 'amount'
    : fieldId === 'contractDate'
      ? 'date'
      : fieldId === 'contractEndDate'
        ? 'contractEndDate'
        : null;
  const fieldKey = contractIndex != null && rowField
    ? contractRowFieldKey(contractIndex, rowField)
    : fieldId;
  if (hasFieldOverride(form, fieldKey)) return true;

  const item = findReviewItemForContractField(review, form, fieldId, contractIndex);
  if (!item) return false;
  const resolution = getReviewResolution(review, item);
  if (!resolution?.value || !String(resolution.value).trim()) return false;
  // Η τιμή άλλαξε από ορθή επανάληψη ή παράταση, όχι από πληκτρολόγηση.
  // Η αναίρεση του χαρακτηρισμού πρέπει να μπορεί να την ξαναϋπολογίσει.
  if (resolution.meta?.alignedFromCharacterization) return false;

  const suggested = parseReviewDisplayValue(item);
  if (!suggested) {
    return resolution.source === KHMDHS_RESOLUTION_SOURCE.USER_MANUAL;
  }
  return normalizeReviewFieldValue(item, resolution.value)
    !== normalizeReviewFieldValue(item, suggested);
}

/** Μετά από ορθή επανάληψη ή παράταση, η επιβεβαίωση ακολουθεί τη νέα τιμή. */
export function alignResolutionToAppliedContractValue(review, form, fieldId, contractIndex, appliedValue) {
  if (!review) return review;
  const item = findReviewItemForContractField(review, form, fieldId, contractIndex);
  if (!item) return review;
  const key = reviewItemKey(item);
  const existing = getReviewResolution(review, item);
  if (!existing?.value) return review;

  const applied = appliedValue == null ? '' : String(appliedValue).trim();
  if (!applied) {
    if (!existing.meta?.alignedFromCharacterization) return review;
    const restored = String(existing.khmdhsSuggestedValue || '').trim();
    const resolutions = {
      ...(review.resolutions || {}),
      [key]: {
        ...existing,
        value: restored,
        meta: metaWithoutCharacterizationAlign(existing.meta),
      },
    };
    review.resolutions = resolutions;
    return { ...review, resolutions };
  }

  if (normalizeReviewFieldValue(item, existing.value)
    === normalizeReviewFieldValue(item, applied)) {
    return review;
  }
  const resolutions = {
    ...(review.resolutions || {}),
    [key]: {
      ...existing,
      value: applied,
      meta: {
        ...(existing.meta && typeof existing.meta === 'object' ? existing.meta : {}),
        alignedFromCharacterization: true,
      },
    },
  };
  const legacy = legacyReviewItemKey(item);
  if (legacy && legacy !== key) delete resolutions[legacy];
  review.resolutions = resolutions;
  return { ...review, resolutions };
}

/** Το ποσό σύμβασης δεν αντικαθίσταται από επανυπολογισμό αλυσίδας αν το έχει ορίσει ο χρήστης. */
export function isContractAmountUserProtected(form, review, contractIndex = null) {
  return isKhmdhsContractFieldUserProtected(form, review, 'contractAmount', contractIndex);
}

function formatRegistryPaymentLinkLabel(baseLabel, amount) {
  const label = String(baseLabel || '').trim();
  const amt = String(amount || '').trim();
  if (!label) return '';
  if (!amt) return label;
  return `${label} : ${amt}`;
}

function syncPaymentLabelsToDocumentRegistry(formData) {
  const registry = formData?.khmdhsDocumentRegistry;
  if (!Array.isArray(registry) || !registry.length) return formData;
  const labels = mergePaymentLabelsFromProject(formData);
  if (!Object.keys(labels).length) return formData;

  let changed = false;
  const nextRegistry = registry.map((entry) => {
    if (entry?.stage !== 'PAY') return entry;
    const adam = String(entry?.adam || '').trim().toUpperCase();
    const custom = labels[adam];
    if (!custom || entry.roleLabel === custom) return entry;
    changed = true;
    return {
      ...entry,
      roleLabel: custom,
      linkLabel: formatRegistryPaymentLinkLabel(custom, entry.amount),
    };
  });
  if (!changed) return formData;
  return { ...formData, khmdhsDocumentRegistry: nextRegistry };
}

export function applyReviewResolution(formData, review, item, { value, source, resolvedBy = '', note = '', meta = null } = {}) {
  const inputKind = getReviewFieldInputKind(item);
  let nextForm = formData;
  let finalValue = value;
  const previousValue = getFormValueForReviewItem(formData, item);
  const khmdhsBaseline = parseReviewDisplayValue(item)
    || String(item.displayValue || '').replace(/\s*€\s*$/i, '').trim()
    || previousValue;

  if (inputKind === 'paymentClassification') {
    const paymentRoles = meta?.paymentRoles && typeof meta.paymentRoles === 'object'
      ? meta.paymentRoles
      : {};
    const paymentLabels = meta?.paymentLabels && typeof meta.paymentLabels === 'object'
      ? meta.paymentLabels
      : {};
    const paymentAmounts = meta?.paymentAmounts && typeof meta.paymentAmounts === 'object'
      ? meta.paymentAmounts
      : {};
    nextForm = applyPaymentRolesToProject(formData, paymentRoles, paymentLabels, paymentAmounts);
    nextForm = syncPaymentLabelsToDocumentRegistry(nextForm);
    finalValue = 'classified';
  } else if (inputKind !== 'acknowledge' && inputKind !== 'chainKindReview') {
    if (finalValue == null || finalValue === '') {
      finalValue = parseReviewDisplayValue(item) || previousValue;
    }
    const patch = buildReviewFieldPatch(formData, item, finalValue);
    if (patch) nextForm = { ...formData, ...patch };
    finalValue = getFormValueForReviewItem(nextForm, item) || finalValue;

    const fieldKey = reviewItemToOverrideFieldKey(nextForm, item);
    if (fieldKey && isTrackedKhmdhsScalarField(fieldKey)) {
      nextForm = recordKhmdhsFieldOverride(nextForm, {
        fieldKey,
        label: item.label || KHMDHS_OVERRIDE_FIELD_LABELS[fieldKey] || fieldKey,
        newValue: finalValue,
        previousValue,
        khmdhsBaseline,
      });
    }
  } else if (inputKind === 'acknowledge' || inputKind === 'chainKindReview') {
    finalValue = item.displayValue || 'confirmed';
  }

  const resolvedSource = source
    || (inputKind === 'acknowledge' || inputKind === 'chainKindReview' || inputKind === 'paymentClassification'
      ? KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED
      : KHMDHS_RESOLUTION_SOURCE.USER_MANUAL);

  let nextReview = resolveReviewItem(review, item, {
    value: finalValue,
    source: resolvedSource,
    resolvedBy,
    note,
    meta: inputKind === 'paymentClassification'
      ? {
        paymentRoles: meta?.paymentRoles || {},
        paymentLabels: meta?.paymentLabels || {},
        paymentAmounts: meta?.paymentAmounts || {},
        ...(meta?.acknowledgedPayableExceeds ? { acknowledgedPayableExceeds: true } : {}),
      }
      : meta,
  });
  nextReview = reconcileReviewState(nextReview, nextForm);

  return { formData: nextForm, review: nextReview };
}

export function isReviewItemUnresolved(review, formData, item) {
  if (!item) return false;
  return !isReviewItemResolved(review, formData, item);
}

export function extractPaymentAdamsFromReviewItem(item) {
  const recon = item?.paymentsReconciliation;
  if (Array.isArray(recon?.entries) && recon.entries.length) {
    return recon.entries
      .map((e, idx) => {
        const adam = String(e?.adam || '').trim().toUpperCase();
        if (!adam) return null;
        const payer = e.payer?.shortLabel || e.payer?.label || '';
        return {
          adam,
          label: `Ένταλμα ${idx + 1}${payer ? ` — ${payer}` : ''}`,
          inactive: e.active === false,
        };
      })
      .filter(Boolean);
  }

  const out = [];
  (item?.relatedInfo || []).forEach((r) => {
    if (!/ένταλμα/i.test(String(r.label || ''))) return;
    const m = String(r.value || '').match(/\b(\d{2}[A-Z]{4}\d+)\b/i);
    if (!m) return;
    out.push({
      adam: m[1].toUpperCase(),
      label: String(r.label || '').trim(),
      inactive: /ακυρωμένο|πιστωτικό/i.test(String(r.value || '')),
    });
  });
  return out;
}

export function extractKhmdhsAdamFromItem(item) {
  if (item?.fieldId === 'paymentsReconciliation') {
    const payments = extractPaymentAdamsFromReviewItem(item);
    const preferred = payments.find((p) => !p.inactive) || payments[0];
    return preferred?.adam || '';
  }
  const refs = item?.references || [];
  const codeRef = refs.find((r) => /κωδικ/i.test(String(r.label || '')));
  return codeRef?.value ? String(codeRef.value).trim() : (item.chainAdam || '');
}

export function buildReviewContextLine(item) {
  const parts = [];
  if (item.displayValue) {
    parts.push(`ΚΗΜΔΗΣ: ${item.displayValue}`);
  } else {
    parts.push('ΚΗΜΔΗΣ: —');
  }
  const related = (item.relatedInfo || []).slice(0, 3);
  related.forEach((r) => {
    if (r?.label && r?.value) parts.push(`${r.label}: ${r.value}`);
  });
  return parts.join(' · ');
}

/** Μετά τον χαρακτηρισμό: κλείνει τα εκκρεμή πεδία που συμπληρώθηκαν στην ίδια κάρτα */
export function applyChainKindFollowUpResolutions(review, formData, adam, choice) {
  if (!review || !adam || !choice?.kind) return { review, formData };
  let next = review;
  let nextForm = formData;
  const items = review.items || [];
  const normAdam = normalizeKhmdhsAdam(adam);

  const findSuppItem = (fieldId) => {
    const direct = items.find(
      (i) => i.fieldId === fieldId
        && i.chainAdam
        && normalizeKhmdhsAdam(i.chainAdam) === normAdam
    );
    if (direct) return direct;
    const suppIdx = findSupplementaryRowIndex(nextForm, adam);
    return items.find(
      (i) => i.fieldId === fieldId
        && (
          (i.chainAdam && normalizeKhmdhsAdam(i.chainAdam) === normAdam)
          || (i.supplementaryIndex != null && suppIdx >= 0 && i.supplementaryIndex === suppIdx)
        )
    ) || null;
  };

  const resolveSupp = (fieldId, value) => {
    if (!value || !String(value).trim()) return;
    let suppIdx = findSupplementaryRowIndex(nextForm, adam);
    if (suppIdx < 0) {
      const row = {
        date: '',
        amount: '',
        comments: '',
        khmdhsAdam: adam,
        khmdhsDerived: true,
      };
      nextForm = {
        ...nextForm,
        supplementaryContracts: [...(nextForm.supplementaryContracts || []), row],
        hasSupplementaryContracts: true,
      };
      suppIdx = nextForm.supplementaryContracts.length - 1;
    }
    const target = findSuppItem(fieldId) || {
      fieldId,
      chainAdam: adam,
      supplementaryIndex: suppIdx,
    };
    next = resolveReviewItem(next, target, {
      value: String(value).trim(),
      source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
    });
    const patch = buildReviewFieldPatch(nextForm, { ...target, supplementaryIndex: suppIdx }, String(value).trim());
    if (patch) nextForm = { ...nextForm, ...patch };
  };

  if (choice.kind === 'modification') {
    const suppIdx = findSupplementaryRowIndex(nextForm, adam);
    const suppRow = suppIdx >= 0 ? nextForm.supplementaryContracts?.[suppIdx] : null;
    const amountVal = String(suppRow?.amount || '').trim() || String(choice.modAmount || '').trim();
    const dateVal = String(suppRow?.date || '').trim() || String(choice.modDate || '').trim();
    if (amountVal) resolveSupp('supplementaryAmount', amountVal);
    if (dateVal) resolveSupp('supplementaryDate', dateVal);
  }

  next = reconcileReviewState(next, nextForm);
  return { review: next, formData: nextForm };
}

export const KHMDHS_PORTAL_SEARCH_URL = 'https://cerpp.eprocurement.gov.gr/upgkimdis/unprotected/home.xhtml';
