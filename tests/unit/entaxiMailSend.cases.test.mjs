import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.ERGOHUB_E2E = '1';

const { sendEntaxiMail } = await import('../../public/entaxiMailSend.js');
const { takeE2EMailOutbox } = await import('../../public/e2eMode.js');

const nikos = { username: 'nikos', fullName: 'Νίκος Παπαδόπουλος', email: 'nikos@dimos.gr', active: true, approved: true };
const maria = { username: 'maria', fullName: 'Μαρία Λαμπράκη', email: 'maria@dimos.gr', active: true, approved: true };
const users = [nikos, maria, { username: 'xoris', fullName: 'Χωρίς Email', email: '', active: true, approved: true }];

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ergohub-mail-'));
  const entaxisDir = path.join(root, 'entaxeis');
  const id = 'ent-1';
  const base = path.join(entaxisDir, id);
  fs.mkdirSync(path.join(base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), { recursive: true });
  ['ΤΡΟΠ_1', 'ΤΡΟΠ_2', 'ΤΡΟΠ_3'].forEach((name) => {
    fs.mkdirSync(path.join(base, 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ', name), { recursive: true });
  });
  return { root, entaxisDir, id, base };
}

function put(dir, name) {
  fs.writeFileSync(path.join(dir, name), name);
}

function store(base, data) {
  fs.writeFileSync(path.join(base, 'data.json'), JSON.stringify(data));
}

async function deliver(ctx, entaxi, extra = {}) {
  takeE2EMailOutbox();
  store(ctx.base, entaxi);
  const result = await sendEntaxiMail({
    dataDir: ctx.root,
    entaxisDir: ctx.entaxisDir,
    emailConfig: {},
    entaxi,
    users,
    recordedBy: extra.recordedBy || nikos,
    prosklisiTitle: 'Πρόσκληση σχολείων',
    reportBuffer: Buffer.from('%PDF'),
    recipient: { kind: 'email', email: 'paralavwn@example.com' },
    setAsDefault: false,
    actor: maria,
    ...extra,
    changeText: Object.prototype.hasOwnProperty.call(extra, 'changeText')
      ? extra.changeText
      : (extra.modification ? 'Αυξάνεται ο προϋπολογισμός της γέφυρας.' : '')
  });
  const mail = takeE2EMailOutbox()[0];
  return { result, mail };
}

test('νέα ένταξη: φεύγουν μόνο οι αποφάσεις της, όχι αρχείο αποδοχής', async () => {
  const ctx = workspace();
  const folder = path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ');
  put(folder, 'απόφαση.pdf');
  put(folder, 'συμπλήρωμα.docx');
  put(folder, 'έγκριση.pdf');
  const entaxi = {
    entaxiId: ctx.id,
    subject: 'Γέφυρα',
    initialAmount: '100.000,00',
    documentDate: '2026-12-01',
    entaxiPDFs: ['απόφαση.pdf', 'συμπλήρωμα.docx'],
    approvalPDFs: ['έγκριση.pdf'],
    comments: 'εσωτερική σημείωση',
    recordedBy: { username: 'nikos', fullName: 'Νίκος Παπαδόπουλος' }
  };
  const { result, mail } = await deliver(ctx, entaxi);
  assert.equal(result.success, true);
  assert.deepEqual(result.attached, ['απόφαση.pdf', 'συμπλήρωμα.docx', 'Αναφορά ένταξης.pdf']);
  assert.equal(mail.replyTo, 'nikos@dimos.gr');
  assert.match(mail.subject, /Νέα ένταξη/);
  assert.equal(mail.html.includes('εσωτερική σημείωση'), false);
  assert.equal(mail.html.includes('έγκριση.pdf'), false);
  assert.equal(mail.html.includes('Τροποποίηση'), false);
});

test('αν λείπει μία από τις δύο αποφάσεις, το email το κατονομάζει', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'απόφαση.pdf');
  const entaxi = {
    entaxiId: ctx.id,
    subject: 'Γέφυρα',
    initialAmount: '100.000,00',
    entaxiPDFs: ['απόφαση.pdf', 'λείπει.pdf']
  };
  const { result, mail } = await deliver(ctx, entaxi);
  assert.deepEqual(result.attached, ['απόφαση.pdf', 'Αναφορά ένταξης.pdf']);
  assert.match(mail.html, /Δεν επισυνάφθηκε: λείπει\.pdf/);
  assert.equal(mail.html.includes('δεν ήταν διαθέσιμη ως αρχείο'), false);
});

test('παλιά μεμονωμένη απόφαση επισυνάπτεται', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'παλιά.pdf');
  const entaxi = { entaxiId: ctx.id, subject: 'Γέφυρα', initialAmount: '10.000,00', entaxiPDFs: [], entaxiPDF: 'παλιά.pdf' };
  const { result } = await deliver(ctx, entaxi);
  assert.deepEqual(result.attached, ['παλιά.pdf', 'Αναφορά ένταξης.pdf']);
});

