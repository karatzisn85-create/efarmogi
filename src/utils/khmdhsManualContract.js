/**
 * Χειροκίνητη σύμβαση όταν η ανάκτηση έγινε και το ΚΗΜΔΗΣ δεν έδωσε σύμβαση.
 */

import { isMultipleContractsForm } from './khmdhsFields';
import { khmdhsAdamLooksLikeContract } from './khmdhsAdamGuidance';
import {
  mergeApeFileIntoFileGroups,
  removeApeFileFromFileGroups,
} from './khmdhsApeEntry';

export const MANUAL_CONTRACT_ENTRY_LABEL = 'Καταχωρήθηκε από τον υπάλληλο';
export const MANUAL_CONTRACT_ENTRY_HINT =
  'Η σύμβαση δεν βρέθηκε στο ΚΗΜΔΗΣ και καταχωρήθηκε από τον υπάλληλο.';

const FILE_FIELDS = [
  'manualContractFileName',
  'manualContractFileGroupId',
  'manualContractFileGroupTitle',
  'manualContractFileSourcePath',
];

function text(value) {
  return String(value || '').trim();
}

function fileEntryName(file) {
  if (typeof file === 'string') return text(file);
  return text(file?.name || file?.fileName);
}

function fileEntryPath(file) {
  if (!file || typeof file === 'string') return '';
  return text(file.path || file.filePath);
}

function collectFileGroupNames(fileGroups = [], exceptName = '', extraTakenNames = []) {
  const skip = text(exceptName).toLowerCase();
  const names = [];
  const push = (value) => {
    const name = fileEntryName(value);
    if (!name) return;
    if (skip && name.toLowerCase() === skip) return;
    names.push(name);
  };
  (fileGroups || []).forEach((group) => {
    (group.files || []).forEach(push);
  });
  (extraTakenNames || []).forEach(push);
  return names;
}

function uniqueManualContractFileName(desiredName, takenNames = []) {
  const safe = text(desiredName);
  if (!safe) return '';
  const taken = new Set(takenNames.map((name) => text(name).toLowerCase()).filter(Boolean));
  if (!taken.has(safe.toLowerCase())) return safe;
  const dot = safe.lastIndexOf('.');
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  const ext = dot > 0 ? safe.slice(dot) : '';
  let n = 1;
  let candidate = `${stem} (${n})${ext}`;
  while (taken.has(candidate.toLowerCase())) {
    n += 1;
    candidate = `${stem} (${n})${ext}`;
  }
  return candidate;
}

function manualContractFileAlreadyStored(project, fileName) {
  const needle = text(fileName);
  if (!needle) return false;
  return (project?.fileGroups || []).some((group) => (
    (group.files || []).some((file) => fileEntryName(file) === needle && !fileEntryPath(file))
  ));
}

function formHasRetrievedChain(form) {
  if (!form) return false;
  if (
    text(form.khmdhsChainSeedAdam)
    || text(form.khmdhsRequestAdam)
    || text(form.khmdhsNoticeAdam)
    || text(form.khmdhsAwardAdam)
    || text(form.khmdhsAdam)
    || form.khmdhsRequestSnapshot
    || form.khmdhsNoticeSnapshot
    || form.khmdhsAwardSnapshot
  ) {
    return true;
  }
  if (!isMultipleContractsForm(form.implementationForm)) return false;
  return (form.contracts || []).some((row) => (
    text(row?.khmdhsAdam) || row?.khmdhsContractSnapshot
  ));
}

function retrievedChainMissingContract(form, contract = null) {
  if (!formHasRetrievedChain(form)) return false;
  if (contract) {
    return !khmdhsAdamLooksLikeContract(contract.khmdhsAdam, contract.khmdhsContractSnapshot);
  }
  return !khmdhsAdamLooksLikeContract(form?.khmdhsAdam, form?.khmdhsContractSnapshot);
}

export function buildManualContractFileGroupTitle(project, contractIndex = null) {
  if (isMultipleContractsForm(project?.implementationForm) || contractIndex != null) {
    const idx = Number.isFinite(Number(contractIndex)) ? Number(contractIndex) : 0;
    return `Σύμβαση ${idx + 1}`;
  }
  return 'Σύμβαση';
}

export function readManualContractFileRef(project, contractIndex = null) {
  const row = contractIndex != null ? project?.contracts?.[contractIndex] : project;
  return {
    fileName: text(row?.manualContractFileName),
    groupId: text(row?.manualContractFileGroupId),
    groupTitle: text(row?.manualContractFileGroupTitle),
    sourcePath: text(row?.manualContractFileSourcePath),
  };
}

export function writeManualContractFileRef(project, contractIndex, ref) {
  const nextRef = {
    manualContractFileName: text(ref?.fileName),
    manualContractFileGroupId: text(ref?.groupId),
    manualContractFileGroupTitle: text(ref?.groupTitle),
    manualContractFileSourcePath: text(ref?.sourcePath),
  };
  if (contractIndex == null) {
    return { ...project, ...nextRef };
  }
  const contracts = [...(project.contracts || [])];
  if (!contracts[contractIndex]) return project;
  contracts[contractIndex] = { ...contracts[contractIndex], ...nextRef };
  return { ...project, contracts };
}

export function clearManualContractFileRef(project, contractIndex = null) {
  return writeManualContractFileRef(project, contractIndex, {});
}

