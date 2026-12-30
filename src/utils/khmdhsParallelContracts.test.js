/**
 * @jest-environment node
 */
const {
  detectParallelContractSiblings,
  looksLikeSupplementaryContractRecord,
  validateOrphanSupplementaryCandidate,
  filterSubstantiveParallelSiblings,
  isSubstantiveContractSymvRecord,
} = require('../../public/khmdhsParallelContracts');

describe('khmdhsParallelContracts supplementary vs parallel', () => {
  const mainAdam = '22SYMV011799800';
  const suppAdam = '24SYMV015482244';
  const award = '22AWRD011136485';

  const recordsByAdam = new Map([
    [mainAdam, {
      title: 'ΔΙΑΚΗΡΥΞΗ ΓΙΑ ΤΟ ΕΡΓΟ ΜΕ ΤΙΤΛΟ: ΕΝΕΡΓΕΙΑΚΗ ΑΝΑΒΑΘΜΙΣΗ',
      auctionRefNo: award,
      contractSignedDate: '2022-12-01',
      contractBudget: 267823.47,
    }],
    [suppAdam, {
      title: '1Η ΣΥΜΠΛΗΡΩΜΑΤΙΚΗ ΣΥΜΒΑΣΗ ΓΙΑ ΤΟ ΕΡΓΟ',
      auctionRefNo: award,
      contractSignedDate: '2024-09-19',
      contractBudget: 267823.47,
    }],
  ]);

  test('supplementary with same award is not a parallel root', () => {
    expect(looksLikeSupplementaryContractRecord(recordsByAdam.get(suppAdam))).toBe(true);
    const info = detectParallelContractSiblings(recordsByAdam);
    expect(info.parallel).toBe(false);
    expect(info.siblingRoots).toEqual([mainAdam]);
    expect(info.actSupplementaryAdams).toEqual([suppAdam]);
  });

  test('προγραμματική σύμβαση δεν μετρά ως δεύτερη σύμβαση έργου', () => {
    const programmatic = {
      title: 'ΠΡΟΓΡΑΜΜΑΤΙΚΗ ΣΥΜΒΑΣΗ ΜΕΤΑΞΥ ΠΕΡΙΦΕΡΕΙΑΣ ΚΡΗΤΗΣ ΚΑΙ ΔΗΜΟΥ',
      contractBudget: 5500000,
    };
    expect(isSubstantiveContractSymvRecord(programmatic)).toBe(false);
    const records = new Map([
      ['25SYMV016451552', { title: 'Κατασκευή βιοκλιματικού έργου' }],
      ['24SYMV014243127', programmatic],
    ]);
    expect(filterSubstantiveParallelSiblings(records, [
      '25SYMV016451552',
      '24SYMV014243127',
    ])).toEqual(['25SYMV016451552']);
  });

  test('validateOrphanSupplementary allows same-award supplementary title', () => {
    const res = validateOrphanSupplementaryCandidate(
      recordsByAdam.get(suppAdam),
      suppAdam,
      {
        primaryContractAdam: mainAdam,
        primaryContractRecord: recordsByAdam.get(mainAdam),
        existingChainAdams: [mainAdam],
      }
    );
    expect(res.ok).toBe(true);
  });

  test('ανεξάρτητη σύμβαση χωρίς ανάθεση δεν γίνεται συμπληρωματική', () => {
    const res = validateOrphanSupplementaryCandidate(
      {
        title: 'ΕΠΙΣΚΕΥΗ ΚΤΙΡΙΟΥ ΚΑΙ ΔΙΑΜΟΡΦΩΣΗ ΑΥΛΕΙΟΥ ΧΩΡΟΥ',
        auctionRefNo: null,
        prevReferenceNo: null,
        nextRefNo: null,
      },
      '24SYMV014193944',
      {
        primaryContractAdam: '25SYMV017808386',
        primaryContractRecord: { auctionRefNo: '25AWRD017805306' },
        existingChainAdams: ['25SYMV017808386'],
      }
    );
    expect(res.ok).toBe(false);
    expect(res.fallbackToChain).toBe(true);
  });

  test('ανεξάρτητη σύμβαση άλλης ανάθεσης δεν γίνεται συμπληρωματική', () => {
    const res = validateOrphanSupplementaryCandidate(
      {
        title: 'Παροχή συμβουλευτικών υπηρεσιών',
        auctionRefNo: '25AWRD017000001',
        prevReferenceNo: null,
        nextRefNo: null,
      },
      '25SYMV017808386',
      {
        primaryContractAdam: '24SYMV000000001',
        primaryContractRecord: null,
        existingChainAdams: ['24SYMV000000001'],
      }
    );
    expect(res.ok).toBe(false);
    expect(res.fallbackToChain).toBe(true);
  });
});
