/**
 * Βοηθητικά για παράλληλες συμβάσεις (ποσά, γραμμές).
 * Η κατανομή ρόλων SYMV (κύρια/παράλληλη/συμπληρωματική) γίνεται αποκλειστικά
 * μέσω KhmdhsSymvChainPlanner → applySymvChainPlanToForm.
 */

import { isMultipleContractsForm, emptyKhmdhsOnContract } from './khmdhsFields';
import { migrateKhmdhsSingleToMultiForm } from './khmdhsImplementationFormMigration';
import { hasFieldOverride } from './khmdhsFieldOverrides';
import { contractRowFieldKey } from './khmdhsChainFormAccess';
import { isContractAmountUserProtected } from './khmdhsDataQualityReport';

import { isSubstantiveContractSymvSnapshot } from './khmdhsSubstantiveContractSymv';

function normalizeAdam(adam) {
  return String(adam || '').trim().toUpperCase().replace(/\*+$/, '').replace(/\s+/g, '');
}

function uniqueAdams(list) {
  return [...new Set((list || []).map(normalizeAdam).filter(Boolean))];
}

const RE_NOT_INDEPENDENT_CONTRACT = /συμπληρωματικ|τροποποι|προσθετικ\s+συμβ|αναθεώρησ\s+τιμ|παράταση|παραταση/i;

/**
 * Οδηγία όταν η μαζική ανανέωση βρίσκει πολλές ανεξάρτητες συμβάσεις
 * και δεν υπάρχει ήδη χαρακτηρισμός. Δεν γράφεται καμία σύμβαση στην κάρτα.
 */
export const BULK_PARALLEL_CONTRACTS_DEFER_REASON = 'Βρέθηκαν πολλές συμβάσεις. Δεν καταχωρήθηκε καμία. Ανοίξτε την επεξεργασία του υποέργου και κάντε ανάκτηση από τον ΑΔΑΜ, για να διαλέξετε ποιες ανήκουν εδώ και να τις χαρακτηρίσετε.';

/**
 * Η μαζική ανανέωση σταματά πριν την αποθήκευση όταν το ΚΗΜΔΗΣ έδειξε
 * τουλάχιστον δύο ανεξάρτητες συμβάσεις και δεν υπάρχει έτοιμος χαρακτηρισμός.
 * Συμπληρωματική ή παράταση της ίδιας σύμβασης δεν μετράει.
 * Αν ο χαρακτηρισμός επαναχρησιμοποιείται, η ανανέωση προχωρά κανονικά.
 */
export function bulkRefreshMustDeferParallelContracts(chainRes, { reusablePlan } = {}) {
  if (reusablePlan?.items?.length) return false;
  if (!chainRes?.success) return false;
  const siblings = uniqueAdams(chainRes.chainMeta?.parallelContracts);
  if (siblings.length < 2) return false;
  const snapshots = chainRes.chainMeta?.contractSnapshotsByAdam || {};
  const independent = siblings.filter((adam) => {
    const snap = snapshots[adam] || snapshots[normalizeAdam(adam)];
    if (!snap || typeof snap !== 'object') return true;
    const title = String(snap.title || '').trim();
    if (!title) return true;
    if (RE_NOT_INDEPENDENT_CONTRACT.test(title)) return false;
    return isSubstantiveContractSymvSnapshot(snap);
  });
  return independent.length >= 2;
}

/** Όλες οι υποψήφιες παράλληλες SYMV (πριν το φιλτράρισμα συμβάσεων). */
export function resolveParallelContractCandidates(chainRes) {
  if (!chainRes?.success) return [];
  const fromCandidates = uniqueAdams(chainRes.chainMeta?.parallelContractCandidates);
  if (fromCandidates.length > 1) return fromCandidates;

  const fromMeta = uniqueAdams(chainRes.chainMeta?.parallelContracts);
  const snapshots = chainRes.chainMeta?.contractSnapshotsByAdam || {};
  const snapAdams = uniqueAdams(Object.keys(snapshots));
  const awardRefs = uniqueAdams(chainRes.auction?.snapshot?.contractRefNos);
  const merged = uniqueAdams([...fromMeta, ...snapAdams, ...awardRefs]);
  if (merged.length > 1) return merged;

  return fromMeta;
}

/** Αδέλφια SYMV που θεωρούνται πραγματικές συμβάσεις. */
export function resolveParallelContractSiblings(chainRes) {
  if (!chainRes?.success) return [];
  const fromMeta = uniqueAdams(chainRes.chainMeta?.parallelContracts);
  if (fromMeta.length > 1) return fromMeta;

  const candidates = resolveParallelContractCandidates(chainRes);
  const snapshots = chainRes.chainMeta?.contractSnapshotsByAdam || {};
  const substantive = candidates.filter((adam) => {
    const snap = snapshots[adam] || snapshots[normalizeAdam(adam)];
    return isSubstantiveContractSymvSnapshot(snap);
  });
  if (substantive.length > 1) return substantive;

  return fromMeta;
}

