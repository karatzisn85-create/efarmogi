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
