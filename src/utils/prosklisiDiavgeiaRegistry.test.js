/**
 * @jest-environment node
 */
import {
  collectProsklisiRegistryEntries,
  getProsklisiDiavgeiaOpenUrl,
} from './prosklisiDiavgeiaRegistry';

describe('prosklisiDiavgeiaRegistry', () => {
  it('ανοίγει την κάρτα πράξης, όχι τη λήψη PDF', () => {
    const ada = '6Θ1Δ465ΧΘ7-Π5Κ';
    const url = getProsklisiDiavgeiaOpenUrl({
      ada,
      documentUrl: `https://diavgeia.gov.gr/doc/${ada}`,
    });
    expect(url).toBe(`https://diavgeia.gov.gr/decision/view/${encodeURIComponent(ada)}`);
    expect(url).not.toContain('/doc/');

    const [entry] = collectProsklisiRegistryEntries({
      documentRegistry: [{
        source: 'diavgeia',
        ada,
        openUrl: `https://diavgeia.gov.gr/doc/${ada}`,
        documentUrl: `https://diavgeia.gov.gr/doc/${ada}`,
      }],
    });
    expect(entry.openUrl).toBe(url);
  });
});
