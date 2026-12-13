import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const email = require('../../public/taskAssignmentEmailService.js');

test('το τελευταίο αρχείο της εκκρεμότητας μπαίνει συνημμένο, όχι μόνο ο τίτλος', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const filePath = path.join(dir, 'report (3).pdf');
  fs.writeFileSync(filePath, '%PDF-1.4 δοκιμή');
  const item = {
    files: [
      {
        name: 'report (3).pdf',
        path: filePath,
        uploadedAt: '2026-12-01T09:33:00.000Z',
        uploadedBy: 'superadmin',
        size: fs.statSync(filePath).size
      }
    ],
    comments: [
      {
        createdAt: '2026-12-01T09:28:00.000Z',
        author: 'kavvou',
        text: 'Εντάξει',
        via: 'app',
        files: []
      }
    ]
  };
  const mail = email.collectPendingMailFiles(item);
  assert.deepEqual(mail.skipped, []);
  assert.equal(mail.attached.length, 1);
  assert.equal(mail.attached[0].filename, 'report (3).pdf');
  assert.equal(mail.attached[0].path, filePath);
  const html = email.buildPendingThreadHtml(item, [], mail);
  assert.match(html, /Συνημμένο: report \(3\)\.pdf/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('νεότερο μήνυμα χωρίς αρχείο δεν ξαναστέλνει παλιό αρχείο', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const filePath = path.join(dir, 'παλιο.pdf');
  fs.writeFileSync(filePath, '%PDF-1.4 παλιο');
  const item = {
    files: [{
      name: 'παλιο.pdf',
      path: filePath,
      uploadedAt: '2026-12-01T09:00:00.000Z',
      uploadedBy: 'superadmin'
    }],
    comments: [{
      createdAt: '2026-12-01T09:40:00.000Z',
      author: 'superadmin',
      text: 'μόνο κείμενο',
      via: 'app',
      files: []
    }]
  };
  const mail = email.collectPendingMailFiles(item);
  assert.equal(mail.attached.length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('πολλά αρχεία που μπήκαν μαζί φεύγουν όλα συνημμένα', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const first = path.join(dir, 'ena.pdf');
  const second = path.join(dir, 'dyo.pdf');
  fs.writeFileSync(first, '%PDF-1.4 ena');
  fs.writeFileSync(second, '%PDF-1.4 dyo');
  const item = {
    files: [
      { id: 'a', name: 'ena.pdf', path: first, uploadedAt: '2026-12-01T09:33:00.100Z', uploadedBy: 'superadmin' },
      { id: 'b', name: 'dyo.pdf', path: second, uploadedAt: '2026-12-01T09:33:00.900Z', uploadedBy: 'superadmin' }
    ],
    comments: []
  };
  const onlyLatest = email.collectPendingMailFiles(item);
  assert.deepEqual(onlyLatest.attached.map((file) => file.filename), ['dyo.pdf']);
  const both = email.collectPendingMailFiles(item, ['a', 'b']);
  assert.deepEqual(both.attached.map((file) => file.filename), ['ena.pdf', 'dyo.pdf']);
  const html = email.buildPendingThreadHtml(item, [], both);
  assert.match(html, /Συνημμένο: ena\.pdf/);
  assert.match(html, /Συνημμένο: dyo\.pdf/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('από το ένατο αρχείο και μετά το email λέει ότι δεν στάλθηκε', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const files = [];
  for (let i = 1; i <= 9; i += 1) {
    const name = `arxeio-${i}.pdf`;
    const filePath = path.join(dir, name);
    fs.writeFileSync(filePath, '%PDF-1.4');
    files.push({
      id: String(i),
      name,
      path: filePath,
      uploadedAt: '2026-12-01T09:33:00.000Z',
      uploadedBy: 'maria'
    });
  }
  const item = { files, comments: [] };
  const mail = email.collectPendingMailFiles(item, files.map((file) => file.id));
  assert.equal(mail.attached.length, 8);
  assert.deepEqual(mail.skipped, ['arxeio-9.pdf']);
  const html = email.buildPendingThreadHtml(item, [], mail);
  assert.match(html, /Δεν χώρεσε: arxeio-9\.pdf/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ο αποστολέας μαθαίνει ποιο αρχείο δεν έφυγε με το email', async () => {
  process.env.ERGOHUB_E2E = '1';
  const e2e = require('../../public/e2eMode.js');
  e2e.takeE2EMailOutbox();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const ok = path.join(dir, 'ena.pdf');
  const bad = path.join(dir, 'setup.exe');
  fs.writeFileSync(ok, '%PDF-1.4');
  fs.writeFileSync(bad, 'MZ');
  const item = {
    title: 'Αρχεία',
    createdBy: 'boss',
    emailNotifications: true,
    participants: ['maria'],
    files: [
      { id: 'a', name: 'ena.pdf', path: ok, uploadedAt: '2026-12-01T09:00:00.000Z', uploadedBy: 'boss' },
      { id: 'b', name: 'setup.exe', path: bad, uploadedAt: '2026-12-01T09:00:01.000Z', uploadedBy: 'boss' }
    ],
    comments: []
  };
  const users = [
    { username: 'boss', fullName: 'Αφεντικό', email: 'boss@example.com' },
    { username: 'maria', fullName: 'Μαρία', email: 'maria@example.com' }
  ];
  const config = { gmail: { user: 'ergohubapp@gmail.com', appPassword: 'abcdefghijklmnop' } };
  const sent = await email.sendPendingNoticeEmail(item, users, config, {
    kind: 'activity',
    actorUsername: 'boss',
    excludeUsernames: ['boss'],
    fileIds: ['a', 'b']
  });
  assert.equal(sent.success, true);
  assert.deepEqual(sent.skippedFiles, ['setup.exe']);
  assert.deepEqual(email.emailResultForClient(sent).skippedFiles, ['setup.exe']);
  const html = e2e.takeE2EMailOutbox()[0].html;
  assert.match(html, /Συνημμένο: ena\.pdf/);
  assert.match(html, /Δεν εστάλη: setup\.exe/);
  delete process.env.ERGOHUB_E2E;
  fs.rmSync(dir, { recursive: true, force: true });
});

test('το email της εκκρεμότητας πάει και στον εξωτερικό παραλήπτη', async () => {
  process.env.ERGOHUB_E2E = '1';
  const e2e = require('../../public/e2eMode.js');
  e2e.takeE2EMailOutbox();
  const item = {
    title: 'Τιμολόγιο',
    createdBy: 'boss',
    emailNotifications: true,
    participants: ['maria'],
    externalRecipients: [{ name: 'Λογιστήριο', email: 'logistirio@dimos.gr' }],
    mailToken: 'abc123'
  };
  const users = [
    { username: 'boss', fullName: 'Αφεντικό', email: 'boss@example.com' },
    { username: 'maria', fullName: 'Μαρία', email: 'maria@example.com' }
  ];
  const config = { gmail: { user: 'ergohubapp@gmail.com', appPassword: 'abcdefghijklmnop' } };
  const sent = await email.sendPendingNoticeEmail(item, users, config, { kind: 'created' });
  assert.equal(sent.success, true);
  const createdTo = e2e.takeE2EMailOutbox().map((row) => row.to).sort();
  assert.deepEqual(createdTo, ['logistirio@dimos.gr', 'maria@example.com']);
  const onlyNewUser = await email.sendPendingNoticeEmail(item, users, config, {
    kind: 'created',
    onlyUsernames: ['maria'],
    onlyExternalEmails: []
  });
  assert.equal(onlyNewUser.success, true);
  assert.deepEqual(e2e.takeE2EMailOutbox().map((row) => row.to), ['maria@example.com']);
  const echoed = await email.sendPendingNoticeEmail(item, users, config, {
    kind: 'activity',
    actorLabel: 'Λογιστήριο',
    excludeEmails: ['logistirio@dimos.gr']
  });
  assert.equal(echoed.success, true);
  const echoedTo = e2e.takeE2EMailOutbox();
  assert.deepEqual(echoedTo.map((row) => row.to), ['maria@example.com']);
  assert.match(echoedTo[0].html, /Λογιστήριο/);
  delete process.env.ERGOHUB_E2E;
});

test('το σημάδι παράδοσης ξεχωρίζει την πλήρη αποστολή', () => {
  assert.equal(email.mailReceiptFromSend({ skipped: true, reason: 'όχι' }), null);
  assert.equal(email.mailReceiptFromSend({ success: false, error: 'όχι' }).status, 'failed');
  assert.equal(email.mailReceiptFromSend({
    success: true,
    sentTo: ['a@dimos.gr'],
    errors: [{ to: 'b@dimos.gr', error: 'όχι' }]
  }).status, 'partial');
  assert.equal(email.mailReceiptFromSend({
    success: true,
    sentTo: ['a@dimos.gr'],
    errors: []
  }).status, 'delivered');
});

test('όποιος γράφει δεν παίρνει πίσω το μήνυμα από τον εξωτερικό κατάλογο', async () => {
  process.env.ERGOHUB_E2E = '1';
  const e2e = require('../../public/e2eMode.js');
  e2e.takeE2EMailOutbox();
  const item = {
    title: 'Τιμολόγιο',
    createdBy: 'boss',
    emailNotifications: true,
    participants: ['maria'],
    externalRecipients: [
      { name: 'Αφεντικό έξω', email: 'boss@example.com' },
      { name: 'Λογιστήριο', email: 'logistirio@dimos.gr' }
    ],
    mailToken: 'abc123'
  };
  const users = [
    { username: 'boss', fullName: 'Αφεντικό', email: 'boss@example.com' },
    { username: 'maria', fullName: 'Μαρία', email: 'maria@example.com' }
  ];
  const config = { gmail: { user: 'ergohubapp@gmail.com', appPassword: 'abcdefghijklmnop' } };
  const sent = await email.sendPendingNoticeEmail(item, users, config, {
    kind: 'activity',
    actorUsername: 'boss',
    excludeUsernames: ['boss']
  });
  assert.equal(sent.success, true);
  const to = e2e.takeE2EMailOutbox().map((row) => row.to).sort();
  assert.deepEqual(to, ['logistirio@dimos.gr', 'maria@example.com']);
  delete process.env.ERGOHUB_E2E;
});

test('μήνυμα και αρχείο συμμετέχοντα φτάνουν στους υπόλοιπους και στο email', async () => {
  process.env.ERGOHUB_E2E = '1';
  const e2e = require('../../public/e2eMode.js');
  const { createPendingItemsService } = require('../../public/pendingItemsService.js');
  e2e.takeE2EMailOutbox();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-share-'));
  const users = [
    { username: 'boss', role: 'ADMIN', fullName: 'Αφεντικό', active: true, approved: true, email: 'boss@example.com' },
    { username: 'maria', role: 'ENGINEER', fullName: 'Μαρία', active: true, approved: true, email: 'maria@example.com' },
    { username: 'nikos', role: 'ENGINEER', fullName: 'Νίκος', active: true, approved: true, email: 'nikos@example.com' },
    { username: 'guest', role: 'USER', fullName: 'Επισκέπτης', active: true, approved: true, email: 'guest@example.com' }
  ];
  const svc = createPendingItemsService({ dataDir, loadUsers: () => users });
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: {
      title: 'Πρακτικό',
      participants: ['maria', 'nikos'],
      externalRecipients: [],
      emailNotifications: false
    }
  });
  assert.equal(created.success, true);
  const comment = svc.addComment({
    actingUsername: 'maria',
    itemId: created.item.id,
    text: 'Το κρατάω εγώ'
  });
  assert.equal(comment.success, true);
  const source = path.join(dataDir, 'σχέδιο.pdf');
  fs.writeFileSync(source, '%PDF-1.4 δοκιμή');
  const added = svc.addFiles({
    actingUsername: 'maria',
    itemId: created.item.id,
    newFiles: [{ filePath: source, fileName: 'σχέδιο.pdf' }]
  });
  assert.equal(added.success, true);
  const seenByBoss = svc.listItems('boss').items.find((item) => item.id === created.item.id);
  const seenByNikos = svc.listItems('nikos').items.find((item) => item.id === created.item.id);
  assert.equal(seenByBoss.comments[0].text, 'Το κρατάω εγώ');
  assert.equal(seenByBoss.comments[0].authorName, 'Μαρία');
  assert.equal(seenByNikos.files[0].name, 'σχέδιο.pdf');
  assert.equal(svc.listItems('guest').items.some((item) => item.id === created.item.id), false);
  const raw = svc.readItem(created.item.id);
  raw.emailNotifications = true;
  raw.externalRecipients = [{ name: 'Λογιστήριο', email: 'logistirio@dimos.gr' }];
  const config = { gmail: { user: 'ergohubapp@gmail.com', appPassword: 'abcdefghijklmnop' } };
  const mailedText = await email.sendPendingNoticeEmail(raw, users, config, {
    kind: 'activity',
    actorUsername: 'maria',
    excludeUsernames: ['maria'],
    commentId: comment.commentId
  });
  assert.equal(mailedText.success, true);
  const textMail = e2e.takeE2EMailOutbox();
  assert.deepEqual(textMail.map((row) => row.to).sort(), [
    'boss@example.com',
    'logistirio@dimos.gr',
    'nikos@example.com'
  ]);
  assert.match(textMail[0].html, /Το κρατάω εγώ/);
  const fileIds = raw.files.map((file) => file.id);
  const packed = email.collectPendingMailFiles(raw, fileIds);
  assert.deepEqual(packed.skipped, []);
  assert.equal(packed.attached.length, 1);
  assert.equal(packed.attached[0].filename, 'σχέδιο.pdf');
  const mailedFile = await email.sendPendingNoticeEmail(raw, users, config, {
    kind: 'activity',
    actorUsername: 'maria',
    excludeUsernames: ['maria'],
    fileIds
  });
  assert.equal(mailedFile.success, true);
  const fileMail = e2e.takeE2EMailOutbox();
  assert.deepEqual(fileMail.map((row) => row.to).sort(), [
    'boss@example.com',
    'logistirio@dimos.gr',
    'nikos@example.com'
  ]);
  assert.match(fileMail[0].html, /Συνημμένο: σχέδιο\.pdf/);
  const dataPath = path.join(dataDir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', created.item.id, 'data.json');
  const disk = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  disk.files[0].path = path.join('D:\\άλλος υπολογιστής', 'σχέδιο.pdf');
  fs.writeFileSync(dataPath, JSON.stringify(disk));
  const opened = svc.resolveFile('nikos', created.item.id, disk.files[0].id);
  assert.equal(opened.success, true);
  assert.equal(fs.readFileSync(opened.filePath, 'utf8'), '%PDF-1.4 δοκιμή');
  delete process.env.ERGOHUB_E2E;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('νέος συμμετέχων παίρνει συνημμένα τα αρχεία της συνομιλίας', async () => {
  process.env.ERGOHUB_E2E = '1';
  const e2e = require('../../public/e2eMode.js');
  e2e.takeE2EMailOutbox();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-invite-'));
  const older = path.join(dir, 'παλιο.pdf');
  const newer = path.join(dir, 'νεο.pdf');
  fs.writeFileSync(older, '%PDF-1.4 παλιο');
  fs.writeFileSync(newer, '%PDF-1.4 νεο');
  const item = {
    title: 'Συνομιλία',
    createdBy: 'boss',
    emailNotifications: true,
    participants: ['maria', 'nikos'],
    files: [
      { id: 'old', name: 'παλιο.pdf', path: older, uploadedAt: '2026-12-01T09:00:00.000Z', uploadedBy: 'boss' },
      { id: 'new', name: 'νεο.pdf', path: newer, uploadedAt: '2026-12-02T09:00:00.000Z', uploadedBy: 'maria' }
    ],
    comments: [{
      createdAt: '2026-12-01T10:00:00.000Z',
      author: 'maria',
      text: 'Το είδα',
      via: 'app',
      files: []
    }]
  };
  const users = [
    { username: 'boss', fullName: 'Αφεντικό', email: 'boss@example.com' },
    { username: 'maria', fullName: 'Μαρία', email: 'maria@example.com' },
    { username: 'nikos', fullName: 'Νίκος', email: 'nikos@example.com' }
  ];
  const config = { gmail: { user: 'ergohubapp@gmail.com', appPassword: 'abcdefghijklmnop' } };
  const sent = await email.sendPendingNoticeEmail(item, users, config, {
    kind: 'added',
    onlyUsernames: ['nikos']
  });
  assert.equal(sent.success, true);
  assert.deepEqual(sent.skippedFiles, []);
  const out = e2e.takeE2EMailOutbox();
  assert.deepEqual(out.map((row) => row.to), ['nikos@example.com']);
  assert.deepEqual(out[0].attachments, ['νεο.pdf', 'παλιο.pdf']);
  assert.match(out[0].html, /Το είδα/);
  assert.match(out[0].html, /Συνημμένο: νεο\.pdf/);
  assert.match(out[0].html, /Συνημμένο: παλιο\.pdf/);
  assert.doesNotMatch(out[0].html, /Δεν χώρεσαν σε αυτό το email/);
  delete process.env.ERGOHUB_E2E;
  fs.rmSync(dir, { recursive: true, force: true });
});

test('αν η συνομιλία δεν χωράει στο email, φεύγουν τα νεότερα και τα υπόλοιπα μένουν στην εφαρμογή', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-cap-'));
  const files = [];
  for (let i = 1; i <= 3; i += 1) {
    const name = `arxeio-${i}.pdf`;
    const filePath = path.join(dir, name);
    fs.writeFileSync(filePath, 'x'.repeat(20));
    files.push({
      id: String(i),
      name,
      path: filePath,
      uploadedAt: `2026-12-0${i}T09:00:00.000Z`,
      uploadedBy: 'boss'
    });
  }
  const item = { files, comments: [] };
  const mail = email.collectPendingMailFiles(item, null, { scope: 'conversation', maxTotalBytes: 45 });
  assert.deepEqual(mail.attached.map((file) => file.filename), ['arxeio-3.pdf', 'arxeio-2.pdf']);
  assert.deepEqual(mail.skipped, ['arxeio-1.pdf']);
  const html = email.buildPendingThreadHtml(item, [], mail);
  assert.match(html, /Συνημμένο: arxeio-3\.pdf/);
  assert.match(html, /Δεν χώρεσε: arxeio-1\.pdf/);
  const letter = email.buildPendingEmailHtml({
    appName: 'ERGOHUB',
    item: { title: 'Συνομιλία', createdBy: 'boss', files, comments: [] },
    allUsers: [],
    actor: 'boss',
    kind: 'created',
    fileMail: mail
  });
  assert.deepEqual(mail.overflow, ['arxeio-1.pdf']);
  assert.match(letter, /Δεν χώρεσαν σε αυτό το email τα παρακάτω αρχεία/);
  assert.match(letter, /<li[^>]*>arxeio-1\.pdf<\/li>/);
  assert.doesNotMatch(letter, /<li[^>]*>arxeio-3\.pdf<\/li>/);
  assert.match(letter, /Αν έχεις την εφαρμογή, άνοιξέ την και δες αυτή την εκκρεμότητα/);
  assert.match(letter, /Αν δεν έχεις πρόσβαση στην εφαρμογή, ζήτησέ τα από τον συνάδελφο που σε πρόσθεσε/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('αρχείο που ανέβηκε από άλλον υπολογιστή μπαίνει στο email του νέου συμμετέχοντα', async () => {
  process.env.ERGOHUB_E2E = '1';
  const e2e = require('../../public/e2eMode.js');
  const { createPendingItemsService } = require('../../public/pendingItemsService.js');
  e2e.takeE2EMailOutbox();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-other-pc-'));
  const users = [
    { username: 'boss', role: 'ADMIN', fullName: 'Αφεντικό', active: true, approved: true, email: 'boss@example.com' },
    { username: 'nikos', role: 'ENGINEER', fullName: 'Νίκος', active: true, approved: true, email: 'nikos@example.com' }
  ];
  const svc = createPendingItemsService({ dataDir, loadUsers: () => users });
  const created = svc.createItem({
    actingUsername: 'boss',
    payload: { title: 'Από άλλον υπολογιστή', participants: [], emailNotifications: false }
  });
  const source = path.join(dataDir, 'σχέδιο.pdf');
  fs.writeFileSync(source, '%PDF-1.4 δοκιμή');
  const added = svc.addFiles({
    actingUsername: 'boss',
    itemId: created.item.id,
    newFiles: [{ filePath: source, fileName: 'σχέδιο.pdf' }]
  });
  assert.equal(added.success, true);
  const dataPath = path.join(dataDir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', created.item.id, 'data.json');
  const disk = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  disk.emailNotifications = true;
  disk.participants = ['nikos'];
  disk.files[0].path = path.join('D:\\άλλος υπολογιστής', 'σχέδιο.pdf');
  fs.writeFileSync(dataPath, JSON.stringify(disk));
  const raw = svc.readItem(created.item.id);
  const blind = email.collectPendingMailFiles(raw, null, { scope: 'conversation' });
  assert.deepEqual(blind.attached, []);
  const local = svc.localizeItemFiles(raw);
  const config = { gmail: { user: 'ergohubapp@gmail.com', appPassword: 'abcdefghijklmnop' } };
  const sent = await email.sendPendingNoticeEmail(local, users, config, {
    kind: 'added',
    onlyUsernames: ['nikos']
  });
  assert.equal(sent.success, true);
  assert.deepEqual(sent.skippedFiles, []);
  const out = e2e.takeE2EMailOutbox();
  assert.deepEqual(out[0].attachments, ['σχέδιο.pdf']);
  assert.match(out[0].html, /Συνημμένο: σχέδιο\.pdf/);
  delete process.env.ERGOHUB_E2E;
  fs.rmSync(dataDir, { recursive: true, force: true });
});
