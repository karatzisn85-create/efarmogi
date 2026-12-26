/**
 * @jest-environment node
 */
import {
  applyManualContractFileToProject,
  attachPendingManualContractFiles,
  listManualContractFileNames,
  listManualContractStageEntries,
  projectHasManualContractEntry,
  readManualContractFileRef,
} from './khmdhsManualContract';
import { applyAdamChainResult } from './khmdhsChainApply';
import {
  migrateKhmdhsMultiToSingleForm,
  migrateKhmdhsSingleToMultiForm,
} from './khmdhsImplementationFormMigration';
import { buildProjectCardContractRows } from './projectCardDisplay';
import { getKhmdhsDisplayEntries, normalizeContractRow } from './khmdhsFields';

const fetchedWithoutContract = {
  implementationForm: 'Μια Σύμβαση',
  projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
  khmdhsChainSeedAdam: '26REQ018986961',
  khmdhsRequestAdam: '26REQ018986961',
  khmdhsRequestSnapshot: { referenceNumber: '26REQ018986961' },
  khmdhsAdam: '',
  khmdhsContractSnapshot: null,
  contractDate: '2026-08-10',
  contractAmount: '36.828,00',
  contractEndDate: '2027-02-10',
};

describe('χειροκίνητη σύμβαση — ένδειξη και αρχείο', () => {
  test('αναγνωρίζει σύμβαση που γράφτηκε επειδή το ΚΗΜΔΗΣ δεν την έδωσε', () => {
    expect(projectHasManualContractEntry(fetchedWithoutContract)).toBe(true);
    expect(listManualContractStageEntries(fetchedWithoutContract)).toHaveLength(1);
    expect(getKhmdhsDisplayEntries(fetchedWithoutContract)).toHaveLength(0);
  });

  test('δεν τη σημειώνει όταν υπάρχει σύμβαση από ΚΗΜΔΗΣ', () => {
    expect(projectHasManualContractEntry({
      ...fetchedWithoutContract,
      khmdhsAdam: '26SYMV019838498',
      khmdhsContractSnapshot: { referenceNumber: '26SYMV019838498' },
    })).toBe(false);
  });

  test('η κάρτα κρατά την ένδειξη χειροκίνητης καταχώρισης', () => {
    const rows = buildProjectCardContractRows(fetchedWithoutContract);
    expect(rows[0].manualEntry).toBe(true);
    expect(rows[0].date).toBe('2026-08-10');
  });

  test('το αρχείο μπαίνει στην ομάδα της σύμβασης', () => {
    const next = applyManualContractFileToProject(fetchedWithoutContract, null, {
      fileName: 'σύμβαση.pdf',
      sourcePath: 'C:\\temp\\σύμβαση.pdf',
    });
    expect(readManualContractFileRef(next).fileName).toBe('σύμβαση.pdf');
    expect(next.fileGroups[0].title).toBe('Σύμβαση');
    expect(next.fileGroups[0].files[0].name).toBe('σύμβαση.pdf');
  });

  test('η αλλαγή μορφής μεταφέρει το αρχείο στη γραμμή και πίσω', () => {
    const withFile = applyManualContractFileToProject(fetchedWithoutContract, null, {
      fileName: 'σύμβαση.pdf',
      sourcePath: '',
    });
    const multi = migrateKhmdhsSingleToMultiForm(withFile);
    expect(multi.contracts[0].manualContractFileName).toBe('σύμβαση.pdf');
    const back = migrateKhmdhsMultiToSingleForm({
      ...multi,
      implementationForm: 'Πολλές Συμβάσεις',
    });
    expect(back.manualContractFileName).toBe('σύμβαση.pdf');
  });

  test('στην αποθήκευση αντιγράφεται αρχείο που έμεινε με διαδρομή', () => {
    const pending = {
      ...fetchedWithoutContract,
      manualContractFileName: 'σύμβαση.pdf',
      manualContractFileSourcePath: 'C:\\temp\\σύμβαση.pdf',
    };
    const next = attachPendingManualContractFiles(pending);
    expect(next.fileGroups[0].files[0].path).toBe('C:\\temp\\σύμβαση.pdf');
  });

  test('αν το αρχείο υπάρχει ήδη στο υποέργο, δεν ξαναγράφεται από την αρχική διαδρομή', () => {
    const stored = {
      ...fetchedWithoutContract,
      manualContractFileName: 'σύμβαση.pdf',
      manualContractFileSourcePath: 'C:\\temp\\σύμβαση.pdf',
      fileGroups: [{ id: 'g1', title: 'Σύμβαση', files: [{ name: 'σύμβαση.pdf' }] }],
    };
    const next = attachPendingManualContractFiles(stored);
    expect(next.fileGroups[0].files[0].path).toBeUndefined();
    expect(next.manualContractFileSourcePath).toBe('');
  });

  test('το άνοιγμα πολλών συμβάσεων κρατά το αρχείο της γραμμής', () => {
    const row = normalizeContractRow({
      date: '2026-08-10',
      amount: '36.828,00',
      manualContractFileName: 'α.pdf',
      manualContractFileGroupId: 'g1',
      manualContractFileGroupTitle: 'Σύμβαση 1',
    });
    expect(row.manualContractFileName).toBe('α.pdf');
    expect(row.manualContractFileGroupTitle).toBe('Σύμβαση 1');
  });

  test('αν υπάρχει ήδη αρχείο χωρίς ομάδα με το ίδιο όνομα, η σύμβαση παίρνει άλλο όνομα', () => {
    const next = applyManualContractFileToProject(fetchedWithoutContract, null, {
      fileName: 'α.pdf',
      sourcePath: 'C:\\temp\\α.pdf',
      extraTakenNames: ['α.pdf'],
    });
    expect(readManualContractFileRef(next).fileName).toBe('α (1).pdf');
  });

  test('αν υπάρχει ήδη αρχείο με το ίδιο όνομα, η σύμβαση παίρνει άλλο όνομα', () => {
    const withOther = {
      ...fetchedWithoutContract,
      fileGroups: [{ id: 'g-other', title: 'Λοιπά', files: [{ name: 'α.pdf' }] }],
    };
    const next = applyManualContractFileToProject(withOther, null, {
      fileName: 'α.pdf',
      sourcePath: 'C:\\temp\\α.pdf',
    });
    expect(readManualContractFileRef(next).fileName).toBe('α (1).pdf');
    expect(next.fileGroups.find((group) => group.title === 'Λοιπά').files[0].name).toBe('α.pdf');
    expect(next.fileGroups.find((group) => group.title === 'Σύμβαση').files[0].name).toBe('α (1).pdf');
  });

  test('ανανέωση χωρίς σύμβαση κρατά το αρχείο της χειροκίνητης καταχώρισης', () => {
    const withFile = applyManualContractFileToProject(fetchedWithoutContract, null, {
      fileName: 'σύμβαση.pdf',
      sourcePath: '',
    });
    const { form } = applyAdamChainResult(withFile, {
      success: true,
      request: {
        adam: '26REQ018986961',
        snapshot: { referenceNumber: '26REQ018986961' },
        fetchedAt: '2026-12-26T19:29:41.577Z',
      },
      chainMeta: { seedAdam: '26REQ018986961', seedType: 'REQ' },
    }, { seedAdam: '26REQ018986961' });
    expect(form.manualContractFileName).toBe('σύμβαση.pdf');
    expect(listManualContractFileNames(form)).toEqual(['σύμβαση.pdf']);
    expect(projectHasManualContractEntry(form)).toBe(true);
  });

  test('όταν έρθει σύμβαση από ΚΗΜΔΗΣ η ένδειξη φεύγει και το αρχείο μένει', () => {
    const withFile = applyManualContractFileToProject(fetchedWithoutContract, null, {
      fileName: 'σύμβαση.pdf',
      sourcePath: '',
    });
    const later = {
      ...withFile,
      khmdhsAdam: '26SYMV019838498',
      khmdhsContractSnapshot: { referenceNumber: '26SYMV019838498' },
    };
    expect(projectHasManualContractEntry(later)).toBe(false);
    expect(listManualContractFileNames(later)).toEqual(['σύμβαση.pdf']);
    expect(later.fileGroups[0].files[0].name).toBe('σύμβαση.pdf');
  });
});
