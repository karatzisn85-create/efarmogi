import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPendingItemsService } from '../../public/pendingItemsService.js';

function serviceWith(users) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-'));
  const svc = createPendingItemsService({
    dataDir,
    loadUsers: () => users
  });
  return { svc, dataDir };
}

const users = [
  { username: 'boss', role: 'ADMIN', fullName: 'Αφεντικό', active: true, approved: true, email: 'boss@example.com' },
  { username: 'maria', role: 'ENGINEER', fullName: 'Μαρία', active: true, approved: true, email: 'maria@example.com' },
  { username: 'nikos', role: 'ENGINEER', fullName: 'Νίκος', active: true, approved: true, email: 'nikos@example.com' },
  { username: 'guest', role: 'USER', fullName: 'Επισκέπτης', active: true, approved: true, email: 'guest@example.com' }
];

test('αρχείο που δεν αντιγράφεται δεν σβήνει τα υπόλοιπα ούτε την εκκρεμότητα', () => {
  const { svc, dataDir } = serviceWith(users);
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Με αρχεία', emailNotifications: false }
  });
  assert.equal(created.success, true);
  const good = path.join(dataDir, 'σχέδιο.pdf');
  fs.writeFileSync(good, '%PDF-1.4 δοκιμή');
  const folder = path.join(dataDir, 'φάκελος');
  fs.mkdirSync(folder);
  const added = svc.addFiles({
    actingUsername: 'boss',
    itemId: created.item.id,
    newFiles: [
      { filePath: good, fileName: 'σχέδιο.pdf' },
      { filePath: folder, fileName: 'φάκελος' },
      { filePath: path.join(dataDir, 'λείπει.pdf'), fileName: 'λείπει.pdf' }
    ]
  });
  assert.equal(added.success, true);
  assert.deepEqual(added.item.files.map((file) => file.name), ['σχέδιο.pdf']);
  assert.deepEqual(added.failed, ['φάκελος', 'λείπει.pdf']);
  const again = svc.listItems('boss');
  assert.equal(again.items.filter((item) => item.title === 'Με αρχεία').length, 1);
  assert.equal(again.items[0].files.length, 1);
});

test('απάντηση email μπαίνει μία φορά στη συνομιλία και ο άσχετος δεν τη βλέπει', () => {
  const { svc } = serviceWith(users);
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Τηλεφώνημα', note: 'να καλέσω', participants: ['maria'], emailNotifications: false }
  });
  assert.equal(created.success, true);
  const raw = svc.readItem(created.item.id);
  const reply = svc.appendEmailReply({
    token: raw.mailToken,
    authorUsername: 'maria',
    text: 'Το είδα.',
    emailMessageId: '<abc@mail>'
  });
  assert.equal(reply.success, true);
  assert.equal(reply.item.comments[0].via, 'email');
  assert.equal(reply.item.comments[0].text, 'Το είδα.');
  const again = svc.appendEmailReply({
    token: raw.mailToken,
    authorUsername: 'maria',
    text: 'Το είδα ξανά.',
    emailMessageId: '<abc@mail>'
  });
  assert.equal(again.duplicate, true);
  const maria = svc.listItems('maria');
  assert.equal(maria.items.length, 1);
  assert.equal(maria.items[0].comments.length, 1);
  const nikos = svc.listItems('nikos');
  assert.equal(nikos.items.length, 0);
  const stranger = svc.appendEmailReply({
    token: raw.mailToken,
    authorUsername: 'nikos',
    text: 'Δεν συμμετέχω.',
    emailMessageId: '<other@mail>'
  });
  assert.equal(stranger.success, false);
  const guest = svc.createItem({ actingUsername: 'guest', payload: { title: 'Δική μου' } });
  assert.equal(guest.success, true);
  const guestList = svc.listItems('guest');
  assert.equal(guestList.canCreate, true);
  assert.equal(guestList.items.some((item) => item.title === 'Δική μου'), true);
  assert.equal(guestList.items.some((item) => item.title === 'Τηλεφώνημα'), false);
});

