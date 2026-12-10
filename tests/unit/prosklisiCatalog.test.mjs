import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const psk = require('../../app/core/prosklisiCatalog.js');

function daysFrom(offset) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

test('λήξη από τροποποίηση δεν αλλάζει από τη φόρμα της πρόσκλησης', () => {
  const prosklisi = { deadline: daysFrom(8), modifications: [] };
  const mods = [{
    modificationDocumentDate: daysFrom(-10),
    changes: { deadline: { original: daysFrom(-400), current: daysFrom(8) } },
  }];
  assert.equal(psk.isProsklisiDeadlineControlledByModification(prosklisi, mods), true);
  assert.equal(psk.getEffectiveProsklisiDeadline({ deadline: daysFrom(40) }, mods), daysFrom(8));
  assert.equal(psk.isProsklisiDeadlineControlledByModification({ deadline: daysFrom(8) }, []), false);
});

test('ισχύουσα λήξη από τελευταία τροποποίηση, όχι από την παλιά ρίζα', () => {
  const effective = psk.getEffectiveProsklisiDeadline(
    { deadline: daysFrom(-400) },
    [{
      modificationDocumentDate: daysFrom(-10),
      changes: { deadline: { original: daysFrom(-400), current: daysFrom(8) } },
    }]
  );
  assert.equal(effective, daysFrom(8));
  assert.equal(psk.getProsklisiViewTab({
    status: 'Υπό Ωρίμανση',
    deadline: daysFrom(-400),
  }, [{
    modificationDocumentDate: daysFrom(-10),
    changes: { deadline: { original: daysFrom(-400), current: daysFrom(8) } },
  }]), psk.PROSKLISI_VIEW_TABS.ACTIVE);
});

test('λήγουν σύντομα: εντός 30 ημερών ή ήδη ληγμένες, όχι μακρινές', () => {
  assert.equal(psk.isProsklisiDeadlineExpiringSoon(daysFrom(5), 30), true);
  assert.equal(psk.isProsklisiDeadlineExpiringSoon(daysFrom(200), 30), false);
  assert.equal(psk.isProsklisiDeadlineExpiringSoon(daysFrom(-2), 30), true);
});

test('χωρίς έργο και αναζήτηση στον τρέχοντα κωδικό', () => {
  const far = { prosklisiId: 'psk-far', title: 'Πρόσκληση μακρινή', code: 'PSK-200', linkedProjects: [] };
  const schools = {
    prosklisiId: 'psk-schools',
    title: 'Πρόσκληση σχολείων',
    code: 'PSK-100',
    linkedProjects: [{ title: 'Οδικό δίκτυο Αρχανών' }],
  };
  const onlyOrimanthi = {
    prosklisiId: 'psk-ori',
    title: 'Μόνο ωρίμανση',
    linkedProjects: [],
    linkedOrimanthiProposals: [{
      id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
      title: 'Ανακατασκευή οδού Αρχανών',
    }],
  };
  assert.equal(psk.isProsklisiUnlinked(far), true);
  assert.equal(psk.isProsklisiUnlinked(schools), false);
  assert.equal(psk.isProsklisiUnlinked(onlyOrimanthi), false);
  assert.equal(psk.prosklisiMatchesQuickSearch(schools, 'PSK-100'), true);
  assert.equal(psk.prosklisiMatchesQuickSearch(schools, 'PSK-200'), false);
  assert.equal(psk.prosklisiMatchesQuickSearch(schools, 'Οδικό δίκτυο'), true);
});