export function copyManualContractFileFields(from, to = {}) {
  const next = { ...to };
  FILE_FIELDS.forEach((key) => {
    next[key] = text(from?.[key]);
  });
  return next;
}

function rowHasManualContractValues(row) {
  return !!(text(row?.date) || text(row?.amount) || text(row?.contractDate) || text(row?.contractAmount));
}

/** Η κάρτα έχει σύμβαση που την έγραψε ο υπάλληλος, όχι το ΚΗΜΔΗΣ. */
export function projectHasManualContractEntry(project, contractIndex = null) {
  if (!project) return false;
  if (contractIndex != null) {
    const row = project.contracts?.[contractIndex];
    return retrievedChainMissingContract(project, row) && rowHasManualContractValues(row);
  }
  if (isMultipleContractsForm(project.implementationForm)) {
    return (project.contracts || []).some((_, idx) => projectHasManualContractEntry(project, idx));
  }
  return retrievedChainMissingContract(project) && rowHasManualContractValues(project);
}

export function listManualContractStageEntries(project) {
  if (!project) return [];
  if (isMultipleContractsForm(project.implementationForm)) {
    return (project.contracts || [])
      .map((row, idx) => ({ row, idx }))
      .filter(({ idx }) => projectHasManualContractEntry(project, idx))
      .map(({ row, idx }) => ({
        arrayIndex: idx,
        contractIndex: idx + 1,
        label: `Σύμβαση ${idx + 1}`,
        date: text(row.date),
        amount: text(row.amount),
        endDate: text(row.contractEndDate),
        fileName: text(row.manualContractFileName),
        fileGroupTitle: text(row.manualContractFileGroupTitle),
      }));
  }
  if (!projectHasManualContractEntry(project)) return [];
  return [{
    arrayIndex: 0,
    contractIndex: null,
    label: 'Σύμβαση',
    date: text(project.contractDate),
    amount: text(project.contractAmount),
    endDate: text(project.contractEndDate),
    fileName: text(project.manualContractFileName),
    fileGroupTitle: text(project.manualContractFileGroupTitle),
  }];
}

export function applyManualContractFileToProject(project, contractIndex, {
  fileName = '',
  sourcePath = '',
  groupId = '',
  groupTitle = '',
  extraTakenNames = [],
} = {}) {
  const title = text(groupTitle) || buildManualContractFileGroupTitle(project, contractIndex);
  const previous = readManualContractFileRef(project, contractIndex);
  const uniqueName = uniqueManualContractFileName(
    fileName,
    collectFileGroupNames(project.fileGroups || [], previous.fileName, extraTakenNames)
  );
  const merged = mergeApeFileIntoFileGroups(project.fileGroups || [], {
    groupId: groupId || previous.groupId,
    groupTitle: title,
    fileName: uniqueName,
    sourcePath,
    previousFileName: previous.fileName,
  });
  const next = writeManualContractFileRef(
    { ...project, fileGroups: merged.fileGroups },
    contractIndex,
    {
      fileName: uniqueName,
      groupId: merged.groupId,
      groupTitle: title,
      sourcePath,
    }
  );
  return next;
}

export function removeManualContractFileFromProject(project, contractIndex = null) {
  const previous = readManualContractFileRef(project, contractIndex);
  const removed = removeApeFileFromFileGroups(project.fileGroups || [], {
    groupId: previous.groupId,
    fileName: previous.fileName,
  });
  return clearManualContractFileRef(
    { ...project, fileGroups: removed.fileGroups },
    contractIndex
  );
}

export function listManualContractFileNames(project) {
  if (!project) return [];
  const names = [];
  const push = (value) => {
    const name = text(value);
    if (name && !names.includes(name)) names.push(name);
  };
  if (isMultipleContractsForm(project.implementationForm)) {
    (project.contracts || []).forEach((row) => push(row?.manualContractFileName));
  } else {
    push(project.manualContractFileName);
  }
  return names;
}

/** Αν το αρχείο δεν πρόλαβε να αντιγραφεί, μένει η διαδρομή για την αποθήκευση της κάρτας. */
export function attachPendingManualContractFiles(project) {
  if (!project) return project;
  let next = project;
  const indexes = isMultipleContractsForm(project.implementationForm)
    ? (project.contracts || []).map((_, idx) => idx)
    : [null];
  indexes.forEach((idx) => {
    const ref = readManualContractFileRef(next, idx);
    if (!ref.fileName && !ref.sourcePath) return;
    if (manualContractFileAlreadyStored(next, ref.fileName)) {
      next = writeManualContractFileRef(next, idx, { ...ref, sourcePath: '' });
      return;
    }
    if (!ref.sourcePath) return;
    next = applyManualContractFileToProject(next, idx, ref);
  });
  return next;
}

export function clearManualContractFileSourcePaths(project) {
  if (!project) return project;
  let next = project;
  const indexes = isMultipleContractsForm(project.implementationForm)
    ? (project.contracts || []).map((_, idx) => idx)
    : [null];
  indexes.forEach((idx) => {
    const ref = readManualContractFileRef(next, idx);
    if (!ref.sourcePath) return;
    next = writeManualContractFileRef(next, idx, { ...ref, sourcePath: '' });
  });
  return next;
}

export function removeManualContractFilesFromRows(project, fromIndex = 0) {
  if (!project) return project;
  let next = project;
  const last = (project.contracts || []).length - 1;
  for (let idx = last; idx >= fromIndex; idx -= 1) {
    next = removeManualContractFileFromProject(next, idx);
  }
  return next;
}