test('αλλαγή τίτλου δεν βγάζει συνάδελφο που έπαψε να είναι ενεργός', () => {
  const directory = users.map((user) => ({ ...user }));
  const { svc } = serviceWith(directory);
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Τηλεφώνημα', participants: ['maria'], emailNotifications: false }
  });
  directory.find((user) => user.username === 'maria').active = false;
  const renamed = svc.updateItem({
    actingUsername: 'boss',
    itemId: created.item.id,
    payload: { title: 'Νέος τίτλος', participants: ['maria'], dueDate: null }
  });
  assert.equal(renamed.success, true);
  assert.deepEqual(renamed.item.participants, ['maria']);
  assert.deepEqual(svc.readItem(created.item.id).participants, ['maria']);
  const removed = svc.updateItem({
    actingUsername: 'boss',
    itemId: created.item.id,
    payload: { title: 'Νέος τίτλος', participants: [], dueDate: null }
  });
  assert.deepEqual(removed.item.participants, []);
});

test('χαλασμένη λίστα δεν σβήνει τις εκκρεμότητες που υπάρχουν ακόμα', () => {
  const { svc, dataDir } = serviceWith(users);
  const first = svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Πρώτη', emailNotifications: false }
  });
  svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Δεύτερη', emailNotifications: false }
  });
  fs.writeFileSync(path.join(dataDir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', 'index.json'), '{', 'utf8');
  const listed = svc.listItems('boss');
  assert.deepEqual(listed.items.map((item) => item.title).sort(), ['Δεύτερη', 'Πρώτη']);
  const renamed = svc.updateItem({
    actingUsername: 'boss',
    itemId: first.item.id,
    payload: { title: 'Πρώτη νέα', participants: [] }
  });
  assert.equal(renamed.success, true);
  assert.deepEqual(
    svc.listItems('boss').items.map((item) => item.title).sort(),
    ['Δεύτερη', 'Πρώτη νέα']
  );
});

test('αν σβηστεί η προθεσμία, δεν μένει η παλιά', () => {
  const { svc } = serviceWith(users);
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Με ημερομηνία', dueDate: '2026-12-01', emailNotifications: false }
  });
  assert.equal(created.item.dueDate, '2026-12-01');
  const cleared = svc.updateItem({
    actingUsername: 'boss',
    itemId: created.item.id,
    payload: { title: 'Με ημερομηνία', note: '', dueDate: null, participants: [] }
  });
  assert.equal(cleared.success, true);
  assert.equal(cleared.item.dueDate, null);
  assert.equal(svc.readItem(created.item.id).dueDate, null);
});

