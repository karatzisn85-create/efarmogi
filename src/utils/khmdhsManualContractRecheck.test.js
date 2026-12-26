/**
 * @jest-environment node
 */
import { applyAdamChainResult } from './khmdhsChainApply';
import {
  migrateKhmdhsSingleToMultiForm,
  migrateKhmdhsMultiToSingleForm,
} from './khmdhsImplementationFormMigration';
import {
  canSaveManualContractWithoutKhmdhsContract,
  retrievedChainMissingContract,
} from './khmdhsChainPresence';
import { formChainDisplaysContractPanels } from './khmdhsChainDerivedFields';

const chainWithoutContract = {
  success: true,
  request: {
    adam: '26REQ018986961',
    snapshot: { referenceNumber: '26REQ018986961', title: 'Αποδυτήρια' },
    fetchedAt: '2026-12-26T19:29:41.577Z',
  },
  notice: {
    adam: '26PROC019510492',
    snapshot: {
      referenceNumber: '26PROC019510492',
      mappedAssignmentProcedure: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ',
    },
    fetchedAt: '2026-12-26T19:29:41.577Z',
    mappedAssignmentProcedure: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ',
    contractProcessStartDate: '2026-05-11',
  },
  auction: {
    adam: '26AWRD019636424',
    snapshot: { referenceNumber: '26AWRD019636424' },
    fetchedAt: '2026-12-26T19:29:41.577Z',
  },
  payments: [{
    adam: '26PAY020331095',
    snapshot: { referenceNumber: '26PAY020331095', totalCostWithVAT: 36828 },
    fetchedAt: '2026-12-26T19:29:41.577Z',
  }],
  chainMeta: {
    seedAdam: '26REQ018986961',
    seedType: 'REQ',
    stageCounts: { requests: 1, notices: 1, auctions: 1, contracts: 0, payments: 1 },
  },
};

const manualSingle = {
  projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
  implementationForm: 'Μια Σύμβαση',
  assignmentProcedure: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ',
  contractProcessStartDate: '2026-05-11',
  projectBudget: '37.200,00',
  contractDate: '2026-08-10',
  contractAmount: '36.828,00',
  contractEndDate: '2027-02-10',
  apeAmount: '1.200,00',
  apeComments: 'ΑΠΕ δοκιμής',
  khmdhsAdam: '',
  khmdhsContractSnapshot: null,
  khmdhsChainSeedAdam: '26REQ018986961',
  khmdhsRequestAdam: '26REQ018986961',
  khmdhsRequestSnapshot: { referenceNumber: '26REQ018986961' },
  khmdhsNoticeAdam: '26PROC019510492',
  khmdhsNoticeSnapshot: { referenceNumber: '26PROC019510492' },
  khmdhsAwardAdam: '26AWRD019636424',
  khmdhsAwardSnapshot: { referenceNumber: '26AWRD019636424' },
  contracts: [],
};

describe('χειροκίνητη σύμβαση — επιβεβαίωση σεναρίων', () => {
  test('ανανέωση χωρίς σύμβαση κρατά ημερομηνία, ποσό, λήξη και ΑΠΕ', () => {
    const { form } = applyAdamChainResult(manualSingle, chainWithoutContract, {
      seedAdam: '26REQ018986961',
    });
    expect(form.contractDate).toBe('2026-08-10');
    expect(form.contractAmount).toBe('36.828,00');
    expect(form.contractEndDate).toBe('2027-02-10');
    expect(form.apeAmount).toBe('1.200,00');
    expect(form.apeComments).toBe('ΑΠΕ δοκιμής');
    expect(form.khmdhsAdam || '').toBe('');
  });

  test('αλλαγή σε πολλές συμβάσεις δεν γράφει τον ΑΔΑΜ αιτήματος ως σύμβαση', () => {
    const next = migrateKhmdhsSingleToMultiForm(manualSingle);
    expect(next.contracts[0].khmdhsAdam || '').toBe('');
    expect(next.contracts[0].date).toBe('2026-08-10');
    expect(next.contracts[0].amount).toBe('36.828,00');
    expect(formChainDisplaysContractPanels({
      ...next,
      implementationForm: 'Πολλές Συμβάσεις',
    })).toBe(false);
    expect(canSaveManualContractWithoutKhmdhsContract(
      { ...next, implementationForm: 'Πολλές Συμβάσεις' },
      next.contracts[0]
    )).toBe(true);
    expect(retrievedChainMissingContract(
      { ...next, implementationForm: 'Πολλές Συμβάσεις' },
      next.contracts[0]
    )).toBe(true);
  });

  test('επιστροφή σε μία σύμβαση δεν κάνει τον ΑΔΑΜ αιτήματος κωδικό σύμβασης', () => {
    const multi = {
      ...manualSingle,
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [{
        date: '2026-08-10',
        amount: '36.828,00',
        contractEndDate: '2027-02-10',
        khmdhsAdam: '26REQ018986961',
        khmdhsContractSnapshot: null,
      }],
    };
    const next = migrateKhmdhsMultiToSingleForm(multi);
    expect(next.khmdhsAdam || '').toBe('');
    expect(next.khmdhsChainSeedAdam).toBe('26REQ018986961');
    expect(canSaveManualContractWithoutKhmdhsContract(next)).toBe(true);
  });

  test('ανανέωση πολλών συμβάσεων χωρίς SYMV κρατά χειροκίνητη γραμμή', () => {
    const prev = {
      ...manualSingle,
      implementationForm: 'Πολλές Συμβάσεις',
      contractDate: '',
      contractAmount: '',
      contracts: [{
        date: '2026-08-10',
        amount: '36.828,00',
        contractEndDate: '2027-02-10',
        apeAmount: '1.200,00',
        comments: 'ΑΠΕ δοκιμής',
        khmdhsAdam: '',
        khmdhsContractSnapshot: null,
      }],
    };
    const { form } = applyAdamChainResult(prev, chainWithoutContract, {
      seedAdam: '26REQ018986961',
    });
    expect(form.contracts[0].date).toBe('2026-08-10');
    expect(form.contracts[0].amount).toBe('36.828,00');
    expect(form.contracts[0].contractEndDate).toBe('2027-02-10');
    expect(form.contracts[0].khmdhsAdam || '').toBe('');
  });
});
