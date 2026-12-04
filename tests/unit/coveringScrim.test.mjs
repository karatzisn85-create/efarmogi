import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function styledBlock(src, name) {
  const marker = `const ${name} = styled`;
  const at = src.indexOf(marker);
  assert.notEqual(at, -1, `λείπει το ${name}`);
  const open = src.indexOf('`', at);
  const close = src.indexOf('`;', open + 1);
  assert.ok(open > 0 && close > open, `σπασμένο μπλοκ ${name}`);
  return src.slice(open + 1, close);
}

function walk(dir, acc = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, acc);
    else if (name.endsWith('.js')) acc.push(full);
  }
  return acc;
}

function fullScreenBlurs(rel) {
  const src = read(rel);
  const found = [];
  const openRe = /const (\w+) = styled[\w.()]*`/g;
  let match;
  while ((match = openRe.exec(src))) {
    const start = match.index + match[0].length;
    const end = src.indexOf('`;', start);
    if (end < 0) continue;
    const block = src.slice(start, end);
    const fixed = /position:\s*fixed/.test(block);
    const cover = /inset:\s*0/.test(block)
      || (/top:\s*0/.test(block) && /left:\s*0/.test(block) && /right:\s*0/.test(block) && /bottom:\s*0/.test(block));
    if (fixed && cover && /backdrop-filter:\s*blur/.test(block)) {
      found.push(`${path.basename(rel)} :: ${match[1]}`);
    }
  }
  return found;
}

const FLAT_SCRIMS = [
  ['src/components/EntaxisManager.js', 'EntaxisOverlay'],
  ['src/components/ProsklisisManager.js', 'ModalOverlay'],
  ['src/components/EgkriseisManager.js', 'ModalOverlay'],
  ['src/components/EgkriseisCreditApprovalViewer.js', 'ModalOverlay'],
  ['src/components/CreditApprovalsPanel.js', 'PanelOverlay'],
  ['src/components/OrimanthiManager.js', 'Overlay'],
  ['src/components/MeletaiManager.js', 'Overlay'],
  ['src/components/SiteDiaryManager.js', 'Overlay'],
  ['src/components/ContractorRegistryManager.js', 'Overlay'],
  ['src/components/ProcurementCalendar.js', 'Overlay'],
  ['src/components/DocumentTemplatesManager.js', 'ManagerContainer'],
  ['src/components/BackupManager.js', 'ModalOverlay'],
  ['src/components/StatisticsModal.js', 'Overlay'],
  ['src/components/PortalHubModal.js', 'Overlay'],
  ['src/components/UserMessageComposer.js', 'Overlay'],
  ['src/components/FileManager.js', 'FileManagerOverlay'],
  ['src/components/SubprojectDetailModal.js', 'Overlay'],
  ['src/components/ProjectForm.js', 'FormOverlay'],
  ['src/components/modernFormChrome.js', 'FormOverlay'],
  ['src/components/EntaxisForm.js', 'FormOverlay'],
  ['src/components/EgkriseisForm.js', 'FormOverlay'],
  ['src/components/Dashboard.js', 'NotesOverlay'],
  ['src/components/KhmdhsSessionLockOverlay.js', 'Overlay'],
];

const FLAT_SHELLS = [
  ['src/components/EntaxisManager.js', 'EntaxisContainer'],
  ['src/components/ProsklisisManager.js', 'ModalContainer'],
  ['src/components/EgkriseisManager.js', 'ModalContainer'],
  ['src/components/EgkriseisCreditApprovalViewer.js', 'ModalContainer'],
  ['src/components/CreditApprovalsPanel.js', 'PanelContainer'],
];

const STILL_BLUR = [
  ['src/components/ConfirmModal.js', 'Overlay'],
  ['src/components/FileConflictModal.js', 'Overlay'],
  ['src/components/SavePdfDialog.js', 'Overlay'],
  ['src/components/FileRenameModal.js', 'Overlay'],
  ['src/components/ProjectFormUnsavedModal.js', 'Overlay'],
  ['src/components/SubprojectReportChoiceModal.js', 'Overlay'],
  ['src/components/Dashboard.js', 'NoteEditOverlay'],
  ['src/components/Dashboard.js', 'AdminSidebar'],
  ['src/components/Dashboard.js', 'QuickSearchContainer'],
  ['src/components/ProjectCard.js', 'Card'],
  ['src/components/EntaxisManager.js', 'CommentsModalOverlay'],
  ['src/components/ProsklisisManager.js', 'TextDetailOverlay'],
  ['src/components/CreditApprovalsPanel.js', 'DeleteModalOverlay'],
];

