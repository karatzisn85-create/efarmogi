import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import pending from '../../app/core/pendingItems.js';
import mail from '../../app/core/mailReply.js';

const require = createRequire(import.meta.url);

const admin = { username: 'boss', role: 'ADMIN', active: true, approved: true };
const engineer = { username: 'maria', role: 'ENGINEER', active: true, approved: true };
const other = { username: 'nikos', role: 'ENGINEER', active: true, approved: true };
const viewer = { username: 'guest', role: 'USER', active: true, approved: true };

function item(extra) {
  return {
    id: '1',
    title: 'Τηλεφώνημα',
    note: 'να καλέσω τον ανάδοχο',
    createdBy: 'boss',
    participants: ['maria'],
    status: 'open',
    dueDate: null,
    updatedAt: '2026-11-01T10:00:00.000Z',
    ...extra
  };
}

test('ο διαχειριστής βλέπει όλες, ο συμμετέχων μόνο τις δικές του', () => {
  const mine = item();
  const foreign = item({ id: '2', createdBy: 'nikos', participants: [], title: 'Άλλη' });
  assert.equal(pending.canSeePending(mine, admin), true);
  assert.equal(pending.canSeePending(foreign, admin), true);
  assert.equal(pending.canSeePending(mine, engineer), true);
  assert.equal(pending.canSeePending(foreign, engineer), false);
  assert.equal(pending.canSeePending(mine, viewer), false);
  assert.equal(pending.canCreatePending(viewer), true);
  assert.equal(pending.canCreatePending(engineer), true);
  assert.equal(pending.canCreatePending({ username: 'off', role: 'USER', active: false, approved: true }), false);
  assert.equal(pending.canManagePending(mine, engineer), false);
  assert.equal(pending.canManagePending(mine, admin), true);
});

test('η λίστα είναι μία γραμμή ανά θέμα και οι ληγμένες πάνε πρώτες', () => {
  const now = new Date('2026-11-30T12:00:00');
  const rows = pending.sortPendingItems([
    item({ id: 'a', title: 'Χωρίς', updatedAt: '2026-11-20T00:00:00.000Z' }),
    item({ id: 'b', title: 'Αύριο', dueDate: '2026-12-01', updatedAt: '2026-11-01T00:00:00.000Z' }),
    item({ id: 'c', title: 'Έληξε', dueDate: '2026-11-01', updatedAt: '2026-11-01T00:00:00.000Z' }),
    item({ id: 'd', title: 'Κλειστή', status: 'done', dueDate: '2026-11-01' })
  ], now);
  assert.deepEqual(rows.map((r) => r.id), ['c', 'b', 'a', 'd']);
  const open = pending.filterPendingItems(rows, { filter: 'open', now });
  assert.equal(open.some((r) => r.id === 'd'), false);
  assert.equal(open.length, 3);
});

test('το σημάδι του email δένει την απάντηση στη σωστή υπόθεση', () => {
  const subject = mail.appendMailMarker('ergoHub · Νέα εκκρεμότητα · Τηλεφώνημα', 'ab12cd34ef', 'p');
  const marker = mail.extractMailMarker(subject);
  assert.equal(marker.kind, 'p');
  assert.equal(marker.token, 'ab12cd34ef');
  assert.equal(mail.extractMailMarker('χωρίς σημάδι'), null);
  const fromBody = mail.extractMailMarker('Κωδικός συνομιλίας: ab12cd34ef');
  assert.equal(fromBody.kind, 'p');
  assert.equal(fromBody.token, 'ab12cd34ef');
  assert.equal(mail.stripConversationCode('Εντάξει.\nΚωδικός συνομιλίας: ab12cd34ef'), 'Εντάξει.');
  const reply = 'Θα το κοιτάξω αύριο.\n\nΣτις Δευ, 30 Νοε 2026 στις 5:00 μ.μ., ο/η Boss <boss@example.com> έγραψε:\n> παλιό';
  assert.equal(mail.stripQuotedReply(reply), 'Θα το κοιτάξω αύριο.');
  assert.equal(mail.senderIsAllowed('Maria@Example.com', ['maria@example.com']), true);
  assert.equal(mail.senderIsAllowed('xenos@example.com', ['maria@example.com']), false);
  assert.equal(mail.isOwnMailbox('hub@gmail.com', 'hub@gmail.com'), true);
  assert.equal(mail.attachmentAllowed('απάντηση.pdf', 1200), true);
  assert.equal(mail.attachmentAllowed('ιός.exe', 1200), false);
});

test('η αναζήτηση βρίσκει τίτλο και μήνυμα και χωρίς τόνο', () => {
  const row = item({
    title: 'Τηλεφώνημα δημάρχου',
    comments: [{ text: 'να σταλεί το ΦΕΚ' }]
  });
  assert.equal(pending.filterPendingItems([row], { filter: 'open', search: 'τηλεφωνημα' }).length, 1);
  assert.equal(pending.filterPendingItems([row], { filter: 'open', search: 'φεκ' }).length, 1);
  assert.equal(pending.filterPendingItems([row], { filter: 'open', search: 'περιφερεια' }).length, 0);
  const withFile = item({ title: 'Άλλο', files: [{ name: 'πρακτικά.pdf' }] });
  assert.equal(pending.filterPendingItems([withFile], { filter: 'open', search: 'πρακτικα' }).length, 1);
  assert.deepEqual(
    pending.namesWithoutEmail(['maria', 'nikos'], [
      { username: 'maria', fullName: 'Μαρία', hasEmail: false },
      { username: 'nikos', fullName: 'Νίκος', hasEmail: true }
    ]),
    ['Μαρία']
  );
});

test('αποτυχημένη ανάγνωση εισερχομένων δεν μετράει ως άδειο γραμματοκιβώτιο', () => {
  const { interpretSearchResult } = require('../../public/inboundReplyPoller');
  assert.deepEqual(interpretSearchResult([4, 5], false), { ok: true, uids: [4, 5] });
  assert.deepEqual(interpretSearchResult([], false), { ok: true, uids: [] });
  assert.equal(interpretSearchResult(null, true).ok, false);
  assert.equal(interpretSearchResult(false, false).ok, false);
});

test('το email της συνομιλίας κρατά τη σειρά και τα αρχεία', () => {
  const rows = pending.mailThread({
    comments: [
      { author: 'boss', text: 'Το ξεκίνησα', createdAt: '2026-11-01T09:00:00.000Z', via: 'app', files: [] },
      {
        author: 'maria',
        text: 'Το είδα',
        createdAt: '2026-11-02T09:00:00.000Z',
        via: 'email',
        files: [{ name: 'απόφαση.pdf' }]
      }
    ],
    files: [{ name: 'σκανάρισμα.jpg', uploadedAt: '2026-11-01T12:00:00.000Z', uploadedBy: 'boss', commentId: null }]
  });
  assert.deepEqual(rows.map((row) => row.text || row.files[0]), ['Το ξεκίνησα', 'σκανάρισμα.jpg', 'Το είδα']);
  assert.equal(rows[2].via, 'email');
  assert.deepEqual(rows[2].files, ['απόφαση.pdf']);
});

test('ο απλός χρήστης που συμμετέχει βλέπει την εκκρεμότητα και δεν τη διαγράφει', () => {
  const row = item({ participants: ['guest'] });
  assert.equal(pending.canSeePending(row, viewer), true);
  assert.equal(pending.canCommentPending(row, viewer), true);
  assert.equal(pending.canManagePending(row, viewer), false);
  assert.equal(pending.canCommentPending({ ...row, status: 'done' }, viewer), false);
  assert.equal(other.username.length > 0, true);
});
