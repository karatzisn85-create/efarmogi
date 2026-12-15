/**
 * @jest-environment node
 */
import {
  applyReviewResolution,
  isContractAmountUserProtected,
  KHMDHS_REVIEW_STATUS,
  KHMDHS_RESOLUTION_SOURCE,
} from './khmdhsDataQualityReport';
import { applyAdamChainResult, applyChainCharacterizationToForm } from './khmdhsChainApply';
import { applyUserEditsAfterKhmdhsFetch } from './khmdhsFieldOverrides';
import {
  buildKhmdhsContractCardSummary,
  buildKhmdhsContractDisplayGroups,
} from './khmdhsContractDisplayFields';
import {
  formKhmdhsHidesManualContractDate,
  formKhmdhsHidesManualContractEndDate,
  mergeKhmdhsSupplementaryIntoForm,
} from './khmdhsChainDerivedFields';

const { buildKhmdhsDataQualityReport } = require('../../public/khmdhsDataQualityReport');

describe('khmdhs review amount protection', () => {
  const reviewItem = {
    fieldId: 'contractAmount',
    contractIndex: null,
    status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
    displayValue: '267.823,47 €',
    label: 'Ποσό σύμβασης (με ΦΠΑ)',
  };

  test('applyReviewResolution records override when amount differs from ΚΗΜΔΗΣ', () => {
    const form = {
      contractAmount: '',
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    };
    const review = { items: [reviewItem], resolutions: {} };
    const { formData, review: nextReview } = applyReviewResolution(form, review, reviewItem, {
      value: '74.155,85',
      source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
    });
    expect(formData.contractAmount).toBe('74.155,85');
    expect(formData.khmdhsUserEdits.fieldOverrides.contractAmount?.value).toBe('74.155,85');
    expect(nextReview.resolutions['contractAmount::shared']?.value).toBe('74.155,85');
  });

  test('chain recompute does not overwrite user-protected contract amount', () => {
    const form = {
      contractAmount: '74.155,85',
      khmdhsContractChainHistory: [
        { adam: '22SYMV', isRoot: true, order: 0, contractAmount: '267.823,47' },
        { adam: '24SYMV', isRoot: false, order: 1, contractAmount: '74.155,85', kind: 'modification' },
      ],
      khmdhsUserEdits: {
        fieldOverrides: {
          contractAmount: {
            value: '74.155,85',
            khmdhsValue: '267.823,47',
            label: 'Ποσό σύμβασης',
          },
        },
        excludedChainAdams: [],
        journal: [],
      },
      khmdhsDataQualityReview: {
        items: [reviewItem],
        resolutions: {
          'contractAmount::shared': {
            value: '74.155,85',
            source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
          },
        },
      },
    };
    expect(isContractAmountUserProtected(form, form.khmdhsDataQualityReview, null)).toBe(true);
    const next = applyChainCharacterizationToForm(form, form.khmdhsDataQualityReview, { fullRecompute: true });
    expect(next.contractAmount).toBe('74.155,85');
  });

  test('display shows stored amount when it differs from ΚΗΜΔΗΣ snapshot', () => {
    const snapshot = {
      referenceNumber: '24SYMV015482244',
      contractBudget: 215987.47,
      contractAmountSource: 'award',
    };
    const groups = buildKhmdhsContractDisplayGroups(snapshot, { storedAmount: '74.155,85' });
    const financial = groups.find((g) => g.id === 'financial');
    const labels = financial.rows.map((r) => r.label);
    expect(labels.some((l) => /καταχωρημένο στο υποέργο/i.test(l))).toBe(true);
    expect(labels.some((l) => /από ΚΗΜΔΗΣ/i.test(l))).toBe(true);
  });

  test('η χειροκίνητη ημερομηνία φαίνεται όταν το ΚΗΜΔΗΣ δεν έχει υπογραφή', () => {
    const snapshot = {
      referenceNumber: '24SYMV015482244',
      anadoxosName: 'ΑΝΑΔΟΧΟΣ',
      title: 'Σύμβαση',
    };
    const groups = buildKhmdhsContractDisplayGroups(snapshot, { storedDate: '2024-03-15' });
    const dates = groups.find((g) => g.id === 'dates');
    expect(dates.rows.some((r) => r.label === 'Ημ. υπογραφής (καταχωρημένη στο υποέργο)' && r.value.includes('2024'))).toBe(true);
    const summary = buildKhmdhsContractCardSummary(snapshot, { storedDate: '2024-03-15' });
    expect(summary.signedDate).toMatch(/2024/);
  });

  test('η λήξη που έγραψε ο υπάλληλος δεν κρύβεται μόνο και μόνο επειδή υπάρχει ΑΔΑΜ', () => {
    const project = {
      khmdhsAdam: '24SYMV015482244',
      contractEndDate: '2026-12-31',
      khmdhsContractSnapshot: { referenceNumber: '24SYMV015482244', anadoxosName: 'Α' },
    };
    expect(formKhmdhsHidesManualContractEndDate(project)).toBe(false);
    expect(formKhmdhsHidesManualContractEndDate({
      ...project,
      khmdhsContractSnapshot: { ...project.khmdhsContractSnapshot, endDate: '2026-06-01' },
    })).toBe(true);
  });

  test('chain recompute δεν σβήνει χειροκίνητη ημερομηνία σύμβασης', () => {
    const form = {
      contractDate: '2024-03-15',
      contractAmount: '10.000,00',
      khmdhsContractChainHistory: [
        { adam: '22SYMV', isRoot: true, order: 0, contractDate: '2020-01-01', contractAmount: '10.000,00' },
        {
          adam: '24SYMV',
          isRoot: false,
          order: 1,
          contractDate: '2022-05-05',
          kind: 'republication',
        },
      ],
      khmdhsUserEdits: {
        fieldOverrides: {
          contractDate: { value: '2024-03-15', khmdhsValue: '2020-01-01', label: 'Ημερομηνία σύμβασης' },
        },
        excludedChainAdams: [],
        journal: [],
      },
      khmdhsDataQualityReview: { items: [], resolutions: {} },
    };
    const next = applyChainCharacterizationToForm(form, form.khmdhsDataQualityReview, { fullRecompute: true });
    expect(next.contractDate).toBe('2024-03-15');
    const unprotected = {
      ...form,
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    };
    const overwritten = applyChainCharacterizationToForm(
      unprotected,
      unprotected.khmdhsDataQualityReview,
      { fullRecompute: true }
    );
    expect(overwritten.contractDate).not.toBe('2024-03-15');
  });

  test('χειροκίνητο ποσό παράλληλης σύμβασης γράφεται στη σύμβαση με τον ίδιο ΑΔΑΜ', () => {
    const item = {
      fieldId: 'contractAmount',
      contractIndex: 0,
      contractAdam: '24SYMV000000002',
      status: KHMDHS_REVIEW_STATUS.MISSING,
      displayValue: '',
      label: 'Ποσό σύμβασης 2 (με ΦΠΑ)',
    };
    const form = {
      implementationForm: 'Πολλές Συμβάσεις',
      contractAmount: '',
      contracts: [
        { khmdhsAdam: '24SYMV000000001', amount: '', date: '' },
        { khmdhsAdam: '24SYMV000000002', amount: '', date: '' },
      ],
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    };
    const review = { items: [item], resolutions: {} };
    const { formData } = applyReviewResolution(form, review, item, {
      value: '15.000,00',
      source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
    });
    expect(formData.contractAmount || '').toBe('');
    expect(formData.contracts[0].amount).toBe('');
    expect(formData.contracts[1].amount).toBe('15.000,00');
    expect(formData.khmdhsUserEdits.fieldOverrides['contract:1:amount']?.value).toBe('15.000,00');
  });

  test('συμπληρωματική χωρίς γραμμή κρατά την ημερομηνία που έγραψε ο υπάλληλος', () => {
    const item = {
      fieldId: 'supplementaryDate',
      chainAdam: '25SYMV000000099',
      status: KHMDHS_REVIEW_STATUS.MISSING,
      displayValue: '',
      label: 'Ημερομηνία συμπληρωματικής',
    };
    const form = {
      supplementaryContracts: [],
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    };
    const { formData } = applyReviewResolution(form, { items: [item], resolutions: {} }, item, {
      value: '2025-04-01',
      source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
    });
    expect(formData.supplementaryContracts).toEqual([
      expect.objectContaining({
        khmdhsAdam: '25SYMV000000099',
        date: '2025-04-01',
      }),
    ]);
  });

  test('η ημερομηνία που γέμισε ο υπάλληλος μένει ορατή όταν ο έλεγχος δεν έχει γραμμή ημερομηνίας', () => {
    const project = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '24SYMV000000001', date: '2024-03-15', amount: '' },
      ],
      khmdhsDataQualityReview: {
        items: [{
          fieldId: 'contractAmount',
          contractIndex: 0,
          contractAdam: '24SYMV000000001',
          status: KHMDHS_REVIEW_STATUS.MISSING,
        }],
      },
    };
    expect(formKhmdhsHidesManualContractDate(project, 0)).toBe(false);
  });

  test('η ημερομηνία συμπληρωματικής μένει και όταν η αλυσίδα δεν την ξαναβγάζει', () => {
    const form = {
      implementationForm: 'Μια Σύμβαση',
      contractDate: '2024-01-01',
      khmdhsContractChainHistory: [
        { adam: '24SYMV000000001', isRoot: true, order: 0, contractDate: '2024-01-01' },
        { adam: '25SYMV000000099', isRoot: false, order: 1, kind: 'uncertain' },
      ],
      supplementaryContracts: [{
        date: '2025-04-01',
        amount: '',
        comments: '',
        khmdhsAdam: '25SYMV000000099',
        khmdhsDerived: true,
      }],
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: { items: [], resolutions: {} },
    };
    const next = applyChainCharacterizationToForm(form, form.khmdhsDataQualityReview);
    const row = (next.supplementaryContracts || []).find((c) => c.khmdhsAdam === '25SYMV000000099');
    expect(row?.date).toBe('2025-04-01');
  });

  test('άνοιγμα υποέργου κρατά την ημερομηνία συμπληρωματικής του ελέγχου', () => {
    const item = {
      fieldId: 'supplementaryDate',
      chainAdam: '25SYMV000000099',
      status: KHMDHS_REVIEW_STATUS.MISSING,
      displayValue: '',
      label: 'Ημερομηνία συμπληρωματικής',
    };
    const form = {
      implementationForm: 'Μια Σύμβαση',
      contractDate: '2024-01-01',
      khmdhsContractChainHistory: [
        { adam: '24SYMV000000001', isRoot: true, order: 0, contractDate: '2024-01-01' },
        { adam: '25SYMV000000099', isRoot: false, order: 1, kind: 'uncertain' },
      ],
      supplementaryContracts: [],
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    };
    const { formData, review } = applyReviewResolution(form, { items: [item], resolutions: {} }, item, {
      value: '2025-04-01',
      source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
    });
    const characterized = applyChainCharacterizationToForm(
      { ...formData, khmdhsDataQualityReview: review },
      review
    );
    const reopened = mergeKhmdhsSupplementaryIntoForm(characterized);
    const { form: loaded } = applyUserEditsAfterKhmdhsFetch(reopened, reopened);
    const row = (loaded.supplementaryContracts || []).find((c) => c.khmdhsAdam === '25SYMV000000099');
    expect(row?.date).toBe('2025-04-01');
  });

  test('νέα ανάκτηση δεν αντικαθιστά ημερομηνία και λήξη που έγραψε ο υπάλληλος', () => {
    const prev = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [{
        khmdhsAdam: '25SYMV000000001',
        date: '2024-03-15',
        amount: '10.000,00',
        contractEndDate: '2026-12-31',
        khmdhsContractSnapshot: { referenceNumber: '25SYMV000000001', anadoxosName: 'Α' },
      }],
      khmdhsUserEdits: {
        fieldOverrides: {
          'contract:0:date': { value: '2024-03-15', khmdhsValue: '', label: 'Ημερομηνία' },
          'contract:0:contractEndDate': { value: '2026-12-31', khmdhsValue: '', label: 'Λήξη' },
        },
        excludedChainAdams: [],
        journal: [],
      },
      khmdhsDataQualityReview: { items: [], resolutions: {} },
    };
    const chainRes = {
      success: true,
      contract: {
        adam: '25SYMV000000001',
        snapshot: {
          referenceNumber: '25SYMV000000001',
          anadoxosName: 'Α',
          contractSignedDate: '2020-01-01',
          endDate: '2020-06-01',
        },
        fetchedAt: '2026-07-01T00:00:00.000Z',
        formFields: {
          contractDate: '2020-01-01',
          contractEndDate: '2020-06-01',
          contractAmount: '99.000,00',
        },
      },
    };
    const { form } = applyAdamChainResult(prev, chainRes, {
      seedAdam: '25SYMV000000001',
      contractIndex: 0,
    });
    expect(form.contracts[0].khmdhsContractSnapshot.contractSignedDate).toBe('2020-01-01');
    expect(form.contracts[0].date).toBe('2024-03-15');
    expect(form.contracts[0].contractEndDate).toBe('2026-12-31');
  });
});

describe('παράλληλες συμβάσεις — δείκτης ποσού', () => {
  test('κάθε σύμβαση κρατά τον δικό της δείκτη και ΑΔΑΜ', () => {
    const report = buildKhmdhsDataQualityReport({
      primaryRecord: { referenceNumber: '24SYMV000000001', title: 'Α' },
      amountContext: { linkedContractCount: 2, parallelCase: true },
      chainMeta: {
        hasParallelContracts: true,
        parallelContracts: ['24SYMV000000001', '24SYMV000000002'],
        parallelContractAmountsByAdam: {},
        contractSnapshotsByAdam: {},
      },
      contract: { adam: '24SYMV000000001', primaryAdam: '24SYMV000000001' },
      contractIndex: null,
    });
    const amounts = report.items.filter((i) => i.fieldId === 'contractAmount');
    expect(amounts.map((i) => i.contractIndex)).toEqual([0, 1]);
    expect(amounts.map((i) => i.contractAdam)).toEqual(['24SYMV000000001', '24SYMV000000002']);
  });
});