test('τροποποίηση μετά από παλαιότερη: σωστό ποσό, μόνο το νέο αρχείο, απάντηση σε όποιον την κατέγραψε', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'απόφαση.pdf');
  put(path.join(ctx.base, 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ', 'ΤΡΟΠ_1'), 'παλιά-τροπ.pdf');
  put(path.join(ctx.base, 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ', 'ΤΡΟΠ_3'), 'νέα-τροπ.pdf');
  put(path.join(ctx.base, 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ', 'ΤΡΟΠ_3'), 'έγκριση.pdf');
  const fresh = {
    modificationId: 'mod-new',
    date: '2026-12-02',
    changeAmount: true,
    amount: '90.000,00',
    comments: 'μυστικό σχόλιο',
    modificationPDF: 'νέα-τροπ.pdf',
    approvalPDF: 'έγκριση.pdf',
    filesDirName: 'ΤΡΟΠ_3',
    recordedBy: { username: 'maria', fullName: 'Μαρία Λαμπράκη' }
  };
  const entaxi = {
    entaxiId: ctx.id,
    subject: 'Γέφυρα',
    initialAmount: '100.000,00',
    projectTitle: '',
    linkedProjects: [{ projectId: 'p1', projectTitle: 'Οδός Αρχανών' }],
    entaxiPDFs: ['απόφαση.pdf'],
    recordedBy: { username: 'nikos', fullName: 'Νίκος Παπαδόπουλος' },
    modifications: [
      { modificationId: 'mod-old', changeAmount: true, amount: '120.000,00', modificationPDF: 'παλιά-τροπ.pdf', filesDirName: 'ΤΡΟΠ_1' },
      fresh
    ]
  };
  const { result, mail } = await deliver(ctx, entaxi, { modification: fresh, recordedBy: maria });
  assert.equal(result.success, true);
  assert.deepEqual(result.attached, ['απόφαση.pdf', 'νέα-τροπ.pdf', 'Αναφορά ένταξης.pdf']);
  assert.equal(result.dispatch.kind, 'modification');
  assert.equal(mail.replyTo, 'maria@dimos.gr');
  assert.match(mail.subject, /Τροποποίηση ένταξης/);
  assert.match(mail.html, /Τι αλλάζει/);
  assert.match(mail.html, /Αυξάνεται ο προϋπολογισμός της γέφυρας/);
  assert.match(mail.html, /Αρχικό ποσό/);
  assert.match(mail.html, /100\.000,00 €/);
  assert.match(mail.html, /Τρέχον ποσό/);
  assert.match(mail.html, /Ποσό πριν/);
  assert.match(mail.html, /120\.000,00 €/);
  assert.match(mail.html, /Νέο ποσό/);
  assert.match(mail.html, /90\.000,00 €/);
  assert.match(mail.html, /Οδός Αρχανών/);
  assert.equal(mail.html.includes('μυστικό σχόλιο'), false);
  assert.equal(mail.html.includes('παλιά-τροπ.pdf'), false);
  assert.equal(mail.html.includes('έγκριση.pdf'), false);
});

test('τροποποίηση χωρίς αλλαγή ποσού δείχνει το τρέχον σύνολο των προηγούμενων', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'απόφαση.pdf');
  put(path.join(ctx.base, 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ', 'ΤΡΟΠ_2'), 'προθεσμία.pdf');
  const fresh = {
    modificationId: 'mod-date',
    date: '2026-12-03',
    changeAmount: false,
    amount: '',
    endDate: '2027-06-30',
    modificationPDF: 'προθεσμία.pdf',
    filesDirName: 'ΤΡΟΠ_2'
  };
  const entaxi = {
    entaxiId: ctx.id,
    subject: 'Γέφυρα',
    initialAmount: '100.000,00',
    entaxiPDFs: ['απόφαση.pdf'],
    modifications: [
      { modificationId: 'mod-old', changeAmount: true, amount: '120.000,00', filesDirName: 'ΤΡΟΠ_1', modificationPDF: 'παλιά.pdf' },
      fresh
    ]
  };
  const { result, mail } = await deliver(ctx, entaxi, { modification: fresh, recordedBy: maria });
  assert.deepEqual(result.attached, ['απόφαση.pdf', 'προθεσμία.pdf', 'Αναφορά ένταξης.pdf']);
  assert.match(mail.html, /Τρέχον ποσό/);
  assert.match(mail.html, /120\.000,00 €/);
  assert.match(mail.html, /30\/06\/2027/);
  assert.equal(mail.html.includes('Νέο ποσό'), false);
});

test('ίδιο όνομα αρχείου δεν σκεπάζει την απόφαση της ένταξης', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'απόφαση.pdf');
  put(path.join(ctx.base, 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ', 'ΤΡΟΠ_1'), 'απόφαση.pdf');
  const fresh = {
    modificationId: 'mod-same',
    date: '2026-12-04',
    changeAmount: false,
    modificationPDF: 'απόφαση.pdf',
    filesDirName: 'ΤΡΟΠ_1'
  };
  const entaxi = {
    entaxiId: ctx.id,
    subject: 'Γέφυρα',
    initialAmount: '50.000,00',
    entaxiPDFs: ['απόφαση.pdf'],
    modifications: [fresh]
  };
  const { result } = await deliver(ctx, entaxi, { modification: fresh, recordedBy: maria });
  assert.deepEqual(result.attached, ['απόφαση.pdf', 'Τροποποίηση - απόφαση.pdf', 'Αναφορά ένταξης.pdf']);
});

test('τροποποίηση χωρίς το κείμενο της αλλαγής δεν φεύγει', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'απόφαση.pdf');
  const fresh = {
    modificationId: 'mod-empty',
    date: '2026-12-05',
    changeAmount: false,
    modificationPDF: 'απόφαση.pdf',
    filesDirName: 'ΤΡΟΠ_1'
  };
  const entaxi = {
    entaxiId: ctx.id,
    subject: 'Γέφυρα',
    initialAmount: '10.000,00',
    entaxiPDFs: ['απόφαση.pdf'],
    modifications: [fresh]
  };
  const { result, mail } = await deliver(ctx, entaxi, { modification: fresh, recordedBy: maria, changeText: '   ' });
  assert.equal(result.success, false);
  assert.match(result.error, /τι αλλάζει/);
  assert.equal(mail, undefined);
});

test('αποστολή της ένταξης δεν παίρνει μαζί της αρχεία τροποποιήσεων', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'απόφαση.pdf');
  put(path.join(ctx.base, 'ΤΡΟΠΟΠΟΙΗΣΕΙΣ', 'ΤΡΟΠ_1'), 'τροπ.pdf');
  const entaxi = {
    entaxiId: ctx.id,
    subject: 'Γέφυρα',
    initialAmount: '100.000,00',
    entaxiPDFs: ['απόφαση.pdf'],
    modifications: [{ modificationId: 'mod-old', modificationPDF: 'τροπ.pdf', filesDirName: 'ΤΡΟΠ_1', changeAmount: true, amount: '120.000,00' }]
  };
  const { result, mail } = await deliver(ctx, entaxi);
  assert.deepEqual(result.attached, ['απόφαση.pdf', 'Αναφορά ένταξης.pdf']);
  assert.match(mail.subject, /Νέα ένταξη/);
  assert.equal(mail.html.includes('Τρέχον ποσό'), false);
});

