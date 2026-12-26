import React, { useMemo } from 'react';
import styled from 'styled-components';
import KhmdhsStageCard from './KhmdhsStageCard';
import KhmdhsRequestDisplay from './KhmdhsRequestDisplay';
import KhmdhsCommitmentDisplay from './KhmdhsCommitmentDisplay';
import KhmdhsNoticeDisplay from './KhmdhsNoticeDisplay';
import KhmdhsAwardDisplay from './KhmdhsAwardDisplay';
import KhmdhsContractDetailDisplay from './KhmdhsContractDetailDisplay';
import KhmdhsSupplementaryDisplay from './KhmdhsSupplementaryDisplay';
import KhmdhsPaymentsDisplay from './KhmdhsPaymentsDisplay';
import KhmdhsSymvChainTimeline from './KhmdhsSymvChainTimeline';
import KhmdhsApeDisplay from './KhmdhsApeDisplay';
import KhmdhsManualExtensionDisplay from './KhmdhsManualExtensionDisplay';
import KhmdhsManualContractDisplay from './KhmdhsManualContractDisplay';
import { getKhmdhsDisplayEntries } from '../utils/khmdhsFields';
import {
  projectHasKhmdhsRequestData,
  buildKhmdhsRequestCardSummary,
  pickKhmdhsRequestSnapshot,
  collectKhmdhsRequestAdams,
} from '../utils/khmdhsRequestFields';
import { projectHasKhmdhsNoticeData, buildKhmdhsNoticeCardSummary, getProjectAssignmentProcedure } from '../utils/khmdhsNoticeFields';
import {
  projectHasKhmdhsAwardData,
  buildKhmdhsAwardCardSummary,
  pickKhmdhsAwardSnapshot,
  collectKhmdhsAwardEntries,
} from '../utils/khmdhsAwardFields';
import {
  projectHasKhmdhsCommitmentData,
  projectHasKhmdhsPaymentData,
  getKhmdhsPaymentEntries,
  buildKhmdhsCommitmentCardSummary,
  buildKhmdhsPaymentsTotals,
  collectKhmdhsCommitmentDecisions,
} from '../utils/khmdhsChainExtraFields';
import { buildKhmdhsContractCardSummary } from '../utils/khmdhsContractDisplayFields';
import {
  getKhmdhsSupplementaryStageEntries,
  projectHasKhmdhsSupplementaryData,
  buildKhmdhsSupplementaryCardSummary,
  buildSupplementaryStageTitle,
  isSupplementaryApeEligible,
} from '../utils/khmdhsSupplementaryStageEntries';
import { LIFECYCLE_STAGE_META } from '../utils/khmdhsLifecycleStages';
import { isMultipleContractsForm } from '../utils/khmdhsFields';
import {
  buildApeCardSummary,
  buildApeSummarySuffix,
  formatApeAmountDisplay,
  hasApeEntryData,
  listContractApeEntries,
  getLatestContractApeAmount,
  isLatestContractApeEntry,
  hasSupplementaryApe,
  readContractApeFields,
  readSupplementaryApeFields,
  readApeFileRef,
  shouldShowApeSubCard,
} from '../utils/khmdhsApeEntry';
import { formatProjectAmountDisplay, getKhmdhsAmountSanityReference } from '../utils/projectAmountUtils';
import { listContractExtensionEntries } from '../utils/khmdhsManualContractExtension';
import {
  MANUAL_CONTRACT_ENTRY_LABEL,
  listManualContractStageEntries,
} from '../utils/khmdhsManualContract';
import KhmdhsApeEntryButton from './KhmdhsApeEntryButton';

