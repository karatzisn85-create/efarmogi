/**
 * @jest-environment node
 */
import {
  applyReviewResolution,
  getUnresolvedReviewItems,
  mergeDataQualityReviews,
  mergeKhmdhsReviewAfterFetch,
  revokeReviewResolution,
  isContractAmountUserProtected,
  KHMDHS_REVIEW_STATUS,
  KHMDHS_RESOLUTION_SOURCE,
  validateKhmdhsDataQualityReview,
  reconcileReviewState,
} from './khmdhsDataQualityReport';
import { applyAdamChainResult, applyChainCharacterizationToForm } from './khmdhsChainApply';
import { mergeSymvChainPlanIntoDataQualityReview } from './khmdhsSymvChainApply';
import { applyUserEditsAfterKhmdhsFetch } from './khmdhsFieldOverrides';
import { ensureParallelMultiContractFromChainMeta } from './khmdhsParallelContractApply';
import {
  buildKhmdhsContractCardSummary,
  buildKhmdhsContractDisplayGroups,
} from './khmdhsContractDisplayFields';
import {
  formKhmdhsHidesManualAssignmentProcedure,
  formKhmdhsHidesManualContractDate,
  formKhmdhsHidesManualContractAmount,
  formKhmdhsHidesManualContractEndDate,
  formKhmdhsHidesManualProcessStart,
  formKhmdhsHidesManualProjectBudget,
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

  test('ορθή επανάληψη ενημερώνει ποσό που είχε απλώς επιβεβαιωθεί, όχι ποσό που πληκτρολόγησε ο υπάλληλος', () => {
    const amountItem = {
      fieldId: 'contractAmount',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '10.000,00 €',
      contractIndex: null,
    };
    const history = [
      { adam: '22SYMV', isRoot: true, order: 0, contractAmount: '10.000,00', contractDate: '2024-01-01' },
      { adam: '24SYMV', isRoot: false, order: 1, contractAmount: '8.000,00', suggestedKind: 'republication' },
    ];
    const confirmed = {
      contractAmount: '10.000,00',
      khmdhsContractChainHistory: history,
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: {
        items: [amountItem],
        resolutions: {
          'contractAmount::shared': {
            value: '10.000,00',
            khmdhsSuggestedValue: '10.000,00',
            source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
          },
          'chainKindReview::24SYMV': {
            value: 'republication',
            meta: { correctsAdam: '22SYMV', correctsParts: ['amount'] },
          },
        },
      },
    };
    const corrected = applyChainCharacterizationToForm(confirmed, confirmed.khmdhsDataQualityReview);
    expect(corrected.contractAmount).toBe('8.000,00');
    expect(corrected.khmdhsDataQualityReview.resolutions['contractAmount::shared'].value).toBe('8.000,00');

    const undoneReview = revokeReviewResolution(corrected.khmdhsDataQualityReview, 'chainKindReview::24SYMV');
    const undone = applyChainCharacterizationToForm(
      { ...corrected, khmdhsDataQualityReview: undoneReview },
      undoneReview,
      { fullRecompute: true }
    );
    expect(undone.contractAmount).toBe('10.000,00');
    expect(undone.khmdhsDataQualityReview.resolutions['contractAmount::shared'].value).toBe('10.000,00');

    const typed = {
      ...confirmed,
      contractAmount: '7.000,00',
      khmdhsUserEdits: {
        fieldOverrides: {
          contractAmount: { value: '7.000,00', khmdhsValue: '10.000,00', label: 'Ποσό σύμβασης' },
        },
        excludedChainAdams: [],
        journal: [],
      },
      khmdhsDataQualityReview: {
        ...confirmed.khmdhsDataQualityReview,
        resolutions: {
          ...confirmed.khmdhsDataQualityReview.resolutions,
          'contractAmount::shared': {
            value: '7.000,00',
            khmdhsSuggestedValue: '10.000,00',
            source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
          },
        },
      },
    };
    const kept = applyChainCharacterizationToForm(typed, typed.khmdhsDataQualityReview);
    expect(kept.contractAmount).toBe('7.000,00');

    const titleOnlyTyped = {
      ...typed,
      khmdhsDataQualityReview: {
        ...typed.khmdhsDataQualityReview,
        resolutions: {
          ...typed.khmdhsDataQualityReview.resolutions,
          'chainKindReview::24SYMV': {
            value: 'republication',
            meta: { correctsAdam: '22SYMV', correctsParts: ['title'] },
          },
        },
      },
    };
    const stillTyped = applyChainCharacterizationToForm(
      titleOnlyTyped,
      titleOnlyTyped.khmdhsDataQualityReview
    );
    expect(stillTyped.contractAmount).toBe('7.000,00');
  });

  test('παράταση ενημερώνει λήξη που είχε απλώς επιβεβαιωθεί', () => {
    const endItem = {
      fieldId: 'contractEndDate',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '01/06/2025',
      contractIndex: null,
    };
    const form = {
      contractEndDate: '2025-06-01',
      khmdhsContractChainHistory: [
        { adam: '22SYMV', isRoot: true, order: 0, endDate: '2025-06-01', contractAmount: '10.000,00' },
        { adam: '24SYMV', isRoot: false, order: 1, endDate: '2027-01-01', suggestedKind: 'extension' },
      ],
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: {
        items: [endItem],
        resolutions: {
          'contractEndDate::shared': {
            value: '2025-06-01',
            khmdhsSuggestedValue: '2025-06-01',
            source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
          },
          'chainKindReview::24SYMV': {
            value: 'extension',
            meta: { endDate: '2027-01-01' },
          },
        },
      },
    };
    const next = applyChainCharacterizationToForm(form, form.khmdhsDataQualityReview);
    expect(next.contractEndDate).toBe('2027-01-01');
    expect(next.khmdhsDataQualityReview.resolutions['contractEndDate::shared'].value).toBe('2027-01-01');

    const review = revokeReviewResolution(next.khmdhsDataQualityReview, 'chainKindReview::24SYMV');
    const undone = applyChainCharacterizationToForm(
      { ...next, khmdhsDataQualityReview: review },
      review,
      { fullRecompute: true }
    );
    expect(undone.contractEndDate).toBe('2025-06-01');
    expect(undone.khmdhsDataQualityReview.resolutions['contractEndDate::shared'].value).toBe('2025-06-01');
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

  test('χωρίς σύμβαση στο ΚΗΜΔΗΣ η χειροκίνητη ημερομηνία μένει ορατή όσο πληκτρολογείται', () => {
    const form = {
      implementationForm: 'Μια Σύμβαση',
      contractDate: '0202-08-10',
      contractAmount: '36.828,00',
      khmdhsAdam: '',
      khmdhsContractSnapshot: null,
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: {
        items: [
          { fieldId: 'projectBudget', status: KHMDHS_REVIEW_STATUS.COMPLETE },
          { fieldId: 'assignmentProcedure', status: KHMDHS_REVIEW_STATUS.COMPLETE },
          { fieldId: 'contractProcessStartDate', status: KHMDHS_REVIEW_STATUS.COMPLETE },
          { fieldId: 'paymentsReconciliation', status: KHMDHS_REVIEW_STATUS.COMPLETE },
        ],
      },
    };
    expect(formKhmdhsHidesManualContractDate(form)).toBe(false);
    expect(formKhmdhsHidesManualContractAmount(form)).toBe(false);
  });

  test('ημερομηνία από ΚΗΜΔΗΣ χωρίς γραμμή ελέγχου κλείνει, η χειροκίνητη μένει ανοιχτή', () => {
    const review = {
      items: [{
        fieldId: 'contractAmount',
        contractIndex: 0,
        contractAdam: '24SYMV000000001',
        status: KHMDHS_REVIEW_STATUS.MISSING,
      }],
    };
    const fromKhmdhs = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '24SYMV000000001', date: '2020-01-01', amount: '' },
      ],
      khmdhsDataQualityReview: review,
    };
    expect(formKhmdhsHidesManualContractDate(fromKhmdhs, 0)).toBe(true);
    const typed = {
      ...fromKhmdhs,
      contracts: [
        { khmdhsAdam: '24SYMV000000001', date: '2024-03-15', amount: '' },
      ],
      khmdhsUserEdits: {
        fieldOverrides: {
          'contract:0:date': { value: '2024-03-15', khmdhsValue: '2020-01-01', label: 'Ημερομηνία' },
        },
      },
    };
    expect(formKhmdhsHidesManualContractDate(typed, 0)).toBe(false);
  });

  test('χωρίς γραμμή προϋπολογισμού το πεδίο δεν ανοίγει στην κανονική ανάκτηση', () => {
    const project = {
      projectBudget: '',
      khmdhsDataQualityReview: {
        items: [{
          fieldId: 'contractAmount',
          status: KHMDHS_REVIEW_STATUS.COMPLETE,
          displayValue: '10.000,00 €',
        }],
      },
    };
    expect(formKhmdhsHidesManualProjectBudget(project)).toBe(true);
  });

  test('με μόνο πρωτογενές δεν ζητιέται διαδικασία ανάθεσης ούτε έναρξη διαδικασίας', () => {
    const project = {
      projectStatus: 'ΣΕ ΔΙΑΔΙΚΑΣΙΑ ΣΥΝΑΨΗΣ ΣΥΜΒΑΣΗΣ',
      assignmentProcedure: '',
      contractProcessStartDate: '',
      khmdhsNoticeAdam: '',
      khmdhsNoticeSnapshot: null,
      khmdhsRequestAdam: '24REQ000000001',
      khmdhsDataQualityReview: {
        items: [{
          fieldId: 'projectBudget',
          status: KHMDHS_REVIEW_STATUS.COMPLETE,
          displayValue: '10.000,00 €',
        }],
      },
    };
    expect(formKhmdhsHidesManualAssignmentProcedure(project)).toBe(true);
    expect(formKhmdhsHidesManualProcessStart(project)).toBe(true);
  });

  test('όταν η δημοσίευση δεν αντιστοιχίζεται, η διαδικασία ανάθεσης μένει να συμπληρωθεί', () => {
    const project = {
      khmdhsNoticeAdam: '24PROC000000001',
      khmdhsNoticeSnapshot: { title: 'Προκήρυξη', referenceNumber: '24PROC000000001' },
      assignmentProcedure: '',
      khmdhsDataQualityReview: {
        items: [{
          fieldId: 'assignmentProcedure',
          status: KHMDHS_REVIEW_STATUS.MISSING,
          displayValue: '',
        }],
      },
    };
    expect(formKhmdhsHidesManualAssignmentProcedure(project)).toBe(false);
  });

  test('ανάκτηση μόνο πρωτογενούς δεν ζητά διαδικασία, και η προκήρυξη τη συμπληρώνει μετά', () => {
    const requestOnlyReport = buildKhmdhsDataQualityReport({
      request: {
        adam: '24REQ000000001',
        snapshot: {
          title: 'Πρωτογενές',
          referenceNumber: '24REQ000000001',
          totalCostWithVAT: 10000,
        },
      },
      notice: null,
      contract: null,
      primaryRecord: null,
      payments: [],
      contractChainHistory: [],
    });
    expect(requestOnlyReport.items.map((item) => item.fieldId)).not.toContain('assignmentProcedure');
    expect(requestOnlyReport.items.map((item) => item.fieldId)).not.toContain('contractProcessStartDate');

    const prev = {
      projectStatus: 'ΣΕ ΔΙΑΔΙΚΑΣΙΑ ΣΥΝΑΨΗΣ ΣΥΜΒΑΣΗΣ',
      implementationForm: 'Μια Σύμβαση',
      assignmentProcedure: '',
      contractProcessStartDate: '',
      khmdhsNoticeAdam: '',
      khmdhsNoticeSnapshot: null,
    };
    const { form } = applyAdamChainResult(prev, {
      success: true,
      request: {
        adam: '24REQ000000001',
        snapshot: {
          title: 'Πρωτογενές',
          referenceNumber: '24REQ000000001',
          totalCostWithVAT: 10000,
        },
        fetchedAt: '2026-12-16T00:00:00.000Z',
      },
      notice: null,
      contract: null,
      dataQualityReport: requestOnlyReport,
      contractChainHistory: [],
    }, { seedAdam: '24REQ000000001' });

    expect(form.projectStatus).toBe('ΣΕ ΔΙΑΔΙΚΑΣΙΑ ΣΥΝΑΨΗΣ ΣΥΜΒΑΣΗΣ');
    expect(form.assignmentProcedure).toBe('');
    expect(form.contractProcessStartDate).toBe('');
    expect(formKhmdhsHidesManualAssignmentProcedure(form)).toBe(true);
    expect(formKhmdhsHidesManualProcessStart(form)).toBe(true);
    const reviewErrors = validateKhmdhsDataQualityReview(form);
    expect(reviewErrors.assignmentProcedure).toBeUndefined();
    expect(reviewErrors.contractProcessStartDate).toBeUndefined();

    const noticeReport = buildKhmdhsDataQualityReport({
      request: {
        adam: '24REQ000000001',
        snapshot: {
          title: 'Πρωτογενές',
          referenceNumber: '24REQ000000001',
          totalCostWithVAT: 10000,
        },
      },
      notice: {
        adam: '24PROC000000001',
        snapshot: {
          title: 'Προκήρυξη',
          referenceNumber: '24PROC000000001',
          noticeType: 'Προκήρυξη',
        },
      },
      mappedProcedure: 'ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ',
      noticeProcessStart: '2024-05-01',
      payments: [],
      contractChainHistory: [],
    });
    const { form: withNotice } = applyAdamChainResult(form, {
      success: true,
      request: {
        adam: '24REQ000000001',
        snapshot: {
          title: 'Πρωτογενές',
          referenceNumber: '24REQ000000001',
          totalCostWithVAT: 10000,
        },
        fetchedAt: '2026-12-16T00:00:00.000Z',
      },
      notice: {
        adam: '24PROC000000001',
        snapshot: {
          title: 'Προκήρυξη',
          referenceNumber: '24PROC000000001',
          noticeType: 'Προκήρυξη',
        },
        mappedAssignmentProcedure: 'ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ',
        contractProcessStartDate: '2024-05-01',
        fetchedAt: '2026-12-16T00:00:00.000Z',
      },
      dataQualityReport: noticeReport,
      contractChainHistory: [],
    }, { seedAdam: '24PROC000000001' });
    expect(withNotice.assignmentProcedure).toBe('ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ');
    expect(withNotice.contractProcessStartDate).toBe('2024-05-01');
    expect(formKhmdhsHidesManualAssignmentProcedure(withNotice)).toBe(true);
    expect(formKhmdhsHidesManualProcessStart(withNotice)).toBe(true);
  });

  test('συμπληρωματική που δεν ξαναβγάζει η αλυσίδα φεύγει, εκτός αν την έγραψε ο υπάλληλος', () => {
    const base = {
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
      khmdhsDataQualityReview: { items: [], resolutions: {} },
    };
    const automatic = applyChainCharacterizationToForm({
      ...base,
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    }, base.khmdhsDataQualityReview);
    expect((automatic.supplementaryContracts || []).find((c) => c.khmdhsAdam === '25SYMV000000099')).toBeUndefined();

    const typed = applyChainCharacterizationToForm({
      ...base,
      khmdhsUserEdits: {
        fieldOverrides: {
          'supplementary:date::25SYMV000000099': {
            value: '2025-04-01',
            khmdhsValue: '',
            label: 'Ημερομηνία συμπληρωματικής',
          },
        },
        excludedChainAdams: [],
        journal: [],
      },
    }, base.khmdhsDataQualityReview);
    expect((typed.supplementaryContracts || []).find((c) => c.khmdhsAdam === '25SYMV000000099')?.date).toBe('2025-04-01');
  });

  test('μαζική ανανέωση παίρνει τα στοιχεία του ΚΗΜΔΗΣ όταν δεν είναι χειροκίνητα', () => {
    const prev = {
      projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: '24SYMV000000001',
      contractDate: '2020-01-01',
      contractAmount: '10.000,00',
      contractEndDate: '2020-06-01',
      assignmentProcedure: 'ΠΑΛΙΑ',
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    };
    const { form } = applyAdamChainResult(prev, {
      success: true,
      contract: {
        adam: '24SYMV000000001',
        snapshot: {
          referenceNumber: '24SYMV000000001',
          title: 'Σύμβαση',
          anadoxosName: 'Α',
          endDate: '2026-12-31',
        },
        fetchedAt: '2026-12-16T00:00:00.000Z',
        formFields: {
          contractDate: '2024-05-01',
          contractAmount: '20.000,00',
          contractEndDate: '2026-12-31',
        },
      },
      notice: {
        adam: '24PROC000000001',
        snapshot: { title: 'Προκήρυξη', referenceNumber: '24PROC000000001' },
        mappedAssignmentProcedure: 'ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ',
        contractProcessStartDate: '2024-02-01',
        fetchedAt: '2026-12-16T00:00:00.000Z',
      },
    }, { seedAdam: '24SYMV000000001', applyMode: 'stitch' });
    expect(form.contractDate).toBe('2024-05-01');
    expect(form.contractAmount).toBe('20.000,00');
    expect(form.contractEndDate).toBe('2026-12-31');
    expect(form.assignmentProcedure).toBe('ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ');
    expect(form.contractProcessStartDate).toBe('2024-02-01');
  });

  test('η πρόταση ποσού δεν κολλάει στη θέση της χειροκίνητης τιμής όταν αλλάζει η σειρά', () => {
    const form = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '24SYMV000000002', amount: '15.000,00', date: '' },
        { khmdhsAdam: '24SYMV000000001', amount: '', date: '' },
      ],
      khmdhsUserEdits: {
        fieldOverrides: {
          'contract:0:amount': { value: '15.000,00', khmdhsValue: '', label: 'Ποσό' },
        },
        excludedChainAdams: [],
        journal: [],
      },
    };
    const chainRes = {
      success: true,
      chainMeta: {
        parallelContracts: ['24SYMV000000001', '24SYMV000000002'],
        parallelContractAmountsByAdam: {
          '24SYMV000000001': { gross: 99000, sourceLabel: 'εντάλματα' },
          '24SYMV000000002': { gross: 15000, sourceLabel: 'εντάλματα' },
        },
        contractSnapshotsByAdam: {
          '24SYMV000000001': { referenceNumber: '24SYMV000000001', title: 'Α', anadoxosName: 'Α' },
          '24SYMV000000002': { referenceNumber: '24SYMV000000002', title: 'Β', anadoxosName: 'Β' },
        },
      },
    };
    const { form: next } = ensureParallelMultiContractFromChainMeta(form, chainRes);
    const byAdam = Object.fromEntries((next.contracts || []).map((row) => [row.khmdhsAdam, row.amount]));
    expect(byAdam['24SYMV000000002']).toBe('15.000,00');
    expect(byAdam['24SYMV000000001']).toBe('99.000,00');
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

  test('επιβεβαίωση του προτεινόμενου ποσού δεν ξαναζητιέται στην επόμενη μαζική ανάκτηση', () => {
    const item = {
      fieldId: 'contractAmount',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '20.000,00 €',
      label: 'Ποσό σύμβασης (με ΦΠΑ)',
      contractIndex: null,
    };
    const base = {
      projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: '24SYMV000000001',
      contractAmount: '',
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: { items: [item], resolutions: {} },
    };
    const confirmed = applyReviewResolution(base, base.khmdhsDataQualityReview, item, {
      value: '20.000,00',
      source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
    });
    const saved = { ...confirmed.formData, khmdhsDataQualityReview: confirmed.review };
    expect(getUnresolvedReviewItems(saved.khmdhsDataQualityReview, saved)
      .filter((i) => i.fieldId === 'contractAmount')).toHaveLength(0);

    const chainRes = {
      success: true,
      contract: {
        adam: '24SYMV000000001',
        snapshot: {
          referenceNumber: '24SYMV000000001',
          title: 'Σύμβαση',
          anadoxosName: 'Α',
        },
        fetchedAt: '2026-12-18T00:00:00.000Z',
        formFields: {
          contractDate: '2024-05-01',
          contractAmount: '',
          contractAmountSuppressed: true,
        },
      },
      dataQualityReport: {
        items: [item],
        generatedAt: '2026-12-18T00:00:00.000Z',
      },
    };
    const { form } = applyAdamChainResult(saved, chainRes, {
      seedAdam: '24SYMV000000001',
      applyMode: 'stitch',
    });
    expect(form.contractAmount).toBe('20.000,00');
    expect(getUnresolvedReviewItems(form.khmdhsDataQualityReview, form)
      .filter((i) => i.fieldId === 'contractAmount')).toHaveLength(0);
  });

  test('ανανέωση κάρτας κρατά επιβεβαίωση όταν η νέα αναφορά δεν γράφει τον κωδικό στο πεδίο', () => {
    const adam = '24SYMV000000077';
    const savedItem = {
      fieldId: 'contractAmount',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '12.400,00 €',
      label: 'Ποσό σύμβασης (με ΦΠΑ)',
      contractIndex: null,
      contractAdam: adam,
      references: [{ label: 'Κωδικός σύμβασης (ΚΗΜΔΗΣ)', value: adam }],
    };
    const saved = {
      projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: adam,
      contractAmount: '12.400,00',
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: {
        items: [savedItem],
        resolutions: {
          [`contractAmount::${adam}`]: {
            value: '12.400,00',
            source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
            khmdhsSuggestedValue: '12.400,00',
          },
        },
      },
    };
    const { form } = applyAdamChainResult(saved, {
      success: true,
      contract: {
        adam,
        snapshot: { referenceNumber: adam, title: 'Σύμβαση', anadoxosName: 'Α' },
        fetchedAt: '2026-12-18T00:00:00.000Z',
        formFields: { contractAmount: '', contractAmountSuppressed: true },
      },
      dataQualityReport: {
        items: [{
          fieldId: 'contractAmount',
          status: KHMDHS_REVIEW_STATUS.MISSING,
          displayValue: '',
          label: 'Ποσό σύμβασης',
          contractIndex: null,
          references: [{ label: 'Κωδικός σύμβασης (ΚΗΜΔΗΣ)', value: adam }],
        }],
        generatedAt: '2026-12-18T00:00:00.000Z',
      },
    }, { seedAdam: adam, applyMode: 'stitch' });
    expect(form.contractAmount).toBe('12.400,00');
    expect(form.khmdhsDataQualityReview?.resolutions?.[`contractAmount::${adam}`]?.value).toBe('12.400,00');
    expect(getUnresolvedReviewItems(form.khmdhsDataQualityReview, form)
      .filter((i) => i.fieldId === 'contractAmount')).toHaveLength(0);
  });

  test('αν η προηγούμενη ανάκτηση άδειασε το επιβεβαιωμένο ποσό, η επόμενη το επαναφέρει', () => {
    const item = {
      fieldId: 'contractAmount',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '20.000,00 €',
      label: 'Ποσό σύμβασης (με ΦΠΑ)',
      contractIndex: null,
    };
    const saved = {
      projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: '24SYMV000000001',
      contractAmount: '',
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: {
        items: [item],
        resolutions: {
          'contractAmount::shared': {
            value: '20.000,00',
            khmdhsSuggestedValue: '20.000,00',
            source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
          },
        },
      },
    };
    const { form } = applyAdamChainResult(saved, {
      success: true,
      contract: {
        adam: '24SYMV000000001',
        snapshot: { referenceNumber: '24SYMV000000001', title: 'Σύμβαση', anadoxosName: 'Α' },
        fetchedAt: '2026-12-18T00:00:00.000Z',
        formFields: { contractAmount: '', contractAmountSuppressed: true },
      },
      dataQualityReport: { items: [item], generatedAt: '2026-12-18T00:00:00.000Z' },
    }, { seedAdam: '24SYMV000000001', applyMode: 'stitch' });
    expect(form.contractAmount).toBe('20.000,00');
    expect(getUnresolvedReviewItems(form.khmdhsDataQualityReview, form)
      .filter((i) => i.fieldId === 'contractAmount')).toHaveLength(0);
  });

  test('αν αλλάξει η πρόταση του ΚΗΜΔΗΣ, το ποσό που επιβεβαιώθηκε μένει και ζητιέται ξανά μία φορά', () => {
    const item = {
      fieldId: 'contractAmount',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '20.000,00 €',
      label: 'Ποσό σύμβασης (με ΦΠΑ)',
      contractIndex: null,
    };
    const base = {
      projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: '24SYMV000000001',
      contractAmount: '20.000,00',
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
      khmdhsDataQualityReview: { items: [item], resolutions: {} },
    };
    const confirmed = applyReviewResolution(base, base.khmdhsDataQualityReview, item, {
      value: '20.000,00',
      source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
    });
    const saved = { ...confirmed.formData, khmdhsDataQualityReview: confirmed.review };
    const changed = {
      ...item,
      displayValue: '30.000,00 €',
    };
    const { form } = applyAdamChainResult(saved, {
      success: true,
      contract: {
        adam: '24SYMV000000001',
        snapshot: { referenceNumber: '24SYMV000000001', title: 'Σύμβαση', anadoxosName: 'Α' },
        fetchedAt: '2026-12-18T00:00:00.000Z',
        formFields: {
          contractAmount: '30.000,00',
          contractAmountSuppressed: false,
        },
      },
      dataQualityReport: { items: [changed], generatedAt: '2026-12-18T00:00:00.000Z' },
    }, { seedAdam: '24SYMV000000001', applyMode: 'stitch' });
    expect(form.contractAmount).toBe('20.000,00');
    expect(getUnresolvedReviewItems(form.khmdhsDataQualityReview, form)
      .some((i) => i.fieldId === 'contractAmount')).toBe(true);
  });

  test('παλιά αναφορά χωρίς κωδικό στη γραμμή δεν ξαναζητά ποσά συμβάσεων που έμειναν εκτός', () => {
    const form = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '25SYMV016436492', amount: '18.600,00' },
        { khmdhsAdam: '24SYMV015885054', amount: '31.000,00' },
      ],
      khmdhsSymvPlanAppliedAt: '2026-08-27T09:55:33.995Z',
      khmdhsSymvChainPlan: {
        items: [
          { adam: '25SYMV016436492', role: 'parallel', amount: '18.600,00' },
          { adam: '24SYMV015885054', role: 'parallel', amount: '31.000,00' },
          { adam: '24SYMV015884221', role: 'skip', amount: '18.600,00' },
        ],
      },
    };
    const review = {
      items: [
        {
          fieldId: 'contractAmount',
          contractIndex: 0,
          status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
          displayValue: '18.600,00 €',
          label: 'Ποσό σύμβασης 1 (με ΦΠΑ)',
          references: [{ label: 'Κωδικός σύμβασης (ΚΗΜΔΗΣ)', value: '25SYMV016436492' }],
        },
        {
          fieldId: 'contractAmount',
          contractIndex: 0,
          status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
          displayValue: '31.000,00 €',
          label: 'Ποσό σύμβασης 2 (με ΦΠΑ)',
          references: [{ label: 'Κωδικός σύμβασης (ΚΗΜΔΗΣ)', value: '24SYMV015885054' }],
        },
        {
          fieldId: 'contractAmount',
          contractIndex: 0,
          status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
          displayValue: '18.600,00 €',
          label: 'Ποσό σύμβασης 3 (με ΦΠΑ)',
          references: [{ label: 'Κωδικός σύμβασης (ΚΗΜΔΗΣ)', value: '24SYMV015884221' }],
        },
      ],
      resolutions: {
        'contractAmount::0': {
          value: '18.600,00',
          source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
          khmdhsSuggestedValue: '18.600,00',
          note: 'Ορίστηκε στη κατανομή SYMV',
        },
        'chainKindReview::24SYMV015884221': { value: 'other', note: 'Αποκλείστηκε στη κατανομή SYMV' },
      },
      acknowledgedFieldIds: ['contractAmount::0'],
    };
    const open = getUnresolvedReviewItems(review, form).filter((item) => item.fieldId === 'contractAmount');
    expect(open).toHaveLength(0);
  });

  test('μετά από ανανέωση που έγραψε ποσά με λάθος σειρά, η κάρτα δεν ξαναζητά επιβεβαίωση', () => {
    const form = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '26SYMV019815792', amount: '4.331,32', date: '2026-09-18' },
        { khmdhsAdam: '26SYMV019826529', amount: '15.413,70', date: '2026-09-21' },
        { khmdhsAdam: '26SYMV019826386', amount: '10.335,40', date: '2026-09-21' },
        { khmdhsAdam: '26SYMV019998250', amount: '1.116,00', date: '2026-10-15' },
      ],
    };
    const review = {
      items: [
        { fieldId: 'contractAmount', contractIndex: 0, contractAdam: '26SYMV019998250', status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW, displayValue: '2.232,00 €', label: 'Ποσό σύμβασης 1 (με ΦΠΑ)' },
        { fieldId: 'contractAmount', contractIndex: 1, contractAdam: '26SYMV019826529', status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW, displayValue: '', label: 'Ποσό σύμβασης 2 (με ΦΠΑ)' },
        { fieldId: 'contractAmount', contractIndex: 2, contractAdam: '26SYMV019815792', status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW, displayValue: '', label: 'Ποσό σύμβασης 3 (με ΦΠΑ)' },
        { fieldId: 'contractAmount', contractIndex: 3, contractAdam: '26SYMV019826386', status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW, displayValue: '', label: 'Ποσό σύμβασης 4 (με ΦΠΑ)' },
      ],
      resolutions: {
        'contractAmount::0': { value: '4.331,32', source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED, note: 'Ορίστηκε στη κατανομή SYMV' },
        'contractAmount::1': { value: '15.413,70', source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED, note: 'Ορίστηκε στη κατανομή SYMV' },
        'contractAmount::2': { value: '10.335,40', source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED, note: 'Ορίστηκε στη κατανομή SYMV' },
        'contractAmount::3': { value: '1.116,00', source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED, note: 'Ορίστηκε στη κατανομή SYMV' },
      },
      acknowledgedFieldIds: ['contractAmount::0', 'contractAmount::1', 'contractAmount::2', 'contractAmount::3'],
    };
    expect(getUnresolvedReviewItems(review, form).filter((item) => item.fieldId === 'contractAmount')).toHaveLength(0);
    const healed = reconcileReviewState(review, form);
    expect(healed.resolutions['contractAmount::26SYMV019998250']?.value).toBe('1.116,00');
    expect(healed.resolutions['contractAmount::26SYMV019815792']?.value).toBe('4.331,32');
    expect(healed.resolutions['contractAmount::26SYMV019826386']?.value).toBe('10.335,40');
    expect(healed.resolutions['contractAmount::26SYMV019826529']?.value).toBe('15.413,70');
  });

  test('κάρτα με δύο συμβάσεις σε αντίστροφη σειρά δεν ξαναζητά τα επιβεβαιωμένα ποσά', () => {
    const form = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '26SYMV019081537', amount: '70.536,66' },
        { khmdhsAdam: '26SYMV019123856', amount: '34.100,00' },
      ],
    };
    const review = {
      items: [
        { fieldId: 'contractAmount', contractIndex: 0, contractAdam: '26SYMV019123856', status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW, displayValue: '', label: 'Ποσό σύμβασης 1 (με ΦΠΑ)' },
        { fieldId: 'contractAmount', contractIndex: 1, contractAdam: '26SYMV019081537', status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW, displayValue: '', label: 'Ποσό σύμβασης 2 (με ΦΠΑ)' },
      ],
      resolutions: {
        'contractAmount::0': { value: '20.289,38', source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED, note: 'Ορίστηκε στη κατανομή SYMV' },
        'contractAmount::1': { value: '34.100,00', source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED, note: 'Ορίστηκε στη κατανομή SYMV' },
      },
      acknowledgedFieldIds: ['contractAmount::0', 'contractAmount::1'],
    };
    expect(getUnresolvedReviewItems(review, form).filter((item) => item.fieldId === 'contractAmount')).toHaveLength(0);
    const healed = reconcileReviewState(review, form);
    expect(healed.resolutions['contractAmount::26SYMV019123856']?.value).toBe('34.100,00');
    expect(healed.resolutions['contractAmount::26SYMV019081537']?.value).toBe('70.536,66');
  });

  test('ανανέωση με άλλη σειρά γραμμών δεν ξαναζητά ποσό που ήδη επιβεβαιώθηκε', () => {
    const form = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '26SYMV019815792', amount: '4.331,32', date: '2026-09-18' },
        { khmdhsAdam: '26SYMV019826529', amount: '15.413,70', date: '2026-09-21' },
        { khmdhsAdam: '26SYMV019826386', amount: '10.335,40', date: '2026-09-21' },
        { khmdhsAdam: '26SYMV019998250', amount: '1.116,00', date: '2026-10-15' },
      ],
      khmdhsSymvChainPlan: {
        items: [
          { adam: '26SYMV019815792', role: 'parallel', amount: '4.331,32', date: '2026-09-18' },
          { adam: '26SYMV019826529', role: 'parallel', amount: '15.413,70', date: '2026-09-21' },
          { adam: '26SYMV019826386', role: 'parallel', amount: '10.335,40', date: '2026-09-21' },
          { adam: '26SYMV019998250', role: 'parallel', amount: '1.116,00', date: '2026-10-15' },
        ],
      },
    };
    const review = {
      items: [
        { fieldId: 'contractAmount', contractIndex: 0, contractAdam: '26SYMV019998250', status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW, displayValue: '2.232,00 €', label: 'Ποσό σύμβασης 1 (με ΦΠΑ)' },
        { fieldId: 'contractAmount', contractIndex: 1, contractAdam: '26SYMV019826529', status: KHMDHS_REVIEW_STATUS.MISSING, displayValue: '', label: 'Ποσό σύμβασης 2 (με ΦΠΑ)' },
        { fieldId: 'contractAmount', contractIndex: 2, contractAdam: '26SYMV019815792', status: KHMDHS_REVIEW_STATUS.MISSING, displayValue: '', label: 'Ποσό σύμβασης 3 (με ΦΠΑ)' },
        { fieldId: 'contractAmount', contractIndex: 3, contractAdam: '26SYMV019826386', status: KHMDHS_REVIEW_STATUS.MISSING, displayValue: '', label: 'Ποσό σύμβασης 4 (με ΦΠΑ)' },
      ],
      resolutions: {
        'contractAmount::0': { value: '1.116,00', source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL, khmdhsSuggestedValue: '2.232,00', note: '' },
        'contractAmount::1': { value: '15.413,70', source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED, note: 'Ορίστηκε στη κατανομή SYMV' },
        'contractAmount::2': { value: '4.331,32', source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL, note: '' },
        'contractAmount::3': { value: '10.335,40', source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL, note: '' },
      },
      acknowledgedFieldIds: ['contractAmount::0', 'contractAmount::1', 'contractAmount::2', 'contractAmount::3'],
    };
    const merged = mergeSymvChainPlanIntoDataQualityReview(review, form.khmdhsSymvChainPlan, form);
    expect(getUnresolvedReviewItems(merged, form).filter((item) => item.fieldId === 'contractAmount')).toHaveLength(0);
    expect(merged.resolutions['contractAmount::26SYMV019998250']?.value).toBe('1.116,00');
    expect(merged.resolutions['contractAmount::26SYMV019815792']?.value).toBe('4.331,32');
    expect(merged.resolutions['contractAmount::26SYMV019826386']?.value).toBe('10.335,40');
  });

  test('η επιβεβαίωση ποσού ακολουθεί τη σύμβαση όταν αλλάζει η σειρά', () => {
    const existing = {
      items: [
        {
          fieldId: 'contractAmount',
          contractIndex: 0,
          contractAdam: '24SYMV000000001',
          status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
          displayValue: '10.000,00 €',
        },
        {
          fieldId: 'contractAmount',
          contractIndex: 1,
          contractAdam: '24SYMV000000002',
          status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
          displayValue: '20.000,00 €',
        },
      ],
      resolutions: {
        'contractAmount::0': {
          value: '10.000,00',
          khmdhsSuggestedValue: '10.000,00',
          source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
        },
      },
    };
    const incoming = {
      items: [
        {
          fieldId: 'contractAmount',
          contractIndex: 0,
          contractAdam: '24SYMV000000002',
          status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
          displayValue: '20.000,00 €',
        },
        {
          fieldId: 'contractAmount',
          contractIndex: 1,
          contractAdam: '24SYMV000000001',
          status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
          displayValue: '10.000,00 €',
        },
      ],
    };
    const merged = mergeDataQualityReviews(existing, incoming);
    const form = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '24SYMV000000002', amount: '20.000,00' },
        { khmdhsAdam: '24SYMV000000001', amount: '10.000,00' },
      ],
    };
    const stillOpen = getUnresolvedReviewItems(merged, form)
      .filter((i) => i.fieldId === 'contractAmount');
    expect(stillOpen.map((i) => i.contractAdam)).toEqual(['24SYMV000000002']);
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

  test('ενδιάμεσος κρίκος δεν ζητά δεύτερο ποσό και δεν σβήνει το ποσό της κύριας σύμβασης', () => {
    const item1 = {
      fieldId: 'contractAmount',
      contractIndex: 0,
      contractAdam: '25SYMV016451552',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '4.196.637,45 €',
      label: 'Ποσό σύμβασης 1 (με ΦΠΑ)',
    };
    const item2 = {
      fieldId: 'contractAmount',
      contractIndex: 1,
      contractAdam: '24SYMV014243127',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '169.275,65 €',
      label: 'Ποσό σύμβασης 2 (με ΦΠΑ)',
    };
    const form = {
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: '25SYMV016451552',
      contractAmount: '3.676.368,60',
      contracts: [],
      khmdhsSymvChainPlan: {
        items: [
          { adam: '24SYMV014243127', role: 'intermediate', label: 'ΠΡΟΓΡΑΜΜΑΤΙΚΗ ΣΥΜΒΑΣΗ' },
          { adam: '25SYMV016451552', role: 'parallel', amount: '3.676.368,60' },
        ],
      },
      khmdhsDataQualityReview: {
        items: [item1, item2],
        resolutions: {
          'contractAmount::0': {
            value: '3.676.368,60',
            khmdhsSuggestedValue: '4.196.637,45',
            source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
          },
          'chainKindReview::24SYMV014243127': {
            value: 'other',
            note: 'Ενδιάμεσος κρίκος: ΠΡΟΓΡΑΜΜΑΤΙΚΗ ΣΥΜΒΑΣΗ',
          },
        },
      },
    };

    expect(getUnresolvedReviewItems(form.khmdhsDataQualityReview, form)).toHaveLength(0);

    const afterSecond = applyReviewResolution(form, form.khmdhsDataQualityReview, item2, {
      value: '5.500.000,00',
      source: KHMDHS_RESOLUTION_SOURCE.USER_MANUAL,
    });
    expect(afterSecond.formData.contractAmount).toBe('3.676.368,60');
    expect(getUnresolvedReviewItems(afterSecond.review, {
      ...afterSecond.formData,
      khmdhsDataQualityReview: afterSecond.review,
    })).toHaveLength(0);
  });

  test('τίτλος προγραμματικής δεν ζητά δεύτερο ποσό ακόμη χωρίς κατανομή', () => {
    const item1 = {
      fieldId: 'contractAmount',
      contractIndex: 0,
      contractAdam: '25SYMV016451552',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '3.676.368,60 €',
      label: 'Ποσό σύμβασης 1 (με ΦΠΑ)',
    };
    const item2 = {
      fieldId: 'contractAmount',
      contractIndex: 1,
      contractAdam: '24SYMV014243127',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '169.275,65 €',
      label: 'Ποσό σύμβασης 2 (με ΦΠΑ)',
    };
    const form = {
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: '25SYMV016451552',
      contractAmount: '3.676.368,60',
      contracts: [],
      khmdhsAdamChainMeta: {
        contractSnapshotsByAdam: {
          '25SYMV016451552': { title: 'Κατασκευή βιοκλιματικού έργου' },
          '24SYMV014243127': { title: 'ΠΡΟΓΡΑΜΜΑΤΙΚΗ ΣΥΜΒΑΣΗ' },
        },
      },
      khmdhsDataQualityReview: {
        items: [item1, item2],
        resolutions: {
          'contractAmount::0': {
            value: '3.676.368,60',
            source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
          },
        },
      },
    };
    expect(getUnresolvedReviewItems(form.khmdhsDataQualityReview, form)
      .filter((item) => item.contractAdam === '24SYMV014243127')).toHaveLength(0);
  });

  test('ανανέωση κρατά την επιβεβαίωση ποσού όταν η νέα αναφορά έχει τον κωδικό μόνο στις αναφορές', () => {
    const adam = '24SYMV000000077';
    const existingItem = {
      fieldId: 'contractAmount',
      status: KHMDHS_REVIEW_STATUS.NEEDS_REVIEW,
      displayValue: '12.400,00 €',
      contractIndex: null,
      contractAdam: adam,
      references: [{ label: 'Κωδικός σύμβασης (ΚΗΜΔΗΣ)', value: adam }],
    };
    const incomingItem = {
      fieldId: 'contractAmount',
      status: KHMDHS_REVIEW_STATUS.MISSING,
      displayValue: '',
      contractIndex: null,
      references: [{ label: 'Κωδικός σύμβασης (ΚΗΜΔΗΣ)', value: adam }],
    };
    const form = {
      implementationForm: 'Μια Σύμβαση',
      khmdhsAdam: adam,
      contractAmount: '12.400,00',
      contracts: [],
    };
    const merged = mergeKhmdhsReviewAfterFetch(
      {
        items: [existingItem],
        resolutions: {
          [`contractAmount::${adam}`]: {
            value: '12.400,00',
            source: KHMDHS_RESOLUTION_SOURCE.USER_CONFIRMED,
            khmdhsSuggestedValue: '12.400,00',
          },
        },
        acknowledgedFieldIds: [`contractAmount::${adam}`],
        resolutionHistory: [{ key: `contractAmount::${adam}`, action: 'created' }],
      },
      { items: [incomingItem] },
      form,
      { singleContractRefresh: true }
    );
    const reconciled = reconcileReviewState(merged, form);
    expect(reconciled.resolutions[`contractAmount::${adam}`]?.value).toBe('12.400,00');
    expect(getUnresolvedReviewItems(reconciled, form)
      .filter((item) => item.fieldId === 'contractAmount')).toHaveLength(0);
  });
});