test('πολύ μεγάλο αρχείο δεν φεύγει και δεν γράφεται ως σταλμένο', async () => {
  const ctx = workspace();
  const big = path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ', 'μεγάλο.pdf');
  fs.writeFileSync(big, Buffer.alloc(1));
  fs.truncateSync(big, 21 * 1024 * 1024);
  const entaxi = { entaxiId: ctx.id, subject: 'Γέφυρα', initialAmount: '1,00', entaxiPDFs: ['μεγάλο.pdf'] };
  const { result, mail } = await deliver(ctx, entaxi);
  assert.equal(result.success, false);
  assert.match(result.error, /πολλά για ένα email/);
  assert.equal(mail, undefined);
  const saved = JSON.parse(fs.readFileSync(path.join(ctx.base, 'data.json'), 'utf8'));
  assert.equal(saved.mailDispatches, undefined);
});

test('χωρίς email σε όποιον κατέγραψε, δεν φεύγει τίποτα', async () => {
  const ctx = workspace();
  put(path.join(ctx.base, 'ΑΡΧΕΙΑ_ΕΝΤΑΞΗΣ'), 'απόφαση.pdf');
  const entaxi = { entaxiId: ctx.id, subject: 'Γέφυρα', initialAmount: '1,00', entaxiPDFs: ['απόφαση.pdf'] };
  const { result, mail } = await deliver(ctx, entaxi, { recordedBy: users[2] });
  assert.equal(result.success, false);
  assert.match(result.error, /δεν έχει email/);
  assert.equal(mail, undefined);
});

test('όνομα αρχείου που δείχνει έξω από τον φάκελο δεν διαβάζεται', async () => {
  const ctx = workspace();
  fs.writeFileSync(path.join(ctx.root, 'secret.pdf'), 'secret');
  const entaxi = { entaxiId: ctx.id, subject: 'Γέφυρα', initialAmount: '1,00', entaxiPDFs: ['..\\secret.pdf'] };
  const { result, mail } = await deliver(ctx, entaxi);
  assert.deepEqual(result.attached, ['Αναφορά ένταξης.pdf']);
  assert.equal(mail.html.includes('secret'), false);
  assert.equal(fs.readFileSync(path.join(ctx.root, 'secret.pdf'), 'utf8'), 'secret');
});