test('εξωτερικό email μένει μόνο αν είναι στον κατάλογο', () => {
  const { svc, dataDir } = serviceWith(users);
  const configDir = path.join(dataDir, 'config');
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(path.join(configDir, 'external-emails.json'), JSON.stringify({
    contacts: [{
      id: 'ext-1',
      name: 'Λογιστήριο',
      email: 'logistirio@dimos.gr',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z'
    }]
  }), 'utf8');
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: {
      title: 'Τιμολόγιο',
      participants: ['maria'],
      externalRecipients: [{ name: 'Άλλο', email: 'Logistirio@dimos.gr' }],
      emailNotifications: false
    }
  });
  assert.equal(created.success, true);
  assert.deepEqual(created.item.externalRecipients, [{ name: 'Λογιστήριο', email: 'logistirio@dimos.gr' }]);
  const rejected = svc.createItem({
    actingUsername: 'boss',
    payload: {
      title: 'Ξένο',
      externalRecipients: [{ name: 'Ξένος', email: 'xenos@allos.gr' }],
      emailNotifications: false
    }
  });
  assert.equal(rejected.success, false);
  const updated = svc.updateItem({
    actingUsername: 'boss',
    itemId: created.item.id,
    payload: {
      title: 'Τιμολόγιο',
      participants: ['maria'],
      externalRecipients: [{ email: 'logistirio@dimos.gr' }, { email: 'xenos@allos.gr' }]
    }
  });
  assert.equal(updated.success, false);
  assert.deepEqual(svc.readItem(created.item.id).externalRecipients, [{ name: 'Λογιστήριο', email: 'logistirio@dimos.gr' }]);
  assert.ok(svc.allowedReplyEmails(svc.readItem(created.item.id)).includes('logistirio@dimos.gr'));
  const reply = svc.appendEmailReply({
    token: svc.readItem(created.item.id).mailToken,
    replyEmail: 'Logistirio@dimos.gr',
    text: 'Το λάβαμε.',
    emailMessageId: '<ext@mail>'
  });
  assert.equal(reply.success, true);
  assert.equal(reply.authorName, 'Λογιστήριο');
  assert.equal(svc.listItems('boss').items.find((item) => item.id === created.item.id).comments[0].authorName, 'Λογιστήριο');
  const strangerReply = svc.appendEmailReply({
    token: svc.readItem(created.item.id).mailToken,
    replyEmail: 'xenos@allos.gr',
    text: 'Δεν με αφορά.',
    emailMessageId: '<xenos@mail>'
  });
  assert.equal(strangerReply.success, false);
  fs.writeFileSync(path.join(dataDir, 'config', 'external-emails.json'), '{', 'utf8');
  const renamed = svc.updateItem({
    actingUsername: 'boss',
    itemId: created.item.id,
    payload: {
      title: 'Τιμολόγιο νέο',
      participants: ['maria'],
      externalRecipients: [{ email: 'logistirio@dimos.gr' }]
    }
  });
  assert.equal(renamed.success, true);
  assert.equal(renamed.item.title, 'Τιμολόγιο νέο');
  assert.deepEqual(renamed.item.externalRecipients, [{ name: 'Λογιστήριο', email: 'logistirio@dimos.gr' }]);
  const addedWhileBroken = svc.updateItem({
    actingUsername: 'boss',
    itemId: created.item.id,
    payload: {
      title: 'Τιμολόγιο νέο',
      participants: ['maria'],
      externalRecipients: [
        { email: 'logistirio@dimos.gr' },
        { email: 'allo@dimos.gr' }
      ]
    }
  });
  assert.equal(addedWhileBroken.success, false);
  assert.deepEqual(svc.readItem(created.item.id).externalRecipients, [{ name: 'Λογιστήριο', email: 'logistirio@dimos.gr' }]);
});

test('το σημάδι παράδοσης μένει στην καταγραφή και στο μήνυμα', () => {
  const { svc } = serviceWith(users);
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Τηλεφώνημα', participants: ['maria'], emailNotifications: false }
  });
  svc.recordMailReceipt({
    itemId: created.item.id,
    kind: 'created',
    receipt: { status: 'delivered', at: '2026-12-04T10:00:00.000Z' }
  });
  const comment = svc.addComment({
    actingUsername: 'maria',
    itemId: created.item.id,
    text: 'Το είδα'
  });
  svc.recordMailReceipt({
    itemId: created.item.id,
    kind: 'activity',
    commentId: comment.commentId,
    receipt: { status: 'failed', at: '2026-12-04T10:05:00.000Z' }
  });
  const seen = svc.listItems('boss').items.find((item) => item.id === created.item.id);
  assert.equal(seen.openingMail.status, 'delivered');
  assert.equal(seen.comments[0].text, 'Το είδα');
  assert.equal(seen.comments[0].mailReceipt.status, 'failed');
  svc.recordMailReceipt({
    itemId: created.item.id,
    kind: 'added',
    receipt: { status: 'failed', at: '2026-12-04T11:00:00.000Z' }
  });
  svc.recordMailReceipt({
    itemId: created.item.id,
    kind: 'created',
    receipt: { status: 'failed', at: '2026-12-04T11:00:00.000Z' }
  });
  const again = svc.listItems('boss').items.find((item) => item.id === created.item.id);
  assert.equal(again.openingMail.status, 'delivered');
  assert.equal(again.comments[0].mailReceipt.status, 'failed');
});