export function projectHasKhmdhsFormResults(project) {
  if (!project) return false;
  return (
    projectHasKhmdhsRequestData(project)
    || projectHasKhmdhsCommitmentData(project)
    || projectHasKhmdhsNoticeData(project)
    || projectHasKhmdhsAwardData(project)
    || getKhmdhsDisplayEntries(project).length > 0
    || projectHasKhmdhsSupplementaryData(project)
    || projectHasKhmdhsPaymentData(project)
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function buildReqSummary(project) {
  const s = buildKhmdhsRequestCardSummary(project?.khmdhsRequestSnapshot);
  if (!s) return '';
  const parts = [s.title, s.amount].filter(Boolean);
  return parts.join(' · ');
}

function buildCommitSummary(project) {
  const decisions = collectKhmdhsCommitmentDecisions(project).filter((d) => d?.snapshot);
  if (decisions.length === 0) {
    const s = buildKhmdhsCommitmentCardSummary(project?.khmdhsCommitmentSnapshot);
    if (!s) return '';
    return [s.title, s.amount].filter(Boolean).join(' · ');
  }
  if (decisions.length === 1) {
    const s = buildKhmdhsCommitmentCardSummary(decisions[0].snapshot);
    if (!s) return '';
    return [s.title, s.amount].filter(Boolean).join(' · ');
  }
  return `${decisions.length} αποφάσεις ανάληψης υποχρέωσης`;
}

function buildProcSummary(project) {
  const s = buildKhmdhsNoticeCardSummary(project?.khmdhsNoticeSnapshot);
  const procedure = getProjectAssignmentProcedure(project) || s?.procedure || '';
  if (!s && !procedure) return '';
  const parts = [procedure, s?.amount].filter(Boolean);
  return parts.join(' · ');
}

function buildAwrdSummary(project, entry = null) {
  const snap = pickKhmdhsAwardSnapshot(entry?.snapshot || project?.khmdhsAwardSnapshot);
  const s = buildKhmdhsAwardCardSummary(snap);
  if (!s) return entry?.title || entry?.adam || '';
  const parts = [s.contractor, s.amount, s.awardDate].filter(Boolean);
  return parts.join(' · ') || entry?.title || '';
}

function buildSymvSummary(entry, project, arrayIndex) {
  const s = buildKhmdhsContractCardSummary(entry?.snapshot, {
    storedAmount: entry?.storedAmount || '',
    storedDate: entry?.storedDate || '',
  });
  const parts = [];
  if (s?.title) parts.push(s.title);
  if (s?.contractor) parts.push(s.contractor);
  const apeTarget = { kind: 'contract', arrayIndex };
  if (!hasApeEntryData(project, apeTarget)) {
    const apeSuffix = buildApeSummarySuffix(project, apeTarget);
    if (apeSuffix) {
      parts.push(apeSuffix);
    } else if (s?.amount) {
      parts.push(s.amount);
    }
  } else if (s?.amount) {
    parts.push(s.amount);
  }
  if (s?.signedDate) parts.push(s.signedDate);
  return parts.join(' · ');
}

function buildSymvStageTitle(entry, idx, total) {
  const rl = String(entry?.roleLabel || '').trim().replace(/\s*\(επιλεγμένη\)/i, '').trim();
  if (rl) return rl;
  return total > 1
    ? `Σύμβαση ${entry.contractIndex != null ? entry.contractIndex : idx + 1}`
    : 'Σύμβαση';
}

function buildPaySummary(project) {
  const totals = buildKhmdhsPaymentsTotals(project);
  if (!totals.count) return '';
  const displayAmt = totals.displayTotalGross;
  const amtStr = displayAmt != null
    ? `${displayAmt.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    : '';
  const suffix = totals.hasUserClassification && totals.rawTotalGross !== totals.countableTotalGross
    ? ' (μετά χαρακτηρισμό)'
    : '';
  const parts = [
    `${totals.count} ένταλμα${totals.count !== 1 ? 'τα' : ''}`,
    amtStr ? `${amtStr}${suffix}` : '',
  ].filter(Boolean);
  return parts.join(' · ');
}

// ── Styled ───────────────────────────────────────────────────────────────────

const ResultsShell = styled.div`
  margin-top: 0.75rem;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid rgba(99, 102, 241, 0.14);
  background: linear-gradient(180deg, #f8faff 0%, #ffffff 38%);
  box-shadow:
    0 1px 2px rgba(15, 23, 42, 0.04),
    0 8px 28px rgba(79, 70, 229, 0.08);
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1.05rem;
  background: linear-gradient(135deg, #4338ca 0%, #4f46e5 48%, #6366f1 100%);
  color: #fff;
`;

const SectionHeaderMain = styled.div`
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
`;

const SectionHeaderIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.16);
  font-size: 1rem;
  flex-shrink: 0;
`;

const SectionHeaderText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
`;

const SectionTitle = styled.span`
  font-size: 0.92rem;
  font-weight: 800;
  letter-spacing: -0.01em;
`;

const SectionSubtitle = styled.span`
  font-size: 0.72rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.82);
`;

const StageCountBadge = styled.span`
  flex-shrink: 0;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.28);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.02em;
`;

const CardStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.85rem 0.9rem 1rem;
`;

/**
 * Αποτελέσματα ΚΗΜΔΗΣ στη φόρμα — ξεχωριστά ανά στάδιο (REQ → PROC → AWRD → SYMV).
 *
 * @param {{
 *   project: object,
 *   canEditApe?: boolean,
 *   onOpenApeEntry?: (target: object) => void,
 *   onOpenManualExtension?: (target: object) => void,
 * }} props
 */
export default function KhmdhsFormStageResults({
  project,
  canEditApe = false,
  onOpenApeEntry,
  onOpenManualExtension,
}) {
  const contractEntries = useMemo(() => getKhmdhsDisplayEntries(project), [project]);
  const manualContractEntries = useMemo(() => listManualContractStageEntries(project), [project]);
  const supplementaryEntries = useMemo(
    () => getKhmdhsSupplementaryStageEntries(project),
    [project]
  );
  const hasResults = projectHasKhmdhsFormResults(project);

  const commitDecisions = useMemo(
    () => collectKhmdhsCommitmentDecisions(project),
    [project]
  );
  const requestAdams = useMemo(
    () => collectKhmdhsRequestAdams(project),
    [project]
  );
  const awardEntries = useMemo(
    () => collectKhmdhsAwardEntries(project),
    [project]
  );

  const stageCount = useMemo(() => {
    let n = 0;
    if (projectHasKhmdhsRequestData(project)) n += 1;
    if (commitDecisions.length > 0) n += 1;
    if (projectHasKhmdhsNoticeData(project)) n += 1;
    n += Math.max(awardEntries.length, projectHasKhmdhsAwardData(project) ? 1 : 0);
    n += contractEntries.length;
    n += manualContractEntries.length;
    n += supplementaryEntries.length;
    if (projectHasKhmdhsPaymentData(project)) n += 1;
    return n;
  }, [project, commitDecisions, contractEntries, manualContractEntries, supplementaryEntries, awardEntries]);

  if (!hasResults) return null;

  let stepCounter = 0;
  const nextStep = () => { stepCounter += 1; return stepCounter; };

  return (
    <ResultsShell>
      <SectionHeader>
        <SectionHeaderMain>
          <SectionHeaderIcon aria-hidden>🔗</SectionHeaderIcon>
          <SectionHeaderText>
            <SectionTitle>Αποτελέσματα από ΚΗΜΔΗΣ</SectionTitle>
            <SectionSubtitle>Χρονολογική αλυσίδα διαδικασίας</SectionSubtitle>
          </SectionHeaderText>
        </SectionHeaderMain>
        <StageCountBadge>{stageCount} στάδια</StageCountBadge>
      </SectionHeader>

      <CardStack>
        {/* ── REQ — Πρωτογενές αίτημα ──────────────────────────────── */}
        {projectHasKhmdhsRequestData(project) && (
          <KhmdhsStageCard
            stageType="REQ"
            icon={LIFECYCLE_STAGE_META.REQ.icon}
            title={requestAdams.length > 1
              ? `Πρωτογενή αιτήματα (${requestAdams.length})`
              : 'Πρωτογενές αίτημα'}
            adam={requestAdams.length === 1 ? (project.khmdhsRequestAdam || requestAdams[0] || '') : ''}
            stepNumber={nextStep()}
            statusLabel={requestAdams.length > 1
              ? `${requestAdams.length} πρωτογενή`
              : (pickKhmdhsRequestSnapshot(project.khmdhsRequestSnapshot) ? 'Ανακτήθηκε' : undefined)}
            statusOk={!!pickKhmdhsRequestSnapshot(project.khmdhsRequestSnapshot) || requestAdams.length > 1}
            summary={buildReqSummary(project)}
            scrollId="stage-REQ"
          >
            <KhmdhsRequestDisplay project={project} variant="detail" extraRequestAdams={requestAdams} />
          </KhmdhsStageCard>
        )}

        {/* ── COMMIT — Απόφαση(εις) ανάληψης υποχρέωσης ───────────── */}
        {commitDecisions.length > 0 && (
          <KhmdhsStageCard
            stageType="COMMIT"
            icon={LIFECYCLE_STAGE_META.COMMIT.icon}
            title={commitDecisions.length > 1
              ? `Αποφάσεις ανάληψης (${commitDecisions.length})`
              : 'Απόφαση ανάληψης υποχρέωσης'}
            adam={commitDecisions.length === 1 ? (commitDecisions[0].adam || '') : ''}
            stepNumber={nextStep()}
            statusLabel="Ανακτήθηκε"
            statusOk
            summary={buildCommitSummary(project)}
            scrollId="stage-COMMIT"
          >
            <KhmdhsCommitmentDisplay project={project} variant="detail" />
          </KhmdhsStageCard>
        )}

        {/* ── PROC — Δημοσίευση ────────────────────────────────────── */}
        {projectHasKhmdhsNoticeData(project) && (
          <KhmdhsStageCard
            stageType="PROC"
            icon={LIFECYCLE_STAGE_META.PROC.icon}
            title={LIFECYCLE_STAGE_META.PROC.label}
            adam={project.khmdhsNoticeAdam}
            stepNumber={nextStep()}
            statusLabel="Ανακτήθηκε"
            statusOk
            summary={buildProcSummary(project)}
            scrollId="stage-PROC"
          >
            <KhmdhsNoticeDisplay project={project} variant="detail" />
          </KhmdhsStageCard>
        )}

        {/* ── AWRD — Ανάθεση ────────────────────────────────────────── */}
        {awardEntries.map((entry, idx) => (
          <KhmdhsStageCard
            key={entry.adam || `awrd-${idx}`}
            stageType="AWRD"
            icon={LIFECYCLE_STAGE_META.AWRD.icon}
            title={awardEntries.length > 1 ? `Ανάθεση ${idx + 1}` : 'Ανάθεση'}
            adam={entry.adam}
            stepNumber={nextStep()}
            statusLabel={entry.snapshot ? 'Ανακτήθηκε' : 'ΑΔΑΜ αλυσίδας'}
            statusOk={!!entry.snapshot}
            summary={buildAwrdSummary(project, entry)}
            scrollId={idx === 0 ? 'stage-AWRD' : `stage-AWRD-${idx}`}
          >
            <KhmdhsAwardDisplay project={project} entry={entry} variant="detail" />
          </KhmdhsStageCard>
        ))}

        {/* ── SYMV — Σύμβαση / Συμβάσεις ───────────────────────────── */}
        {contractEntries.map((entry, idx) => {
          const step = nextStep();
          const arrayIndex = isMultipleContractsForm(project?.implementationForm) ? idx : 0;
          const summary = buildSymvSummary(entry, project, arrayIndex);
          const label = buildSymvStageTitle(entry, idx, contractEntries.length);
          const apeTarget = { kind: 'contract', arrayIndex, title: label };
          const apeEntries = listContractApeEntries(project, arrayIndex);
          const extensionEntries = listContractExtensionEntries(project, arrayIndex);
          const extensionTarget = { arrayIndex, title: label };
          const openNewExtension = () => onOpenManualExtension?.({ ...extensionTarget, entryId: null });
          const sanityRef = getKhmdhsAmountSanityReference(project);
          const contractRef = entry.storedAmount || '';
          // Το αποθηκευμένο ποσό είναι αυθεντικό — καμία «διόρθωση κλίμακας» (÷100) στην προβολή.
          const contractAmtFmt = formatProjectAmountDisplay(contractRef, 0);
          const latestApeFmt = formatApeAmountDisplay(
            getLatestContractApeAmount(project, arrayIndex),
            contractAmtFmt || contractRef,
            sanityRef
          );
          const hasApeEntries = apeEntries.length > 0;
          const openNewApe = () => onOpenApeEntry?.({ ...apeTarget, entryId: null });
          return (
            <React.Fragment key={entry.contractIndex ?? `symv-${idx}`}>
              <KhmdhsStageCard
                stageType="SYMV"
                icon={LIFECYCLE_STAGE_META.SYMV.icon}
                title={label}
                adam={entry.adam || (entry.snapshot?.referenceNumber ?? '')}
                stepNumber={step}
                statusLabel={
                  contractAmtFmt
                    ? `${contractAmtFmt} €`
                    : (hasApeEntries && latestApeFmt ? `ΑΠΕ ${latestApeFmt} €` : (entry.snapshot ? 'Ενεργή' : undefined))
                }
                statusOk={!!entry.snapshot && !entry.snapshot?.cancelled}
                statusWarn={!!entry.snapshot?.cancelled}
                summary={summary}
                scrollId={`stage-SYMV-${idx}`}
                headerAction={(
                  <>
                    {canEditApe && onOpenApeEntry ? (
                      <KhmdhsApeEntryButton
                        hasApe={false}
                        shortLabel="+"
                        title="Νέος ΑΠΕ"
                        onClick={openNewApe}
                      />
                    ) : null}
                    {canEditApe && onOpenManualExtension ? (
                      <KhmdhsApeEntryButton
                        hasApe={false}
                        variant="amber"
                        shortLabel="⏱"
                        title="Νέα παράταση σύμβασης (εκτός ΚΗΜΔΗΣ)"
                        onClick={openNewExtension}
                      />
                    ) : null}
                  </>
                )}
              >
                <KhmdhsContractDetailDisplay
                  entry={entry}
                  variant="detail"
                  symvChainPlan={project?.khmdhsSymvChainPlan}
                  apeAmount={hasApeEntries ? '' : ''}
                  khmdhsAmount={entry.storedAmount || ''}
                  apeFileName=""
                  project={project}
                  arrayIndex={arrayIndex}
                />
                {idx === 0 && project?.khmdhsSymvChainPlan?.items?.length > 0 && (
                  <KhmdhsSymvChainTimeline project={project} />
                )}
              </KhmdhsStageCard>
              {apeEntries.map((apeEntry, apeIdx) => {
                const entryTarget = { ...apeTarget, entryId: apeEntry.id };
                const entryFields = readContractApeFields(project, arrayIndex, apeEntry.id);
                const entryFmt = formatApeAmountDisplay(
                  entryFields.apeAmount,
                  entryFields.khmdhsAmount || contractAmtFmt || contractRef,
                  sanityRef
                );
                const apeTitleDate = entryFields.documentDate
                  ? new Date(`${entryFields.documentDate}T12:00:00`).toLocaleDateString('el-GR')
                  : '';
                const apeCardTitle = apeTitleDate
                  ? `ΑΠΕ — ${label} (${apeTitleDate})`
                  : (apeEntries.length > 1 ? `ΑΠΕ — ${label} ${apeIdx + 1}` : `ΑΠΕ — ${label}`);
                const isLatest = isLatestContractApeEntry(project, arrayIndex, apeEntry.id);
                return (
                  <KhmdhsStageCard
                    key={apeEntry.id}
                    nested
                    stageType="APE"
                    icon="📑"
                    title={apeCardTitle}
                    adam={entryFields.diavgeiaAda || entryFields.sourceAdam || ''}
                    statusLabel={
                      entryFmt
                        ? `${entryFmt} €${isLatest && apeEntries.length > 1 ? ' · τρέχον ποσό' : ''}`
                        : 'καταχωρημένο'
                    }
                    statusOk
                    summary={buildApeCardSummary(project, entryTarget)}
                    scrollId={`stage-APE-contract-${idx}-${apeEntry.id}`}
                    headerAction={canEditApe && onOpenApeEntry ? (
                      <KhmdhsApeEntryButton
                        hasApe
                        shortLabel="✎"
                        title="Επεξεργασία ΑΠΕ"
                        onClick={() => onOpenApeEntry?.(entryTarget)}
                      />
                    ) : null}
                  >
                    <KhmdhsApeDisplay
                      project={project}
                      target={entryTarget}
                      parentTitle={label}
                      variant="detail"
                    />
                  </KhmdhsStageCard>
                );
              })}
              {extensionEntries.map((extEntry, extIdx) => {
                const entryTarget = { ...extensionTarget, entryId: extEntry.id };
                const extTitleDate = extEntry.documentDate
                  ? new Date(`${extEntry.documentDate}T12:00:00`).toLocaleDateString('el-GR')
                  : '';
                const extCardTitle = extTitleDate
                  ? `Παράταση — ${label} (${extTitleDate})`
                  : (extensionEntries.length > 1 ? `Παράταση — ${label} ${extIdx + 1}` : `Παράταση — ${label}`);
                const newEndDateFmt = extEntry.newEndDate
                  ? new Date(`${extEntry.newEndDate}T12:00:00`).toLocaleDateString('el-GR')
                  : '';
                return (
                  <KhmdhsStageCard
                    key={extEntry.id}
                    nested
                    stageType="EXT"
                    icon="⏱"
                    title={extCardTitle}
                    adam={extEntry.diavgeiaAda || ''}
                    statusLabel={newEndDateFmt ? `Νέα λήξη: ${newEndDateFmt}` : 'καταχωρημένο'}
                    statusOk
                    summary={extEntry.comments || ''}
                    scrollId={`stage-EXT-contract-${idx}-${extEntry.id}`}
                    headerAction={canEditApe && onOpenManualExtension ? (
                      <KhmdhsApeEntryButton
                        hasApe
                        variant="amber"
                        shortLabel="✎"
                        title="Επεξεργασία παράτασης"
                        onClick={() => onOpenManualExtension?.(entryTarget)}
                      />
                    ) : null}
                  >
                    <KhmdhsManualExtensionDisplay
                      project={project}
                      arrayIndex={arrayIndex}
                      entryId={extEntry.id}
                      parentTitle={label}
                      variant="detail"
                    />
                  </KhmdhsStageCard>
                );
              })}
            </React.Fragment>
          );
        })}

        {manualContractEntries.map((entry, idx) => {
          const summary = [
            MANUAL_CONTRACT_ENTRY_LABEL,
            entry.date ? `υπογραφή ${entry.date}` : '',
            entry.fileName ? `αρχείο ${entry.fileName}` : '',
          ].filter(Boolean).join(' · ');
          return (
            <KhmdhsStageCard
              key={`manual-symv-${entry.arrayIndex}`}
              stageType="SYMV"
              icon={LIFECYCLE_STAGE_META.SYMV.icon}
              title={entry.label}
              stepNumber={nextStep()}
              statusLabel={MANUAL_CONTRACT_ENTRY_LABEL}
              statusWarn
              summary={summary}
              scrollId={`stage-SYMV-manual-${idx}`}
            >
              <KhmdhsManualContractDisplay
                project={project}
                arrayIndex={entry.arrayIndex}
                parentTitle={entry.label}
                variant="detail"
              />
            </KhmdhsStageCard>
          );
        })}

        {/* ── SUPP — Συμπληρωματικές συμβάσεις ───────────────────────── */}
        {supplementaryEntries.map((entry, idx) => {
          const summaryBase = buildKhmdhsSupplementaryCardSummary(entry);
          const apeTarget = { kind: 'supplementary', arrayIndex: idx };
          const apeEligible = isSupplementaryApeEligible(entry);
          const showApeCard = shouldShowApeSubCard(project, apeTarget, entry);
          const apeSuffix = apeEligible && !showApeCard ? buildApeSummarySuffix(project, apeTarget) : '';
          const summary = [summaryBase, apeSuffix].filter(Boolean).join(' · ');
          const title = buildSupplementaryStageTitle(entry);
          const showApeButton = canEditApe && onOpenApeEntry && apeEligible;
          const hasApe = apeEligible && hasSupplementaryApe(project, idx);
          const { apeAmount } = readSupplementaryApeFields(project, idx);
          const apeFmt = formatApeAmountDisplay(apeAmount);
          const openApe = () => onOpenApeEntry?.({ ...apeTarget, title });
          return (
            <React.Fragment key={`SUPP-${entry.adam || idx}`}>
              <KhmdhsStageCard
                stageType="SUPP"
                icon={LIFECYCLE_STAGE_META.SUPP.icon}
                title={title}
                stepNumber={nextStep()}
                statusLabel={apeEligible && hasApe && apeFmt ? `ΑΠΕ ${apeFmt} €` : (entry.adam || 'καταχωρημένη')}
                statusOk
                summary={summary}
                scrollId={`stage-SUPP-${idx}`}
                headerAction={showApeButton ? (
                  <KhmdhsApeEntryButton
                    hasApe={showApeCard}
                    shortLabel="ΑΠΕ"
                    title={showApeCard ? 'Επεξεργασία ΑΠΕ' : 'Καταχώριση ΑΠΕ'}
                    onClick={openApe}
                  />
                ) : null}
              >
                <KhmdhsSupplementaryDisplay entry={entry} variant="detail" />
              </KhmdhsStageCard>
              {showApeCard ? (
                <KhmdhsStageCard
                  nested
                  stageType="APE"
                  icon="📑"
                  title={`ΑΠΕ — ${title}`}
                  adam={readSupplementaryApeFields(project, idx).diavgeiaAda
                    || readSupplementaryApeFields(project, idx).sourceAdam
                    || ''}
                  statusLabel={apeFmt ? `${apeFmt} €` : 'καταχωρημένο'}
                  statusOk
                  summary={buildApeCardSummary(project, apeTarget)}
                  scrollId={`stage-APE-supp-${idx}`}
                  headerAction={showApeButton ? (
                    <KhmdhsApeEntryButton
                      hasApe
                      shortLabel="✎"
                      title="Επεξεργασία ΑΠΕ"
                      onClick={openApe}
                    />
                  ) : null}
                >
                  <KhmdhsApeDisplay
                    project={project}
                    target={apeTarget}
                    parentTitle={title}
                    variant="detail"
                  />
                </KhmdhsStageCard>
              ) : null}
            </React.Fragment>
          );
        })}

        {/* ── PAY — Εντάλματα πληρωμής ─────────────────────────────── */}
        {projectHasKhmdhsPaymentData(project) && (
          <KhmdhsStageCard
            stageType="PAY"
            icon={LIFECYCLE_STAGE_META.PAY.icon}
            title="Εντάλματα πληρωμής"
            stepNumber={nextStep()}
            statusLabel={`${getKhmdhsPaymentEntries(project).length} εντάλματα`}
            statusOk
            summary={buildPaySummary(project)}
            scrollId="stage-PAY"
          >
            <KhmdhsPaymentsDisplay project={project} variant="detail" />
          </KhmdhsStageCard>
        )}
      </CardStack>
    </ResultsShell>
  );
}
