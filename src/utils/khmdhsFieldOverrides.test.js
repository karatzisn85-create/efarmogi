/**
 * @jest-environment node
 */
import {
  recordKhmdhsFieldOverride,
  updateKhmdhsFieldOverrideComment,
  applyUserEditsAfterKhmdhsFetch,
  formatKhmdhsOverrideDisplay,
  isPartialKhmdhsDateInput,
} from './khmdhsFieldOverrides';

describe('χειροκίνητες ημερομηνίες', () => {
  test('η πληκτρολόγηση του έτους δεν αφήνει πολλές γραμμές ιστορικού', () => {
    let form = { contractEndDate: '' };
    ['0002-02-10', '0020-02-10', '0202-02-10', '2027-02-10'].forEach((value) => {
      form = recordKhmdhsFieldOverride(form, {
        fieldKey: 'contractEndDate',
        label: 'Ημερομηνία λήξης σύμβασης',
        newValue: value,
        previousValue: form.contractEndDate,
        khmdhsBaseline: '',
      });
      form = { ...form, contractEndDate: value };
    });
    expect(form.khmdhsUserEdits.journal).toHaveLength(1);
    expect(form.khmdhsUserEdits.journal[0].from).toBe('');
    expect(form.khmdhsUserEdits.journal[0].to).toBe('2027-02-10');
    expect(form.khmdhsUserEdits.fieldOverrides.contractEndDate.value).toBe('2027-02-10');
    expect(form.khmdhsUserEdits.fieldOverrides.contractEndDate.khmdhsValue).toBe('');
  });

  test('δείχνει την ημερομηνία όπως τη γράφει ο υπάλληλος', () => {
    expect(isPartialKhmdhsDateInput('0202-02-10')).toBe(true);
    expect(isPartialKhmdhsDateInput('2027-02-10')).toBe(false);
    expect(formatKhmdhsOverrideDisplay('2027-02-10', 'contractEndDate')).toBe('10/02/2027');
    expect(formatKhmdhsOverrideDisplay('', 'contractEndDate')).toBe('—');
  });
});

describe('updateKhmdhsFieldOverrideComment', () => {
  const fieldKey = 'contractAmount';

  test('preserves spaces while typing comments', () => {
    let form = { contractAmount: '332.101,10' };
    form = recordKhmdhsFieldOverride(form, {
      fieldKey,
      newValue: '332.101,10',
      khmdhsBaseline: '267.823,47',
      label: 'Ποσό σύμβασης (με ΦΠΑ)',
    });

    form = updateKhmdhsFieldOverrideComment(form, fieldKey, 'τιμή ');
    expect(form.khmdhsUserEdits.fieldOverrides[fieldKey].comment).toBe('τιμή ');

    form = updateKhmdhsFieldOverrideComment(form, fieldKey, 'τιμή από PDF');
    expect(form.khmdhsUserEdits.fieldOverrides[fieldKey].comment).toBe('τιμή από PDF');
  });
});

describe('applyUserEditsAfterKhmdhsFetch — προστασία assignmentProcedure', () => {
  test('δεν επαναφέρει επ’ άπειρον κενή «προστατευμένη» τιμή όταν το ΚΗΜΔΗΣ βρίσκει πλέον διαδικασία', () => {
    // Ένα παλιό, ακούσια καταγεγραμμένο «κενό» override (π.χ. από ιστορικό bug φόρτωσης
    // φόρμας) δεν πρέπει να μπλοκάρει για πάντα τη σωστή τιμή που βρίσκει το ΚΗΜΔΗΣ.
    const prevForm = {
      assignmentProcedure: '',
      khmdhsUserEdits: {
        fieldOverrides: {
          assignmentProcedure: { value: '', khmdhsValue: 'ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ', label: 'Τρόπος ανάθεσης' },
        },
        excludedChainAdams: [],
        journal: [],
      },
    };
    const fetchedForm = { assignmentProcedure: 'ΑΝΤΑΓΩΝΙΣΤΙΚΗ ΔΙΑΔΙΚΑΣΙΑ ΜΕ ΔΙΑΠΡΑΓΜΑΤΕΥΣΗ' };
    const { form, protectedCount } = applyUserEditsAfterKhmdhsFetch(prevForm, fetchedForm);
    expect(form.assignmentProcedure).toBe('ΑΝΤΑΓΩΝΙΣΤΙΚΗ ΔΙΑΔΙΚΑΣΙΑ ΜΕ ΔΙΑΠΡΑΓΜΑΤΕΥΣΗ');
    expect(form.khmdhsUserEdits.fieldOverrides.assignmentProcedure).toBeUndefined();
    expect(protectedCount).toBe(0);
  });

  test('διατηρεί μια πραγματική (μη κενή) χειροκίνητη επιλογή assignmentProcedure', () => {
    const prevForm = {
      assignmentProcedure: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ',
      khmdhsUserEdits: {
        fieldOverrides: {
          assignmentProcedure: { value: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ', khmdhsValue: 'ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ', label: 'Τρόπος ανάθεσης' },
        },
        excludedChainAdams: [],
        journal: [],
      },
    };
    const fetchedForm = { assignmentProcedure: 'ΑΝΟΙΚΤΟΣ ΔΙΑΓΩΝΙΣΜΟΣ' };
    const { form } = applyUserEditsAfterKhmdhsFetch(prevForm, fetchedForm);
    expect(form.assignmentProcedure).toBe('ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ');
    expect(form.khmdhsUserEdits.fieldOverrides.assignmentProcedure).toBeTruthy();
  });
});

describe('applyUserEditsAfterKhmdhsFetch — σειρά συμβάσεων', () => {
  test('το χειροκίνητο ποσό μένει στη σύμβαση με τον ίδιο κωδικό όταν αλλάζει η σειρά', () => {
    const prevForm = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '24SYMV000000002', amount: '15.000,00', date: '2024-03-15' },
        { khmdhsAdam: '24SYMV000000001', amount: '', date: '' },
      ],
      khmdhsUserEdits: {
        fieldOverrides: {
          'contract:0:amount': {
            value: '15.000,00',
            khmdhsValue: '',
            label: 'Ποσό σύμβασης (Σύμβαση 1)',
          },
          'contract:0:date': {
            value: '2024-03-15',
            khmdhsValue: '',
            label: 'Ημερομηνία σύμβασης (Σύμβαση 1)',
          },
        },
        excludedChainAdams: [],
        journal: [],
      },
    };
    const fetchedForm = {
      implementationForm: 'Πολλές Συμβάσεις',
      contracts: [
        { khmdhsAdam: '24SYMV000000001', amount: '99.000,00', date: '2020-01-01' },
        { khmdhsAdam: '24SYMV000000002', amount: '99.000,00', date: '2020-01-01' },
      ],
      khmdhsUserEdits: { fieldOverrides: {}, excludedChainAdams: [], journal: [] },
    };
    const { form } = applyUserEditsAfterKhmdhsFetch(prevForm, fetchedForm);
    expect(form.contracts[0].amount).toBe('99.000,00');
    expect(form.contracts[0].date).toBe('2020-01-01');
    expect(form.contracts[1].amount).toBe('15.000,00');
    expect(form.contracts[1].date).toBe('2024-03-15');
    expect(form.khmdhsUserEdits.fieldOverrides['contract:1:amount']?.value).toBe('15.000,00');
    expect(form.khmdhsUserEdits.fieldOverrides['contract:0:amount']).toBeUndefined();
  });
});
