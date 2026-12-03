import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../../app/core/entaxiMail.js';
import catalog from '../../app/core/entaxiCatalog.js';

const users = [
  { username: 'nikos', fullName: 'Νίκος Παπαδόπουλος', email: 'nikos@dimos.gr', active: true, approved: true },
  { username: 'maria', fullName: 'Μαρία', email: '', active: true, approved: true }
];

test('η ίδια αποστολή πάει σε χρήστες και σε άλλα email μαζί', () => {
  const many = core.evaluateRecipients({
    usernames: ['nikos', 'maria', 'nikos'],
    emails: ['allo@example.com', 'nikos@dimos.gr', 'όχι'],
    users
  });
  assert.equal(many.ok, false);
  assert.match(many.error, /δεν έχει email/);
  const ok = core.evaluateRecipients({
    usernames: ['nikos'],
    emails: ['Allo@Example.com', 'nikos@dimos.gr', 'allo@example.com'],
    users
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.recipients.map((row) => row.email), ['nikos@dimos.gr', 'allo@example.com']);
  assert.equal(ok.usernames.length, 1);
  assert.deepEqual(ok.emails, ['allo@example.com']);
  const empty = core.evaluateRecipients({ usernames: [], emails: [], users });
  assert.match(empty.error, /τουλάχιστον έναν/);
});

test('παραλήπτης είναι είτε χρήστης με email είτε διεύθυνση', () => {
  const user = core.evaluateRecipient({ kind: 'user', username: 'nikos', users });
  assert.equal(user.ok, true);
  assert.equal(user.email, 'nikos@dimos.gr');
  assert.equal(user.label, 'Νίκος Παπαδόπουλος');
  const missing = core.evaluateRecipient({ kind: 'user', username: 'maria', users });
  assert.match(missing.error, /δεν έχει email/);
  const typed = core.evaluateRecipient({ kind: 'email', email: 'Allo@Example.com', users });
  assert.equal(typed.email, 'allo@example.com');
  assert.equal(core.evaluateRecipient({ kind: 'email', email: 'όχι', users }).ok, false);
});

test('η απάντηση θέλει email σε όποιον κατέγραψε την ένταξη', () => {
  assert.equal(core.evaluateReplyTarget(users[0]).email, 'nikos@dimos.gr');
  assert.match(core.evaluateReplyTarget(users[1]).error, /απάντηση/);
});

test('ο προεπιλεγμένος χρήστης που έφυγε δεν μένει σιωπηλά', () => {
  const gone = core.describeDefault({ kind: 'user', username: 'kaneis' }, users);
  assert.match(gone.problem, /δεν είναι πια/);
  const ok = core.describeDefault({ kind: 'email', email: 'grammateia@dimos.gr' }, users);
  assert.equal(ok.problem, '');
  assert.equal(ok.email, 'grammateia@dimos.gr');
});

test('η απάντηση δεν αλλάζει παραλήπτη όταν λείπει όποιος κατέγραψε την ένταξη', () => {
  const gone = core.resolveReplyUser({ username: 'kaneis', fullName: 'Παλιός' }, users[0], users);
  assert.equal(gone.ok, false);
  assert.match(gone.error, /δεν βρίσκεται/);
  const noMail = core.resolveReplyUser({ username: 'maria' }, users[0], users);
  assert.match(noMail.error, /δεν έχει email/);
  const fresh = core.resolveReplyUser(null, users[0], users);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.stamp, true);
  assert.equal(fresh.user.username, 'nikos');
  const kept = core.resolveReplyUser({ username: 'nikos' }, users[1], users);
  assert.equal(kept.stamp, false);
  assert.equal(kept.user.email, 'nikos@dimos.gr');
});

test('τα βασικά στοιχεία αφήνουν έξω τις κενές γραμμές', () => {
  const rows = core.basicRows({
    subject: 'Πλατεία',
    documentDate: '2026-12-01',
    fundingAuthority: 'Περιφέρεια',
    initialAmount: '10000',
    comments: 'εσωτερικό'
  }, '');
  assert.deepEqual(rows.map((row) => row[0]), ['Θέμα', 'Ημερομηνία εγγράφου', 'Φορέας', 'Ποσό']);
  assert.equal(rows[1][1], '01/12/2026');
});

test('η τροποποίηση στέλνει ημερομηνία και νέο ποσό, όχι τα σχόλια', () => {
  const rows = core.modificationRows({
    date: '2026-12-02',
    amount: '120.000,00',
    changeAmount: true,
    comments: 'εσωτερικό',
    diavgeiaAda: 'ΑΒΓΔ1234'
  }, { previous: '100.000,00 €', next: '120.000,00 €', delta: '+20.000,00 €' });
  const asMap = Object.fromEntries(rows);
  assert.equal(asMap['Ημερομηνία'], '02/12/2026');
  assert.equal(asMap['Ποσό πριν'], '100.000,00 €');
  assert.equal(asMap['Νέο ποσό'], '120.000,00 €');
  assert.equal(asMap['Μεταβολή'], '+20.000,00 €');
  assert.equal(asMap['ΑΔΑ'], 'ΑΒΓΔ1234');
  assert.equal(asMap['Σχόλια'], undefined);
  const plain = core.modificationRows({ date: '2026-12-02', amount: '120.000,00', comments: 'εσωτερικό' });
  assert.equal(Object.fromEntries(plain)['Νέο ποσό'], undefined);
  const entaxi = {
    initialAmount: '100.000,00',
    modifications: [
      { modificationId: 'old', changeAmount: true, amount: '120.000,00' },
      { modificationId: 'new', changeAmount: true, amount: '150.000,00' }
    ]
  };
  assert.equal(catalog.formatEntaxiAmount(catalog.getEntaxiCurrentTotal(entaxi, { upToIndexInclusive: 0 })), '120.000,00');
  assert.equal(catalog.formatEntaxiAmount(catalog.getEntaxiCurrentTotal(entaxi, { upToIndexInclusive: 1 })), '150.000,00');
  const entry = core.dispatchEntry({ at: '2026-12-02', to: 'a@b.gr', kind: 'modification', modificationId: 'm1' });
  assert.equal(entry.kind, 'modification');
  assert.equal(entry.modificationId, 'm1');
});

test('παλιά απόφαση, έργο από συνδέσεις και ΑΔΑ από το έγγραφο δεν χάνονται', () => {
  assert.deepEqual(core.decisionFileNames({
    entaxiPDFs: [],
    entaxiPDF: '6Γ3Θ7ΛΚ-ΚΤΘ.pdf'
  }), ['6Γ3Θ7ΛΚ-ΚΤΘ.pdf']);
  assert.deepEqual(core.decisionFileNames({
    entaxiPDFs: ['νεα.pdf'],
    entaxiPDF: 'παλια.pdf'
  }), ['νεα.pdf']);
  const rows = core.basicRows({
    subject: 'Πλατεία',
    projectTitle: '',
    diavgeiaDocument: { ada: 'Ψ84Ρ7ΛΚ-ΑΨΝ' }
  }, '', 'Οδός Αρχανών');
  const asMap = Object.fromEntries(rows);
  assert.equal(asMap['Έργο'], 'Οδός Αρχανών');
  assert.equal(asMap['ΑΔΑ'], 'Ψ84Ρ7ΛΚ-ΑΨΝ');
});