const REMAINING_FULLSCREEN_BLURS = [
  'ApologismosManager.js :: ViewerBack',
  'ApologismosManager.js :: ModalBack',
  'ApologismosMapEditor.js :: Overlay',
  'ConfirmModal.js :: Overlay',
  'CreditApprovalsPanel.js :: DeleteModalOverlay',
  'Dashboard.js :: NoteEditOverlay',
  'EntaxisFileViewer.js :: ModalOverlay',
  'EntaxisManager.js :: CommentsModalOverlay',
  'EpProgramManager.js :: ModalOverlay',
  'ExportSuccessModal.js :: Overlay',
  'FileConflictModal.js :: Overlay',
  'FileRenameModal.js :: Overlay',
  'FundingOptionsModal.js :: Overlay',
  'InvestExport.js :: Overlay',
  'KhmdhsActViewWaitOverlay.js :: Overlay',
  'KhmdhsApeConflictModal.js :: Overlay',
  'KhmdhsApeEntryModal.js :: Overlay',
  'KhmdhsDataReviewModal.js :: Overlay',
  'KhmdhsManualExtensionModal.js :: Overlay',
  'KhmdhsPendingTasksModal.js :: Overlay',
  'KhmdhsPreSaveOverridesModal.js :: Overlay',
  'KhmdhsSituationModal.js :: Overlay',
  'KhmdhsStatusCleanupModal.js :: Overlay',
  'KhmdhsSupplementaryDetailsModal.js :: Overlay',
  'KhmdhsSymvChainPlannerDialog.js :: Overlay',
  'MeletaiManager.js :: FolderModalOverlay',
  'MeletaiManager.js :: ModalOverlay',
  'PortalExport.js :: Overlay',
  'PortalSettingsModal.js :: Overlay',
  'PortfolioReportExportModal.js :: Overlay',
  'ProjectFormUnsavedModal.js :: Overlay',
  'ProsklisisFileManager.js :: Overlay',
  'ProsklisisManager.js :: TextDetailOverlay',
  'SavePdfDialog.js :: Overlay',
  'SiteDiaryPanel.js :: LightboxOverlay',
  'StatisticsExportModal.js :: Overlay',
  'SubprojectDetailModal.js :: EpPickerOverlay',
  'SubprojectExcelImportModal.js :: Overlay',
  'SubprojectLinkingModal.js :: ModalOverlay',
  'SubprojectReportChoiceModal.js :: Overlay',
  'SubprojectSiteDiaryModal.js :: Overlay',
  'TaskAssignmentManager.js :: NotifBackdrop',
  'TaskAssignmentWorkspace.js :: DepartModalBackdrop',
];

test('τα μεγάλα παράθυρα κρατούν σκούρο φόντο χωρίς θόλωμα', () => {
  for (const [file, name] of FLAT_SCRIMS) {
    const block = styledBlock(read(file), name);
    assert.equal(/backdrop-filter:\s*blur/.test(block), false, `${file} ${name}`);
    assert.match(block, /position:\s*fixed/, name);
    assert.match(block, /background:/, name);
  }
});

test('το σώμα των μεγάλων παραθύρων δεν θαλώνει τις κάρτες από πίσω', () => {
  for (const [file, name] of FLAT_SHELLS) {
    const block = styledBlock(read(file), name);
    assert.equal(/backdrop-filter:\s*blur/.test(block), false, `${file} ${name}`);
    assert.match(block, /background:/, name);
  }
});

test('τα μικρά πλαίσια, η στήλη και οι κάρτες κρατούν το θόλωμά τους', () => {
  for (const [file, name] of STILL_BLUR) {
    const block = styledBlock(read(file), name);
    assert.match(block, /backdrop-filter:\s*blur/, `${file} ${name}`);
  }
});

test('κανένα μεγάλο παράθυρο δεν ξαναβάζει θόλωμα σε όλη την οθόνη', () => {
  const found = [];
  for (const file of walk(path.join(root, 'src/components'))) {
    const rel = path.relative(path.join(root, 'src/components'), file).split(path.sep).join('/');
    found.push(...fullScreenBlurs(`src/components/${rel}`));
  }
  assert.deepEqual(found.sort(), [...REMAINING_FULLSCREEN_BLURS].sort());
});

test('η λίστα των καρτών μένει στη θέση της όταν ανοίγει παράθυρο', () => {
  const src = read('src/components/Dashboard.js');
  const listAt = src.indexOf('<ProjectCard');
  assert.ok(listAt > 0);
  const list = src.slice(Math.max(0, listAt - 800), listAt + 400);
  assert.equal(list.includes('heavyDashboardOverlayOpen'), false);
  assert.equal(list.includes('display: \'none\''), false);
  assert.equal(list.includes('display: "none"'), false);
  assert.match(src, /data-testid="dashboard-scroll"/);
  assert.equal(src.includes('findOrimanthiLinksForProject('), false);
});