test('συσχέτιση με έργα ωρίμανσης: κανονικοποίηση και αναζήτηση', () => {
  const normalized = psk.normalizeLinkedOrimanthiProposals([
    {
      id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
      title: 'Ανακατασκευή οδού Αρχανών',
      projectCategory: 'ΟΔΟΠΟΙΙΑ',
      status: 'maturing',
      municipalUnit: 'Δ.Ε. ΑΡΧΑΝΩΝ',
      notes: 'μην αποθηκευτεί',
      fileGroups: [{ id: 'x' }],
    },
    { id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d', title: 'Διπλό' },
    { title: 'Χωρίς id' },
    null,
  ]);
  assert.equal(normalized.length, 1);
  assert.deepEqual(normalized[0], {
    id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
    title: 'Ανακατασκευή οδού Αρχανών',
    projectCategory: 'ΟΔΟΠΟΙΙΑ',
    status: 'maturing',
    municipalUnit: 'Δ.Ε. ΑΡΧΑΝΩΝ',
  });
  const invite = {
    title: 'Πρόσκληση σχολείων',
    linkedOrimanthiProposals: normalized,
  };
  assert.deepEqual(psk.linkedOrimanthiTitlesOf(invite), ['Ανακατασκευή οδού Αρχανών']);
  assert.equal(psk.prosklisiMatchesQuickSearch(invite, 'Ανακατασκευή οδού'), true);
  assert.equal(psk.prosklisiMatchesQuickSearch(invite, 'ανύπαρκτο έργο'), false);
  assert.equal(
    psk.buildProsklisiExportRecord(invite).linkedOrimanthiLabel,
    'Ανακατασκευή οδού Αρχανών'
  );
  const afterDelete = psk.detachOrimanthiProposal(invite, 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
  assert.deepEqual(afterDelete, []);
  assert.deepEqual(
    psk.detachOrimanthiProposal(invite, 'άλλο-id'),
    normalized
  );
});

test('Νέα Πρόσκληση μόνο για διαχειριστή', () => {
  assert.equal(psk.showNewProsklisiButton('ADMIN'), true);
  assert.equal(psk.showNewProsklisiButton('ENGINEER'), false);
  assert.equal(psk.showNewProsklisiButton('USER'), false);
});

test('νέα πρόσκληση: μόνο τίτλος και άξονας, με trim', () => {
  const empty = psk.collectProsklisiRequiredErrors({});
  assert.equal(empty.title, 'Ο τίτλος είναι υποχρεωτικός');
  assert.equal(empty.axis, 'Ο άξονας προτεραιότητας είναι υποχρεωτικός');
  const spaces = psk.collectProsklisiRequiredErrors({ title: '   ', axis: '  ' });
  assert.equal(spaces.title, 'Ο τίτλος είναι υποχρεωτικός');
  assert.equal(spaces.axis, 'Ο άξονας προτεραιότητας είναι υποχρεωτικός');
  const ok = psk.collectProsklisiRequiredErrors({ title: 'Πρόσκληση', axis: 'Άξονας 1' });
  assert.deepEqual(ok, {});
});

test('ταξινόμηση κατά λήξη δεν μετράει ως φίλτρο — οι ετικέτες δείχνουν τι κόβει τη λίστα', () => {
  const none = psk.collectProsklisiFilterChips({ sortByDeadline: true });
  assert.deepEqual(none, []);
  assert.equal(psk.countProsklisiActiveFilters({ sortByDeadline: true }), 0);
  const chips = psk.collectProsklisiFilterChips({
    searchTerm: '  σχολείων  ',
    showExpiringSoonOnly: true,
    sortByDeadline: true,
    advancedFilters: { axis: 'Εκπαίδευση', status: 'Υπό Υποβολή' },
  });
  assert.deepEqual(chips.map((c) => c.id), ['search', 'expiringSoon', 'axis']);
  assert.equal(chips.find((c) => c.id === 'search').label.includes('σχολείων'), true);
});

test('κατάσταση στα tabs: μόνο ανοιχτές στις ενεργές, μόνο υποβληθείσες στο δικό τους tab', () => {
  const all = ['Υπό Ωρίμανση', 'Υπό Υποβολή', 'Υποβληθέν ΤΔΠ', 'Υποβληθέν'];
  assert.deepEqual(
    psk.statusesForProsklisiViewTab(all, psk.PROSKLISI_VIEW_TABS.ACTIVE),
    ['Υπό Υποβολή', 'Υπό Ωρίμανση']
  );
  assert.deepEqual(
    psk.statusesForProsklisiViewTab(all, psk.PROSKLISI_VIEW_TABS.SUBMITTED),
    ['Υποβληθέν ΤΔΠ']
  );
});

test('παλιό «Υποβληθέν» εμφανίζεται ως Υποβληθέν ΤΔΠ', () => {
  assert.equal(psk.normalizeProsklisiStatus('Υποβληθέν'), 'Υποβληθέν ΤΔΠ');
  assert.equal(psk.normalizeProsklisiStatus('Υποβληθέν ΤΔΠ'), 'Υποβληθέν ΤΔΠ');
  assert.equal(psk.formatProsklisiChangeValue('status', 'Υποβληθέν'), 'Υποβληθέν ΤΔΠ');
  assert.deepEqual(psk.PROSKLISI_STATUS_OPTIONS, [
    'Υπό Ωρίμανση',
    'Υπό Υποβολή',
    'Υποβληθέν ΤΔΠ',
  ]);
});

test('εξαγωγή προεπιλογή: όσες φαίνονται στο tab, όχι όλες τις φιλτραρισμένες', () => {
  const visible = [{ prosklisiId: 'a' }, { prosklisiId: 'b' }];
  const allFiltered = [{ prosklisiId: 'a' }, { prosklisiId: 'b' }, { prosklisiId: 'expired' }];
  const seen = psk.resolveProsklisiExportRows(psk.PROSKLISI_EXPORT_SCOPE.VISIBLE_TAB, {
    visibleRows: visible,
    allFilteredRows: allFiltered,
  });
  assert.deepEqual(seen.map((p) => p.prosklisiId), ['a', 'b']);
  const across = psk.resolveProsklisiExportRows(psk.PROSKLISI_EXPORT_SCOPE.ALL_FILTERED, {
    visibleRows: visible,
    allFilteredRows: allFiltered,
  });
  assert.deepEqual(across.map((p) => p.prosklisiId), ['a', 'b', 'expired']);
  const fallback = psk.resolveProsklisiExportRows('unknown', {
    visibleRows: visible,
    allFilteredRows: allFiltered,
  });
  assert.deepEqual(fallback.map((p) => p.prosklisiId), ['a', 'b']);
});

test('εξαγωγή γράφει την ισχύουσα λήξη μετά την τροποποίηση, όχι την παλιά ρίζα', () => {
  const record = psk.buildProsklisiExportRecord(
    { prosklisiId: 'psk-modded', deadline: daysFrom(-400), title: 'Με τροποποίηση' },
    {
      modifications: [{
        modificationDocumentDate: daysFrom(-10),
        changes: { deadline: { original: daysFrom(-400), current: daysFrom(8) } },
      }],
    }
  );
  assert.equal(record.originalDeadline, daysFrom(-400));
  assert.equal(record.deadline, daysFrom(8));
  assert.equal(record.lastModificationDate, daysFrom(-10));
  const afterLoad = psk.buildProsklisiExportRecord(
    { prosklisiId: 'psk-modded', deadline: daysFrom(8), title: 'Με τροποποίηση' },
    {
      modifications: [{
        modificationDocumentDate: daysFrom(-10),
        changes: { deadline: { original: daysFrom(-400), current: daysFrom(8) } },
      }],
    }
  );
  assert.equal(afterLoad.originalDeadline, daysFrom(-400));
  assert.equal(afterLoad.deadline, daysFrom(8));
  assert.equal(record.title, 'Με τροποποίηση');
  assert.equal(record.modificationsCount, 1);
});

test('PDF αναφορά: ίδιες γραμμές με την οθόνη, χωρίς HTML από τίτλο', () => {
  const html = psk.buildProsklisiExportHtml({
    columns: [
      { id: 'title', label: 'Τίτλος Πρόσκλησης' },
      { id: 'deadline', label: 'Ημερομηνία Λήξης' },
      { id: 'originalDeadline', label: 'Αρχική λήξη' },
    ],
    rows: [{
      title: 'Πρόσκληση με <τροπή>',
      deadline: '09/09/2026',
      originalDeadline: '28/07/2025',
    }],
    meta: {
      organizationName: 'Δήμος Αρχανών-Αστερουσίων',
      scopeLabel: '1 πρόσκληση από τις «Ενεργές»',
      filterSummary: ['Με τροποποιήσεις'],
      exportedAt: '01/09/2026',
    },
  });
  assert.equal(html.includes('Πρόσκληση με <τροπή>'), false);
  assert.equal(html.includes('Πρόσκληση με &lt;τροπή&gt;'), true);
  assert.equal(html.includes('09/09/2026'), true);
  assert.equal(html.includes('28/07/2025'), true);
  assert.equal(html.includes('Με τροποποιήσεις'), true);
  assert.equal(html.includes('Ενεργές'), true);
  assert.equal(psk.PROSKLISI_EXPORT_FORMAT.PDF, 'pdf');
});

test('μοναδικές τιμές άξονα/πηγής για τις λίστες φίλτρου', () => {
  const values = psk.uniqueSortedProsklisiFieldValues([
    { axis: 'Υποδομές' },
    { axis: 'Εκπαίδευση' },
    { axis: 'Εκπαίδευση' },
    { axis: '  ' },
  ], 'axis');
  assert.deepEqual(values, ['Εκπαίδευση', 'Υποδομές']);
});

test('προϋπολογισμός: ελληνικές χιλιάδες και εύρος, όχι parseFloat στα τυφλά', () => {
  const range = psk.parseProsklisiBudgetRange('100.000 - 200.000');
  assert.equal(range.min, 100000);
  assert.equal(range.max, 200000);
  const single = psk.parseProsklisiBudgetRange('50.000 €');
  assert.equal(single.min, 50000);
  assert.equal(single.max, 50000);
  const greek = psk.parseProsklisiBudgetRange('1.234.567,89 έως 2.000.000,00');
  assert.equal(greek.min, 1234567.89);
  assert.equal(greek.max, 2000000);
  assert.equal(psk.prosklisiMatchesBudgetWindow({ budgetRange: '100.000 - 200.000' }, '90.000', ''), true);
  assert.equal(psk.prosklisiMatchesBudgetWindow({ budgetRange: '50.000' }, '90.000', ''), false);
  assert.equal(psk.prosklisiMatchesBudgetWindow({ budgetRange: '100.000 - 200.000' }, '', '80.000'), false);
  assert.equal(psk.prosklisiMatchesBudgetWindow({ budgetRange: '' }, '10.000', ''), false);
  assert.equal(psk.prosklisiMatchesBudgetWindow({ budgetRange: '100.000 - 200.000' }, 'abc', ''), true);
});

test('φίλτρο συσχετισμένου έργου και εξωτερικό φίλτρο έργου', () => {
  const schools = {
    prosklisiId: 'psk-schools',
    title: 'Πρόσκληση σχολείων',
    linkedProjects: [{ title: 'Οδικό δίκτυο Αρχανών' }],
  };
  const far = { prosklisiId: 'psk-far', title: 'Πρόσκληση μακρινή', linkedProjects: [] };
  const water = {
    prosklisiId: 'psk-expired',
    title: 'Πρόσκληση που έληξε',
    linkedProjects: [{ title: 'Ύδρευση Αστερουσίων' }],
  };
  assert.deepEqual(
    psk.uniqueLinkedProjectTitles([schools, far, water]),
    ['Οδικό δίκτυο Αρχανών', 'Ύδρευση Αστερουσίων']
  );
  const byLink = psk.applyProsklisiAdvancedFilters([schools, far, water], {
    advancedFilters: { linkedProject: 'Οδικό δίκτυο Αρχανών' },
  });
  assert.deepEqual(byLink.map((p) => p.prosklisiId), ['psk-schools']);
  const fromCard = psk.applyProsklisiAdvancedFilters([schools, far, water], {
    projectFilter: 'Οδικό δίκτυο Αρχανών',
  });
  assert.deepEqual(fromCard.map((p) => p.prosklisiId), ['psk-schools']);
  const byInviteTitle = psk.applyProsklisiAdvancedFilters([schools, far], {
    projectFilter: 'Πρόσκληση μακρινή',
  });
  assert.deepEqual(byInviteTitle.map((p) => p.prosklisiId), ['psk-far']);
});

test('φίλτρο έργου ωρίμανσης και αντίστροφη εύρεση από κάρτα υποέργου', () => {
  const schools = {
    prosklisiId: 'psk-schools',
    linkedProjects: [{ title: 'Οδικό δίκτυο Αρχανών', projectId: 'proj-road' }],
    linkedOrimanthiProposals: [{
      id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
      title: 'Ανακατασκευή οδού Αρχανών',
    }],
  };
  const far = { prosklisiId: 'psk-far', linkedProjects: [], linkedOrimanthiProposals: [] };
  assert.deepEqual(
    psk.uniqueLinkedOrimanthiTitles([schools, far]),
    ['Ανακατασκευή οδού Αρχανών']
  );
  const filtered = psk.applyProsklisiAdvancedFilters([schools, far], {
    advancedFilters: { linkedOrimanthi: 'Ανακατασκευή οδού Αρχανών' },
  });
  assert.deepEqual(filtered.map((p) => p.prosklisiId), ['psk-schools']);
  const fromSub = psk.findOrimanthiLinksForProject([schools, far], {
    projectId: 'proj-road',
    projectTitle: 'Οδικό δίκτυο Αρχανών',
    subprojectId: 'sub-bridge',
  });
  assert.deepEqual(fromSub.map((row) => row.id), ['a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d']);
  const sibling = psk.findOrimanthiLinksForProject([schools, far], {
    projectId: 'proj-road',
    projectTitle: 'Οδικό δίκτυο Αρχανών',
    subprojectId: 'sub-lights',
  });
  assert.deepEqual(sibling.map((row) => row.id), ['a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d']);
  assert.deepEqual(
    psk.findProskliseisLinkedToOrimanthi([schools, far], 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d')
      .map((p) => p.prosklisiId),
    ['psk-schools']
  );
  const dual = {
    prosklisiId: 'psk-expired',
    linkedProjects: [{ title: 'Ύδρευση Αστερουσίων', projectId: 'proj-water' }],
    linkedOrimanthiProposals: [
      { id: 'hydro-1', title: 'Δίκτυο ύδρευσης Παρανύμφων' },
      { id: 'port-1', title: 'Μακρινή ΑΕΠΟ λιμένα' },
    ],
  };
  assert.deepEqual(
    psk.findOrimanthiLinksForProject([schools, dual], {
      projectId: 'proj-water',
      projectTitle: 'Ύδρευση Αστερουσίων',
      subprojectId: 'sub-tank',
    }).map((row) => row.id),
    ['hydro-1', 'port-1']
  );
});

test('λήγουν σύντομα στον κατάλογο: ανοιχτές εντός 30 ημερών, όχι ήδη ληγμένες', () => {
  const soon = { prosklisiId: 'a', deadline: daysFrom(5) };
  const far = { prosklisiId: 'b', deadline: daysFrom(200) };
  const expired = { prosklisiId: 'c', deadline: daysFrom(-2) };
  const ids = psk.applyProsklisiDailyFilters([soon, far, expired], {
    showExpiringSoonOnly: true,
  }).map((p) => p.prosklisiId);
  assert.deepEqual(ids, ['a']);
  assert.equal(psk.isProsklisiDeadlineUpcomingSoon(daysFrom(5), 30), true);
  assert.equal(psk.isProsklisiDeadlineUpcomingSoon(daysFrom(-2), 30), false);
});

test('φίλτρα τροποποιήσεων, ΑΔΑ Διαύγειας και σχετικής ένταξης', () => {
  const schools = {
    prosklisiId: 'psk-schools',
    title: 'Πρόσκληση σχολείων',
    diavgeiaAda: 'Ψ1234ΩΞΞ-ΑΑΑ',
  };
  const far = { prosklisiId: 'psk-far', title: 'Πρόσκληση μακρινή' };
  const modded = { prosklisiId: 'psk-modded', title: 'Πρόσκληση με τροποποίηση λήξης' };
  const modsMap = { 'psk-modded': [{ modificationId: 'mod-1' }] };
  assert.deepEqual(
    psk.applyProsklisiDailyFilters([schools, far, modded], {
      showWithModificationsOnly: true,
      modificationsById: modsMap,
    }).map((p) => p.prosklisiId),
    ['psk-modded']
  );
  const withAda = psk.applyProsklisiAdvancedFilters([schools, far], {
    advancedFilters: { diavgeiaAda: 'yes' },
  });
  assert.deepEqual(withAda.map((p) => p.prosklisiId), ['psk-schools']);
  const adaOnlyOnMod = psk.applyProsklisiAdvancedFilters([far, modded], {
    advancedFilters: { diavgeiaAda: 'yes' },
    modificationsById: {
      'psk-modded': [{ diavgeiaMeta: { ada: 'Ω9Ψ8ΩΞΞ-ΒΒΒ' } }],
    },
  });
  assert.deepEqual(adaOnlyOnMod.map((p) => p.prosklisiId), ['psk-modded']);
  const modsWithAda = [{ diavgeiaMeta: { ada: 'Ω9Ψ8ΩΞΞ-ΒΒΒ' } }];
  assert.equal(psk.getProsklisiDiavgeiaAdaText(modded, modsWithAda), 'Ω9Ψ8ΩΞΞ-ΒΒΒ');
  assert.deepEqual(
    psk.applyProsklisiDailyFilters([far, modded], {
      searchTerm: 'Ω9Ψ8ΩΞΞ-ΒΒΒ',
      diavgeiaAdaById: {
        'psk-modded': psk.getProsklisiDiavgeiaAdaText(modded, modsWithAda),
      },
    }).map((p) => p.prosklisiId),
    ['psk-modded']
  );
  assert.equal(
    psk.buildProsklisiExportRecord(modded, { modifications: modsWithAda }).diavgeiaAda,
    'Ω9Ψ8ΩΞΞ-ΒΒΒ'
  );
  const withEntaxi = psk.applyProsklisiAdvancedFilters([schools, far], {
    advancedFilters: { relatedEntaxi: 'yes' },
    relatedEntaxiCountById: { 'psk-schools': 1 },
  });
  assert.deepEqual(withEntaxi.map((p) => p.prosklisiId), ['psk-schools']);
  const chips = psk.collectProsklisiFilterChips({
    showWithModificationsOnly: true,
    advancedFilters: { diavgeiaAda: 'yes', relatedEntaxi: 'no' },
  });
  assert.deepEqual(chips.map((c) => c.id), ['withModifications', 'diavgeiaAda', 'relatedEntaxi']);
});

test('διαγραφή πρόσκλησης χρειάζεται ταυτότητα και αφαιρεί μόνο αυτή', () => {
  assert.equal(psk.evaluateProsklisiDelete('').ok, false);
  assert.equal(psk.evaluateProsklisiDelete('psk-1').ok, true);
  assert.equal(psk.showProsklisiDeleteAction('ADMIN'), true);
  assert.equal(psk.showProsklisiDeleteAction('USER'), false);
  const next = psk.removeProsklisiFromList([
    { prosklisiId: 'a' },
    { prosklisiId: 'b' },
  ], 'a');
  assert.deepEqual(next.map((p) => p.prosklisiId), ['b']);
});

test('επεξεργασία παλιάς τροποποίησης γεμίζει από την πρόσκληση και την αλλαγή λήξης', () => {
  const invitation = {
    title: 'Πρόσκληση με τροποποίηση λήξης',
    axis: 'Υποδομές',
    code: 'PSK-500',
    deadline: daysFrom(-400),
    status: 'Υπό Ωρίμανση',
  };
  const oldMod = {
    modificationId: 'mod-psk-1',
    changes: {
      deadline: { original: daysFrom(-400), current: daysFrom(8) },
    },
  };
  const resolved = psk.resolveProsklisiModificationFormValues(oldMod, invitation);
  assert.equal(resolved.title, 'Πρόσκληση με τροποποίηση λήξης');
  assert.equal(resolved.axis, 'Υποδομές');
  assert.equal(resolved.code, 'PSK-500');
  assert.equal(resolved.deadline, daysFrom(8));
  assert.equal(psk.sameProsklisiFormValue('deadline', '2024-06-01T08:00:00.000Z', '2024-06-01'), true);
  assert.equal(psk.toProsklisiDateInputValue('2024-06-01T08:00:00.000Z'), '2024-06-01');
});

test('επεξεργασία τροποποίησης: παλιό «Υποβληθέν» δεν μετράει ως αλλαγή κατάστασης', () => {
  const invitation = {
    title: 'Υποβληθείσα',
    status: 'Υποβληθέν ΤΔΠ',
    deadline: daysFrom(20),
  };
  const oldMod = {
    modificationId: 'mod-psk-status',
    changes: {
      status: { original: 'Υποβληθέν', current: 'Υποβληθέν' },
    },
  };
  const resolved = psk.resolveProsklisiModificationFormValues(oldMod, invitation);
  assert.equal(resolved.status, 'Υποβληθέν ΤΔΠ');
  assert.equal(psk.sameProsklisiFormValue('status', oldMod.changes.status.original, resolved.status), true);
  assert.equal(psk.sameProsklisiFormValue('status', 'Υποβληθέν', 'Υποβληθέν ΤΔΠ'), true);
  assert.equal(psk.sameProsklisiFormValue('status', 'Υπό Υποβολή', 'Υποβληθέν ΤΔΠ'), false);
});

test('παλιά συσχέτιση έργου με projectId αφαιρείται και δεν διπλώνει', () => {
  const legacy = psk.normalizeLinkedProjects([
    { title: 'Οδικό δίκτυο Αρχανών', projectId: 'proj-road' },
    { title: 'Οδικό δίκτυο Αρχανών', projectId: 'proj-road' },
  ]);
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].id, 'proj-road');
  assert.equal(psk.linkedProjectIdentity({ projectId: 'proj-road' }), 'proj-road');
  assert.equal(psk.linkedProjectIdentity({ id: 'proj-road', title: 'Οδικό' }), 'proj-road');
});

test('επεξήγηση αλλαγής τροποποίησης: ημερομηνία ελληνικά, ποσό ως έχει', () => {
  assert.equal(psk.formatProsklisiChangeValue('deadline', '2026-09-19'), '19/09/2026');
  assert.equal(psk.formatProsklisiChangeValue('deadline', '2026-09-19T08:00:00.000Z'), '19/09/2026');
  assert.equal(psk.formatProsklisiChangeValue('deadline', ''), '(κενό)');
  assert.equal(psk.formatProsklisiChangeValue('budgetRange', '100.000 - 200.000'), '100.000 - 200.000');
  assert.equal(
    psk.formatProsklisiChangeValue('deadline', '2026-09-19', () => '19/09/2026'),
    '19/09/2026'
  );
});

test('ισχύουσα λήξη από modifiedData όταν λείπει το changes.deadline', () => {
  const effective = psk.getEffectiveProsklisiDeadline(
    { deadline: daysFrom(-400) },
    [{
      modificationDocumentDate: daysFrom(-10),
      modifiedData: { deadline: daysFrom(8) },
    }]
  );
  assert.equal(effective, daysFrom(8));
});

test('τροποποίηση μόνο ποσού δεν ξαναγράφει την ισχύουσα λήξη', () => {
  const mods = [
    {
      modificationId: 'mod-deadline',
      modificationDocumentDate: '2020-11-18',
      createdAt: '2020-11-18T10:00:00.000Z',
      changes: {
        deadline: { original: '2019-10-31', current: '2021-12-31' },
        code: { original: 'Αριθμ. Πρωτ. 29816', current: 'Αριθμ. Πρωτ. 79120' },
      },
      modifiedData: { deadline: '2021-12-31', budgetRange: '55.000.000,00' },
    },
    {
      modificationId: 'mod-budget',
      modificationDocumentDate: '2019-11-07',
      createdAt: '2026-09-11T20:00:00.000Z',
      changes: {
        budgetRange: { original: '55.000.000,00', current: '52.500.000,00' },
        deadline: { original: '2019-10-31', current: '2019-12-31' },
      },
      modifiedData: { deadline: '2019-12-31', budgetRange: '52.500.000,00' },
    },
  ];
  assert.equal(
    psk.getEffectiveProsklisiDeadline({ deadline: '2019-10-31' }, mods),
    '2021-12-31'
  );
});

test('ισχύουσα λήξη με ελληνικές ημερομηνίες εγγράφου, όχι από νεότερη αποθήκευση', () => {
  const mods = [
    {
      modificationDocumentDate: '18/11/2020',
      createdAt: '2020-11-18T10:00:00.000Z',
      changes: { deadline: { original: '31/10/2019', current: '31/12/2021' } },
    },
    {
      modificationDocumentDate: '07/11/2019',
      createdAt: '2026-09-11T20:00:00.000Z',
      updatedAt: '2026-09-11T20:00:00.000Z',
      changes: {
        budgetRange: { original: '55.000.000,00', current: '52.500.000,00' },
        deadline: { original: '31/10/2019', current: '31/12/2019' },
      },
    },
  ];
  assert.equal(
    psk.formatProsklisiChangeValue('deadline', psk.getEffectiveProsklisiDeadline({ deadline: '31/10/2019' }, mods)),
    '31/12/2021'
  );
});

test('διαγραφή της τροποποίησης που άλλαξε τη λήξη επαναφέρει την αρχική λήξη', () => {
  const deadlineMod = {
    modificationId: 'mod-deadline',
    modificationDocumentDate: '2026-02-01',
    createdAt: '2026-02-01T10:00:00.000Z',
    changes: { deadline: { original: '2026-01-10', current: '2026-02-20' } },
    modifiedData: { deadline: '2026-02-20' },
  };
  const budgetMod = {
    modificationId: 'mod-budget',
    modificationDocumentDate: '2026-03-01',
    createdAt: '2026-03-01T10:00:00.000Z',
    changes: { budgetRange: { original: '100.000', current: '250.000' } },
    modifiedData: { deadline: '2026-02-20', budgetRange: '250.000' },
  };
  // Η κάρτα κρατά ήδη την ισχύουσα λήξη· μένει μόνο η τροποποίηση ποσού
  assert.equal(
    psk.getProsklisiDeadlineAfterModificationRemoval(
      { deadline: '2026-02-20' },
      deadlineMod,
      [budgetMod]
    ),
    '2026-01-10'
  );
});

test('διαγραφή τροποποίησης όταν μένει άλλη που αλλάζει λήξη κρατά τη νεότερη', () => {
  const first = {
    modificationId: 'mod-1',
    modificationDocumentDate: '2026-02-01',
    changes: { deadline: { original: '2026-01-10', current: '2026-02-20' } },
  };
  const second = {
    modificationId: 'mod-2',
    modificationDocumentDate: '2026-04-01',
    changes: { deadline: { original: '2026-02-20', current: '2026-05-30' } },
  };
  assert.equal(
    psk.getProsklisiDeadlineAfterModificationRemoval({ deadline: '2026-05-30' }, first, [second]),
    '2026-05-30'
  );
  assert.equal(
    psk.getProsklisiDeadlineAfterModificationRemoval({ deadline: '2026-05-30' }, second, [first]),
    '2026-02-20'
  );
});

test('διαγραφή τροποποίησης που δεν άγγιξε τη λήξη αφήνει τη λήξη ως έχει', () => {
  const budgetMod = {
    modificationId: 'mod-budget',
    modificationDocumentDate: '2026-03-01',
    changes: { budgetRange: { original: '100.000', current: '250.000' } },
    modifiedData: { deadline: '2026-02-20' },
  };
  const deadlineMod = {
    modificationId: 'mod-deadline',
    modificationDocumentDate: '2026-02-01',
    changes: { deadline: { original: '2026-01-10', current: '2026-02-20' } },
  };
  assert.equal(
    psk.getProsklisiDeadlineAfterModificationRemoval({ deadline: '2026-02-20' }, budgetMod, [deadlineMod]),
    '2026-02-20'
  );
});

test('διαγραφή τροποποίησης επαναφέρει τίτλο και ποσό, όχι μόνο λήξη', () => {
  const titleMod = {
    modificationId: 'mod-title',
    modificationDocumentDate: '2026-02-01',
    changes: {
      title: { original: 'Παλιός τίτλος', current: 'Νέος τίτλος' },
      budgetRange: { original: '100.000', current: '250.000' },
    },
  };
  const fields = psk.getProsklisiSyncedFieldsAfterRemoval(
    { title: 'Νέος τίτλος', budgetRange: '250.000', deadline: '2026-01-10' },
    titleMod,
    []
  );
  assert.equal(fields.title, 'Παλιός τίτλος');
  assert.equal(fields.budgetRange, '100.000');
});

test('αναίρεση πεδίου σε τροποποίηση επαναφέρει την αρχική τιμή', () => {
  const previous = {
    modificationId: 'mod-1',
    changes: {
      title: { original: 'Παλιός τίτλος', current: 'Νέος τίτλος' },
      budgetRange: { original: '100.000', current: '250.000' },
    },
  };
  const saved = {
    modificationId: 'mod-1',
    changes: {
      budgetRange: { original: '100.000', current: '250.000' },
    },
  };
  const fields = psk.getProsklisiSyncedFieldsFromModification(
    { title: 'Νέος τίτλος', budgetRange: '250.000' },
    saved,
    [saved],
    previous
  );
  assert.equal(fields.title, 'Παλιός τίτλος');
  assert.equal(fields.budgetRange, '250.000');
});

test('τροποποίηση με άλλες αλλαγές δεν μετράει το αντίγραφο λήξης ως αλλαγή', () => {
  const effective = psk.getEffectiveProsklisiDeadline(
    { deadline: '2021-12-31' },
    [{
      modificationDocumentDate: '2026-09-11',
      createdAt: '2026-09-11T20:00:00.000Z',
      changes: { budgetRange: { original: '55.000.000,00', current: '52.500.000,00' } },
      modifiedData: { deadline: '2019-12-31', budgetRange: '52.500.000,00' },
    }]
  );
  assert.equal(effective, '2021-12-31');
});