function buildParallelContractRow(adam, existing, chainRes) {
  const norm = normalizeAdam(adam);
  const snapshots = chainRes.chainMeta?.contractSnapshotsByAdam || {};
  const snap = snapshots[norm] || snapshots[adam] || null;
  const hints = chainRes.chainMeta?.parallelContractAmountsByAdam || {};
  const hint = hints[norm] || hints[adam];
  const formattedAmount = hint?.displayValue || formatInferredContractAmountGross(hint?.gross);
  const signedDate = snap?.contractSignedDate || snap?.startDate || '';
  const snapEnd = snap?.noEndDate ? '' : String(snap?.endDate || '').slice(0, 10);
  const fetchedAt = chainRes.chainMeta?.resolvedAt || new Date().toISOString();

  const base = existing && typeof existing === 'object'
    ? existing
    : { date: '', amount: '', apeAmount: '', comments: '', ...emptyKhmdhsOnContract() };

  return {
    ...base,
    khmdhsAdam: norm || base.khmdhsAdam || '',
    khmdhsContractSnapshot: snap || base.khmdhsContractSnapshot || null,
    khmdhsContractFetchedAt: snap
      ? (base.khmdhsContractFetchedAt || fetchedAt)
      : base.khmdhsContractFetchedAt,
    date: base.date || (signedDate ? String(signedDate).slice(0, 10) : ''),
    amount: base.amount || formattedAmount || '',
    contractEndDate: base.contractEndDate || snapEnd || '',
    khmdhsInferredAmount: base.khmdhsInferredAmount || formattedAmount || '',
    khmdhsInferredAmountSource: base.khmdhsInferredAmountSource
      || (formattedAmount ? (hint?.sourceLabel || hint?.source || 'payments') : ''),
  };
}

/**
 * Όταν η αλυσίδα έχει 2+ παράλληλες συμβάσεις, ορίζει «Πολλές Συμβάσεις» και γεμίζει όλες τις γραμμές.
 */
export function ensureParallelMultiContractFromChainMeta(form, chainRes, { selectedSiblings = null } = {}) {
  const siblings = uniqueAdams(
    selectedSiblings?.length ? selectedSiblings : resolveParallelContractSiblings(chainRes)
  );
  if (siblings.length < 2) return { form, upgraded: false };

  let next = { ...form };
  let upgraded = false;

  if (!isMultipleContractsForm(next.implementationForm)) {
    next = migrateKhmdhsSingleToMultiForm({ ...next, implementationForm: 'Πολλές Συμβάσεις' });
    upgraded = true;
  }

  const protectedAmountAdams = contractAmountOverrideAdams(form);
  const existing = next.contracts || [];
  const usedIndices = new Set();
  const newContracts = siblings.map((adam) => {
    const norm = normalizeAdam(adam);
    const matchedIdx = existing.findIndex((c) => normalizeAdam(c?.khmdhsAdam) === norm);
    if (matchedIdx >= 0) {
      usedIndices.add(matchedIdx);
      const merged = buildParallelContractRow(norm, existing[matchedIdx], chainRes);
      if (
        !existing[matchedIdx]?.khmdhsAdam
        || (!existing[matchedIdx]?.khmdhsContractSnapshot && merged.khmdhsContractSnapshot)
        || (!String(existing[matchedIdx]?.amount || '').trim() && merged.amount)
      ) {
        upgraded = true;
      }
      return merged;
    }
    const fallbackIdx = existing.findIndex(
      (c, i) => !usedIndices.has(i) && !normalizeAdam(c?.khmdhsAdam)
    );
    if (fallbackIdx >= 0) {
      usedIndices.add(fallbackIdx);
      upgraded = true;
      return buildParallelContractRow(norm, { ...existing[fallbackIdx], khmdhsAdam: norm }, chainRes);
    }
    upgraded = true;
    return buildParallelContractRow(norm, null, chainRes);
  });

  next.contracts = newContracts;
  next = applyParallelContractAmountHints(next, chainRes, protectedAmountAdams);
  return { form: next, upgraded };
}

export function formatInferredContractAmountGross(gross) {
  const n = Number(gross);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Κωδικοί συμβάσεων με ποσό που έγραψε ή επιβεβαίωσε ο υπάλληλος, πριν αλλάξει η σειρά. */
export function contractAmountOverrideAdams(form) {
  const adams = new Set();
  const review = form?.khmdhsDataQualityReview;
  (form?.contracts || []).forEach((row, index) => {
    const adam = normalizeAdam(row?.khmdhsAdam);
    if (!adam) return;
    const typed = hasFieldOverride(form, contractRowFieldKey(index, 'amount'));
    const confirmed = isContractAmountUserProtected(form, review, index);
    if (typed || confirmed) adams.add(adam);
  });
  return adams;
}

/**
 * Συμπληρώνει ποσά γραμμών σύμβασης από chainMeta.parallelContractAmountsByAdam.
 * Δεν αντικαθιστά σύμβαση που ο υπάλληλος έχει ήδη γράψει το ποσό της.
 */
export function applyParallelContractAmountHints(form, chainRes, protectedAdams = null) {
  const hints = chainRes?.chainMeta?.parallelContractAmountsByAdam;
  const siblings = resolveParallelContractSiblings(chainRes);
  if (!hints || siblings.length < 2 || !isMultipleContractsForm(form?.implementationForm)) {
    return form;
  }

  const protectedSet = protectedAdams instanceof Set
    ? protectedAdams
    : contractAmountOverrideAdams(form);

  const contracts = (form.contracts || []).map((row) => {
    const adam = normalizeAdam(row?.khmdhsAdam);
    if (!adam) return row;

    const hint = hints[adam];
    if (!hint?.gross) return row;

    if (protectedSet.has(adam)) return row;

    const formatted = formatInferredContractAmountGross(hint.gross);
    if (!formatted) return row;

    const current = String(row.amount || '').trim();
    return {
      ...row,
      amount: current || formatted,
      khmdhsInferredAmount: formatted,
      khmdhsInferredAmountSource: hint.sourceLabel || hint.source || 'payments',
    };
  });

  return { ...form, contracts };
}
