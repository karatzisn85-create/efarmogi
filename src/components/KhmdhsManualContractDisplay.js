import React, { useMemo } from 'react';
import KhmdhsPanelDisplay from './KhmdhsPanelDisplay';
import { formatDateEl } from '../utils/dateFormat';
import {
  MANUAL_CONTRACT_ENTRY_HINT,
  MANUAL_CONTRACT_ENTRY_LABEL,
  listManualContractStageEntries,
} from '../utils/khmdhsManualContract';

export default function KhmdhsManualContractDisplay({
  project,
  arrayIndex = 0,
  parentTitle = '',
  variant = 'detail',
}) {
  const entry = useMemo(() => {
    const entries = listManualContractStageEntries(project);
    return entries.find((item) => item.arrayIndex === arrayIndex) || entries[0] || null;
  }, [project, arrayIndex]);

  const groups = useMemo(() => {
    if (!entry) return [];
    const rows = [
      { label: 'Προέλευση', value: MANUAL_CONTRACT_ENTRY_LABEL, highlight: true, fullWidth: true },
      { label: 'Σημείωση', value: MANUAL_CONTRACT_ENTRY_HINT, fullWidth: true },
    ];
    if (entry.date) {
      rows.push({ label: 'Ημ. υπογραφής', value: formatDateEl(entry.date, '') || entry.date, highlight: true });
    }
    if (entry.amount) {
      rows.push({ label: 'Ποσό', value: `${entry.amount} €`, highlight: true });
    }
    if (entry.endDate) {
      rows.push({ label: 'Ημ. λήξης', value: formatDateEl(entry.endDate, '') || entry.endDate });
    }
    const out = [{ id: 'manual-contract', title: 'Στοιχεία σύμβασης', icon: '📝', rows }];
    if (entry.fileName) {
      const fileRows = [
        { label: 'Όνομα αρχείου', value: entry.fileName, highlight: true, fullWidth: true },
      ];
      if (entry.fileGroupTitle) {
        fileRows.push({ label: 'Ομάδα αρχείων', value: entry.fileGroupTitle });
      }
      out.push({ id: 'file', title: 'Αρχείο υποέργου', icon: '📎', rows: fileRows });
    }
    return out;
  }, [entry]);

  if (!entry) return null;

  const summaryChips = [
    { label: 'Προέλευση', value: MANUAL_CONTRACT_ENTRY_LABEL, strong: true, highlight: true },
  ];
  if (entry.amount) summaryChips.push({ label: 'Ποσό', value: `${entry.amount} €`, strong: true });
  if (entry.date) summaryChips.push({ label: 'Υπογραφή', value: formatDateEl(entry.date, '') || entry.date });
  if (entry.fileName) summaryChips.push({ label: 'Αρχείο', value: entry.fileName });

  return (
    <KhmdhsPanelDisplay
      themeKey="contract"
      title={parentTitle ? `📄 ${parentTitle}` : '📄 Σύμβαση'}
      subtitle={variant === 'detail' ? MANUAL_CONTRACT_ENTRY_HINT : undefined}
      groups={groups}
      summaryChips={summaryChips}
      variant={variant}
      defaultExpanded={variant === 'detail'}
    />
  );
}
