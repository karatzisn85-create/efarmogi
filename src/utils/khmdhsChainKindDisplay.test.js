/**
 * @jest-environment node
 */
import {
  enrichChainHistoryWithReview,
  computeChainCharacterizationEffects,
  describeChainKindAction,
  CHAIN_KIND,
} from './khmdhsChainActions';
import { enrichChainKindReviewItem, buildChainKindSelectOptions } from './khmdhsChainKindOptions';

describe('enrichChainHistoryWithReview', () => {
  test('relabels act-wide supplementary as extension when user chose extension', () => {
    const history = [
      { adam: '22SYMV011799800', isRoot: true, label: 'Αρχική σύμβαση', order: 0 },
      {
        adam: '24SYMV015482244',
        isRoot: false,
        order: 1,
        kind: 'modification',
        suggestedKind: 'modification',
        label: 'Συμπληρωματική σύμβαση (ίδια ανάθεση)',
        actLinkedSupplementary: true,
        kindNote: 'Συμπληρωματική της ίδιας ανάθεσης — δεν συνδέεται με prev/next στην κύρια αλυσίδα.',
      },
    ];
    const review = {
      resolutions: {
        'chainKindReview::24SYMV015482244': {
          value: CHAIN_KIND.EXTENSION,
          source: 'user_confirmed',
        },
      },
    };
    const enriched = enrichChainHistoryWithReview(history, review);
    const entry = enriched.find((h) => h.adam === '24SYMV015482244');
    expect(entry.label).toBe('Παράταση');
    expect(entry.effectiveKind).toBe(CHAIN_KIND.EXTENSION);
    expect(entry.kindNote).toMatch(/Παράταση/);
  });

  test('χαρακτηρισμός ΑΠΕ δεν δημιουργεί συμπληρωματική γραμμή', () => {
    const apeAdam = '25SYMVAPE000001';
    const history = [
      {
        adam: '24SYMV001',
        isRoot: true,
        order: 0,
        contractAmount: '100.000,00',
      },
      {
        adam: apeAdam,
        isRoot: false,
        order: 1,
        kind: 'modification',
        suggestedKind: 'ape',
        contractAmount: '112.000,00',
        title: 'Ανακεφαλαιωτικός Πίνακας Εργασιών',
      },
    ];
    const review = {
      resolutions: {
        [`chainKindReview::${apeAdam}`]: { value: CHAIN_KIND.APE },
      },
    };
    const eff = computeChainCharacterizationEffects(history, review);
    expect(eff.supplementaryContracts).toEqual([]);
    expect(eff.perAct.find((a) => a.adam === apeAdam)).toEqual({
      adam: apeAdam,
      kind: CHAIN_KIND.APE,
      effect: 'ape',
    });
    const enriched = enrichChainHistoryWithReview(history, review);
    expect(enriched[1].label).toBe('ΑΠΕ');
    expect(describeChainKindAction(CHAIN_KIND.APE)).toMatch(/ΑΠΕ/);
  });

  test('ορθή επανάληψη που είχε μόνο τίτλο διορθώνει το ποσό της κάρτας', () => {
    const history = [
      { adam: '22SYMV', isRoot: true, order: 0, contractAmount: '10.000,00', contractDate: '2024-01-01' },
      { adam: '24SYMV', isRoot: false, order: 1, contractAmount: '8.000,00', contractDate: '2024-02-01' },
    ];
    const review = {
      resolutions: {
        'chainKindReview::24SYMV': {
          value: CHAIN_KIND.REPUBLICATION,
          meta: { correctsAdam: '22SYMV', correctsParts: ['title'] },
        },
      },
    };
    const eff = computeChainCharacterizationEffects(history, review);
    expect(eff.contractAmount).toBe('8.000,00');
    expect(eff.correctedAmount).toBe(true);
    expect(eff.contractDate).toBe('2024-02-01');
  });

  test('ορθή επανάληψη μόνο για το ποσό δεν αλλάζει την ημερομηνία, και το αντίστροφο', () => {
    const history = [
      { adam: '22SYMV', isRoot: true, order: 0, contractAmount: '10.000,00', contractDate: '2024-01-01', endDate: '2025-01-01' },
      { adam: '24SYMV', isRoot: false, order: 1, contractAmount: '8.000,00', contractDate: '2024-06-01', endDate: '2026-01-01' },
    ];
    const amountOnly = computeChainCharacterizationEffects(history, {
      resolutions: {
        'chainKindReview::24SYMV': {
          value: CHAIN_KIND.REPUBLICATION,
          meta: { correctsAdam: '22SYMV', correctsParts: ['amount'] },
        },
      },
    });
    expect(amountOnly.contractAmount).toBe('8.000,00');
    expect(amountOnly.contractDate).toBe('2024-01-01');
    expect(amountOnly.contractDeadline).toBe('2025-01-01');

    const dateOnly = computeChainCharacterizationEffects(history, {
      resolutions: {
        'chainKindReview::24SYMV': {
          value: CHAIN_KIND.REPUBLICATION,
          meta: { correctsAdam: '22SYMV', correctsParts: ['date'] },
        },
      },
    });
    expect(dateOnly.contractAmount).toBe('10.000,00');
    expect(dateOnly.correctedAmount).toBe(false);
    expect(dateOnly.contractDate).toBe('2024-06-01');
    expect(dateOnly.contractDeadline).toBe('2026-01-01');
  });
});

describe('επιλογές χαρακτηρισμού', () => {
  test('πάντα περιλαμβάνουν ΑΠΕ — ακόμα και σε παλιά στοιχεία χωρίς την επιλογή', () => {
    const values = buildChainKindSelectOptions().map((o) => o.value);
    expect(values).toContain('ape');
    expect(values).toContain('programmatic');
    const stale = enrichChainKindReviewItem({
      fieldId: 'chainKindReview',
      chainAdam: '25SYMV000000001',
      kindOptions: [
        { value: 'modification', label: 'Συμπληρωματική σύμβαση' },
        { value: 'other', label: 'Άλλο' },
      ],
    }, {});
    expect(stale.kindOptions.map((o) => o.value)).toContain('ape');
    expect(stale.kindOptions.map((o) => o.value)).toContain('programmatic');
  });
});
