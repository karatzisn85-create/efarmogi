/**
 * @jest-environment node
 */
import {
  formHasStoredKhmdhsChain,
  shouldRouteAdamAsSupplementaryAdd,
  getStoredChainSeedAdam,
  canSaveManualContractWithoutKhmdhsContract,
  retrievedChainMissingContract,
} from './khmdhsChainPresence';
import { assessSupplementaryCrossAct, isOrphanSupplementaryAddCandidate } from './khmdhsSupplementaryAssess';

describe('khmdhsChainPresence', () => {
  const savedForm = {
    implementationForm: 'Μια Σύμβαση',
    khmdhsChainSeedAdam: '',
    khmdhsAdamChainMeta: { seedAdam: '21REQ009553549' },
    khmdhsRequestAdam: '21REQ009553549',
    khmdhsAdam: '22SYMV011799800',
    khmdhsContractSnapshot: { referenceNumber: '22SYMV011799800' },
    khmdhsContractChainHistory: [
      { adam: '22SYMV011799800', isRoot: true },
    ],
  };

  test('detects stored chain without khmdhsChainSeedAdam in form', () => {
    expect(formHasStoredKhmdhsChain(savedForm)).toBe(true);
  });

  test('restores seed from chain meta', () => {
    expect(getStoredChainSeedAdam(savedForm)).toBe('21REQ009553549');
  });

  test('routes new orphan SYMV as supplementary add', () => {
    expect(shouldRouteAdamAsSupplementaryAdd(savedForm, '24SYMV015482244')).toBe(true);
  });

  test('does not route existing chain adam as supplementary', () => {
    expect(shouldRouteAdamAsSupplementaryAdd(savedForm, '22SYMV011799800')).toBe(false);
  });

  test('does not route REQ as supplementary', () => {
    expect(shouldRouteAdamAsSupplementaryAdd(savedForm, '21REQ009553549')).toBe(false);
  });

  test('partial chain without primary contract: SYMV is NOT supplementary (stitch path)', () => {
    const partial = {
      implementationForm: 'Μια Σύμβαση',
      khmdhsChainSeedAdam: '23REQ013047002',
      khmdhsRequestAdam: '23REQ013047002',
      khmdhsRequestSnapshot: { referenceNumber: '23REQ013047002' },
      khmdhsNoticeAdam: '23PROC013362098',
      khmdhsNoticeSnapshot: { referenceNumber: '23PROC013362098' },
      khmdhsAdam: '',
      khmdhsContractSnapshot: null,
    };
    expect(formHasStoredKhmdhsChain(partial)).toBe(true);
    expect(shouldRouteAdamAsSupplementaryAdd(partial, '24SYMV014193944')).toBe(false);
  });

  test('πολλές συμβάσεις χωρίς ΑΔΑΜ σύμβασης αναγνωρίζουν την ανακτημένη αλυσίδα', () => {
    const multi = {
      implementationForm: 'Πολλές Συμβάσεις',
      khmdhsChainSeedAdam: '26REQ018986961',
      khmdhsRequestAdam: '26REQ018986961',
      khmdhsRequestSnapshot: { referenceNumber: '26REQ018986961' },
      contracts: [{ date: '2026-08-10', amount: '36.828,00', khmdhsAdam: '', khmdhsContractSnapshot: null }],
    };
    expect(formHasStoredKhmdhsChain(multi)).toBe(true);
    expect(canSaveManualContractWithoutKhmdhsContract(multi, multi.contracts[0])).toBe(true);
  });

  test('ΑΔΑΜ αιτήματος στη γραμμή δεν μετρά ως σύμβαση ΚΗΜΔΗΣ', () => {
    const multi = {
      implementationForm: 'Πολλές Συμβάσεις',
      khmdhsChainSeedAdam: '26REQ018986961',
      khmdhsRequestAdam: '26REQ018986961',
      khmdhsRequestSnapshot: { referenceNumber: '26REQ018986961' },
      contracts: [{
        date: '2026-08-10',
        amount: '36.828,00',
        khmdhsAdam: '26REQ018986961',
        khmdhsContractSnapshot: null,
      }],
    };
    expect(retrievedChainMissingContract(multi, multi.contracts[0])).toBe(true);
    expect(canSaveManualContractWithoutKhmdhsContract(multi, multi.contracts[0])).toBe(true);
  });

  test('ανάκτηση χωρίς σύμβαση επιτρέπει χειροκίνητη ημερομηνία και ποσό', () => {
    const fetchedWithoutContract = {
      implementationForm: 'Μια Σύμβαση',
      khmdhsChainSeedAdam: '26REQ018986961',
      khmdhsRequestAdam: '26REQ018986961',
      khmdhsRequestSnapshot: { referenceNumber: '26REQ018986961' },
      khmdhsNoticeAdam: '26PROC019510492',
      khmdhsNoticeSnapshot: { referenceNumber: '26PROC019510492' },
      khmdhsAdam: '',
      khmdhsContractSnapshot: null,
      contractDate: '2026-08-10',
      contractAmount: '36.828,00',
    };
    expect(retrievedChainMissingContract(fetchedWithoutContract)).toBe(true);
    expect(canSaveManualContractWithoutKhmdhsContract(fetchedWithoutContract)).toBe(true);
    expect(canSaveManualContractWithoutKhmdhsContract({
      ...fetchedWithoutContract,
      contractDate: '',
    })).toBe(false);
    expect(canSaveManualContractWithoutKhmdhsContract({
      ...fetchedWithoutContract,
      khmdhsChainSeedAdam: '',
      khmdhsRequestAdam: '',
      khmdhsRequestSnapshot: null,
      khmdhsNoticeAdam: '',
      khmdhsNoticeSnapshot: null,
    })).toBe(false);
  });

  test('partial chain with only request: SYMV is NOT supplementary', () => {
    const onlyReq = {
      implementationForm: 'Μια Σύμβαση',
      khmdhsRequestAdam: '23REQ013047002',
      khmdhsRequestSnapshot: { referenceNumber: '23REQ013047002' },
    };
    expect(shouldRouteAdamAsSupplementaryAdd(onlyReq, '24SYMV014193944')).toBe(false);
  });
});

describe('khmdhsSupplementaryAssess', () => {
  const form = {
    implementationForm: 'Μια Σύμβαση',
    khmdhsAdam: '22SYMV011799800',
    khmdhsContractSnapshot: { auctionRefNo: '22AWRD011136485' },
  };

  test('same award needs no confirmation', () => {
    const res = assessSupplementaryCrossAct(
      { auctionRefNo: '22AWRD011136485' },
      form
    );
    expect(res.needsConfirmation).toBe(false);
  });

  test('different award needs confirmation', () => {
    const res = assessSupplementaryCrossAct(
      { auctionRefNo: '99AWRD000000001' },
      form
    );
    expect(res.needsConfirmation).toBe(true);
  });

  test('ανεξάρτητη σύμβαση με ανάθεση δεν είναι υποψήφια συμπληρωματική', () => {
    expect(isOrphanSupplementaryAddCandidate({
      title: 'Παροχή συμβουλευτικών υπηρεσιών',
      auctionRefNo: '25AWRD017000001',
    })).toBe(false);
    expect(isOrphanSupplementaryAddCandidate({
      title: '1Η ΣΥΜΠΛΗΡΩΜΑΤΙΚΗ ΣΥΜΒΑΣΗ',
      auctionRefNo: '25AWRD017000001',
    })).toBe(true);
  });

  test('ανεξάρτητη σύμβαση χωρίς ανάθεση δεν γίνεται συμπληρωματική μόνο από την έλλειψη ανάθεσης', () => {
    expect(isOrphanSupplementaryAddCandidate({
      title: 'ΕΠΙΣΚΕΥΗ ΚΤΙΡΙΟΥ ΚΑΙ ΔΙΑΜΟΡΦΩΣΗ ΑΥΛΕΙΟΥ ΧΩΡΟΥ',
      auctionRefNo: null,
    })).toBe(false);
    expect(isOrphanSupplementaryAddCandidate({
      title: '1Η ΣΥΜΠΛΗΡΩΜΑΤΙΚΗ ΣΥΜΒΑΣΗ',
      auctionRefNo: null,
    })).toBe(true);
  });
});
