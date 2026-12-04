import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createWriteStream,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  statSync,
  rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const bk = require('../../app/core/backupCatalog.js');
const apply = require('../../public/backupRestoreApply.js');
const archiver = require('archiver');
const yauzl = require('yauzl');

const PROJECT_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const SUB_ID = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff';

const SECTORS = [
  'ΠΡΟΣΚΛΗΣΕΙΣ',
  'entaxeis',
  'EGKRISEIS_DIATHESIS_PISTOSIS',
  'ΜΕΛΕΤΕΣ',
  'ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ',
  'ΕΠΙΧΕΙΡΗΣΙΑΚΟ_ΠΡΟΓΡΑΜΜΑ',
  'ΑΠΟΛΟΓΙΣΜΟΣ',
  'ANATHESEIS_ERGASION',
  'config',
  'ΣΗΜΕΙΩΣΕΙΣ',
  'ektelestea_erga',
  'ΜΗΤΡΩΟ ΑΝΑΔΟΧΩΝ',
  'ΗΜΕΡΟΛΟΓΙΟ ΕΡΓΟΤΑΞΙΟΥ',
  'DOCUMENT_TEMPLATES',
  'ΕΚΚΡΕΜΟΤΗΤΕΣ',
  'ΝΕΑ_ΥΠΗΡΕΣΙΑ',
];

function makeDir(prefix = 'ergohub-rt-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

function walkFiles(root, relative = '') {
  const here = relative ? join(root, relative) : root;
  const out = [];
  for (const name of readdirSync(here)) {
    const rel = relative ? `${relative}/${name}` : name;
    const full = join(here, name);
    if (statSync(full).isDirectory()) out.push(...walkFiles(root, rel));
    else out.push(rel.replace(/\\/g, '/'));
  }
  return out.sort();
}

function seedLiveApp(dir) {
  writeFileSync(join(dir, 'users.json'), JSON.stringify({ name: 'Νίκος', role: 'SUPERADMIN' }));
  writeFileSync(join(dir, 'audit_log.json'), JSON.stringify({ logs: [{ id: 1 }] }));
  writeFileSync(join(dir, 'funding_options.json'), JSON.stringify({ items: ['ΕΣΠΑ'] }));
  SECTORS.forEach((name) => {
    mkdirSync(join(dir, name), { recursive: true });
  });
  writeFileSync(join(dir, 'ΠΡΟΣΚΛΗΣΕΙΣ', 'psk.json'), '{"id":"psk-1"}');
  mkdirSync(join(dir, 'ΠΡΟΣΚΛΗΣΕΙΣ', 'psk-1', 'ΑΡΧΕΙΑ'), { recursive: true });
  writeFileSync(join(dir, 'ΠΡΟΣΚΛΗΣΕΙΣ', 'psk-1', 'ΑΡΧΕΙΑ', 'πρόσκληση.pdf'), 'psk-pdf');
  writeFileSync(join(dir, 'entaxeis', 'ent.json'), '{"id":"ent-1"}');
  writeFileSync(join(dir, 'EGKRISEIS_DIATHESIS_PISTOSIS', 'egk.json'), '{"id":"egk-1"}');
  writeFileSync(join(dir, 'ΜΕΛΕΤΕΣ', 'meleti.json'), '{"id":"mlt-1"}');
  mkdirSync(join(dir, 'ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ', 'prop-1', 'files', 'group-a'), { recursive: true });
  writeFileSync(join(dir, 'ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ', 'prop-1', 'data.json'), '{"id":"prop-1"}');
  writeFileSync(join(dir, 'ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ', 'prop-1', 'files', 'group-a', 'άδεια.pdf'), 'pdf-bytes');
  writeFileSync(join(dir, 'ΕΠΙΧΕΙΡΗΣΙΑΚΟ_ΠΡΟΓΡΑΜΜΑ', 'ep.json'), '{"id":"ep-1"}');
  writeFileSync(join(dir, 'ΑΠΟΛΟΓΙΣΜΟΣ', 'period.json'), '{"year":2026}');
  mkdirSync(join(dir, 'ΑΠΟΛΟΓΙΣΜΟΣ', 'media'), { recursive: true });
  writeFileSync(join(dir, 'ΑΠΟΛΟΓΙΣΜΟΣ', 'media', 'slide.jpg'), 'img');
  writeFileSync(join(dir, 'ANATHESEIS_ERGASION', 'task.json'), '{"id":"t-1"}');
  writeFileSync(join(dir, 'config', 'calendar.json'), '{"alerts":true}');
  writeFileSync(join(dir, 'config', 'email-config.json'), '{"host":"smtp"}');
  writeFileSync(join(dir, 'config', 'municipal-units.json'), '{"units":["Κέντρο"]}');
  writeFileSync(join(dir, 'config', 'orimanthi-config.json'), '{"pendingTemplates":true}');
  const pendingId = '11111111-2222-4333-8444-555555555555';
  mkdirSync(join(dir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', pendingId, 'ARXEIA'), { recursive: true });
  writeFileSync(join(dir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', 'index.json'), JSON.stringify({ items: [{ id: pendingId, title: 'Άδεια' }] }));
  writeFileSync(join(dir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', pendingId, 'data.json'), '{"title":"Άδεια","note":"εκκρεμεί"}');
  writeFileSync(join(dir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', pendingId, 'ARXEIA', 'συνημμένο.pdf'), 'pending-file');
  writeFileSync(join(dir, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', '.write.lock'), 'lock');
  writeFileSync(join(dir, 'ΝΕΑ_ΥΠΗΡΕΣΙΑ', 'kartela.json'), '{"ok":true}');
  writeFileSync(join(dir, 'ΣΗΜΕΙΩΣΕΙΣ', 'note.txt'), 'σημείωση');
  mkdirSync(join(dir, 'ΜΗΤΡΩΟ ΑΝΑΔΟΧΩΝ', 'c-1', 'files'), { recursive: true });
  writeFileSync(join(dir, 'ΜΗΤΡΩΟ ΑΝΑΔΟΧΩΝ', 'c-1', 'data.json'), '{"id":"c-1"}');
  writeFileSync(join(dir, 'ΜΗΤΡΩΟ ΑΝΑΔΟΧΩΝ', 'c-1', 'files', 'εγγύηση.pdf'), 'guarantee');
  mkdirSync(join(dir, 'ΗΜΕΡΟΛΟΓΙΟ ΕΡΓΟΤΑΞΙΟΥ', 'd-1', 'ΦΩΤΟΓΡΑΦΙΕΣ'), { recursive: true });
  writeFileSync(join(dir, 'ΗΜΕΡΟΛΟΓΙΟ ΕΡΓΟΤΑΞΙΟΥ', 'd-1', 'data.json'), '{"id":"d-1"}');
  writeFileSync(join(dir, 'ΗΜΕΡΟΛΟΓΙΟ ΕΡΓΟΤΑΞΙΟΥ', 'd-1', 'ΦΩΤΟΓΡΑΦΙΕΣ', 'φωτο.jpg'), 'photo');
  writeFileSync(join(dir, 'DOCUMENT_TEMPLATES', 'tmpl.docx'), 'docx');
  mkdirSync(join(dir, PROJECT_ID, SUB_ID, 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ'), { recursive: true });
  writeFileSync(join(dir, PROJECT_ID, SUB_ID, 'data.json'), '{"title":"Γέφυρα","newField":"νέο"}');
  writeFileSync(join(dir, PROJECT_ID, SUB_ID, 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ', 'σύμβαση.txt'), 'περιεχόμενο-σύμβασης');

  mkdirSync(join(dir, 'backups'));
  writeFileSync(join(dir, 'backups', 'keep.zip'), 'ΜΗ-ΜΠΕΙ');
  mkdirSync(join(dir, 'locks'));
  writeFileSync(join(dir, 'locks', 'x.lock'), 'lock');
  writeFileSync(join(dir, 'users.json.bak'), '{"old":true}');
  writeFileSync(join(dir, 'app-config.json'), '{"setupCompleted":true}');
  writeFileSync(join(dir, 'backup_location.json'), '{"location":"X:\\\\out"}');
}

function listLiveDataNames(dir) {
  return readdirSync(dir).filter((name) => !bk.isSkippedBackupEntry(name) && name !== 'backups');
}

function collectEntries(dir, names) {
  return names.map((name) => {
    const full = join(dir, name);
    return {
      path: full,
      relativePath: name,
      type: statSync(full).isDirectory() ? 'dir' : 'file',
    };
  });
}

async function packLikeProduction(dir, zipPath, { omit = [] } = {}) {
  const selected = listLiveDataNames(dir).filter((n) => !omit.includes(n));
  const entries = collectEntries(dir, selected);
  const emptySelectedDirs = [];
  await new Promise((resolve, reject) => {
    const out = createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('error', reject);
    out.on('close', resolve);
    out.on('error', reject);
    archive.pipe(out);
    for (const file of entries) {
      if (bk.isSkippedBackupEntry(file.relativePath)) continue;
      if (!existsSync(file.path)) continue;
      const st = statSync(file.path);
      if (st.isDirectory()) {
        const kids = readdirSync(file.path);
        if (kids.length === 0) {
          emptySelectedDirs.push(file.relativePath);
          archive.append(Buffer.alloc(0), { name: `${file.relativePath.replace(/\\/g, '/')}/` });
        } else {
          archive.directory(file.path, file.relativePath);
        }
      } else {
        archive.file(file.path, { name: file.relativePath });
      }
    }
    archive.finalize();
  });
  return { selected, emptySelectedDirs };
}

function extractZip(zipPath, dest) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err) {
        reject(err);
        return;
      }
      zipfile.readEntry();
      zipfile.on('entry', (entry) => {
        const safe = apply.resolveSafeExtractPath(dest, entry.fileName);
        if (!safe) {
          zipfile.readEntry();
          return;
        }
        if (/\/$/.test(entry.fileName)) {
          mkdirSync(safe, { recursive: true });
          zipfile.readEntry();
          return;
        }
        mkdirSync(dirname(safe), { recursive: true });
        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (streamErr) {
            reject(streamErr);
            return;
          }
          const writeStream = createWriteStream(safe);
          readStream.pipe(writeStream);
          writeStream.on('close', () => zipfile.readEntry());
          writeStream.on('error', reject);
        });
      });
      zipfile.on('end', resolve);
      zipfile.on('error', reject);
    });
  });
}

async function createVerifiedBackup(liveDir, zipPath, opts) {
  const packed = await packLikeProduction(liveDir, zipPath, opts);
  const zipTopLevel = await apply.listZipTopLevelNames(zipPath);
  const coverage = bk.evaluateBackupCoverage({
    liveEntries: listLiveDataNames(liveDir),
    selectedEntries: packed.selected,
    zipTopLevel,
    emptySelectedDirs: packed.emptySelectedDirs,
  });
  return { ...packed, zipTopLevel, coverage };
}

test('κύκλος αντιγράφου: πληρότητα και επαναφορά όλων των τομέων χωρίς απώλεια αρχείων', async () => {
  const live = makeDir();
  const zipDir = makeDir();
  const extractTo = makeDir();
  const restored = makeDir();
  seedLiveApp(live);
  mkdirSync(join(restored, 'backups'));
  writeFileSync(join(restored, 'backups', 'keep.zip'), 'ΜΗ-ΜΠΕΙ');
  writeFileSync(join(restored, 'users.json'), '{"name":"παλιό"}');

  const zipPath = join(zipDir, 'full.zip');
  const created = await createVerifiedBackup(live, zipPath);
  assert.equal(created.coverage.ok, true, created.coverage.message);
  assert.deepEqual(bk.missingExpectedRestoreAreas(created.coverage.areas), []);
  assert.ok(created.coverage.areas.some((a) => a.startsWith('Έργα / υποέργα')));
  assert.ok(created.coverage.areas.includes('Μητρώο αναδόχων'));
  assert.ok(created.coverage.areas.includes('Ημερολόγιο εργοταξίου'));
  assert.ok(created.coverage.areas.includes('Πρότυπα εγγράφων'));
  assert.ok(created.coverage.areas.includes('Εκκρεμότητες'));
  assert.ok(created.coverage.areas.includes('ΝΕΑ_ΥΠΗΡΕΣΙΑ'));
  assert.ok(!created.emptySelectedDirs.includes('ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ'));
  assert.ok(created.emptySelectedDirs.includes('ektelestea_erga'));
  assert.ok(created.zipTopLevel.includes('ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ'));
  assert.ok(created.zipTopLevel.includes('ΜΗΤΡΩΟ ΑΝΑΔΟΧΩΝ'));
  assert.ok(created.zipTopLevel.includes('ΗΜΕΡΟΛΟΓΙΟ ΕΡΓΟΤΑΞΙΟΥ'));
  assert.ok(!created.zipTopLevel.includes('backups'));
  assert.ok(!created.zipTopLevel.includes('users.json.bak'));
  assert.ok(!created.zipTopLevel.includes('app-config.json'));

  await extractZip(zipPath, extractTo);
  const sourceDir = apply.resolveExtractedSourceDir(extractTo);
  const result = await apply.applyFullRestore({
    dataDir: restored,
    sourceDir,
    backupDir: join(restored, 'backups'),
  });

  assert.equal(JSON.parse(readFileSync(join(restored, 'users.json'), 'utf8')).name, 'Νίκος');
  assert.equal(readFileSync(join(restored, 'ΠΡΟΣΚΛΗΣΕΙΣ', 'psk.json'), 'utf8'), '{"id":"psk-1"}');
  assert.equal(readFileSync(join(restored, 'ΠΡΟΣΚΛΗΣΕΙΣ', 'psk-1', 'ΑΡΧΕΙΑ', 'πρόσκληση.pdf'), 'utf8'), 'psk-pdf');
  assert.equal(readFileSync(join(restored, 'entaxeis', 'ent.json'), 'utf8'), '{"id":"ent-1"}');
  assert.equal(readFileSync(join(restored, 'EGKRISEIS_DIATHESIS_PISTOSIS', 'egk.json'), 'utf8'), '{"id":"egk-1"}');
  assert.equal(readFileSync(join(restored, 'ΜΕΛΕΤΕΣ', 'meleti.json'), 'utf8'), '{"id":"mlt-1"}');
  assert.equal(readFileSync(join(restored, 'ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ', 'prop-1', 'files', 'group-a', 'άδεια.pdf'), 'utf8'), 'pdf-bytes');
  assert.equal(readFileSync(join(restored, 'ΕΠΙΧΕΙΡΗΣΙΑΚΟ_ΠΡΟΓΡΑΜΜΑ', 'ep.json'), 'utf8'), '{"id":"ep-1"}');
  assert.equal(readFileSync(join(restored, 'ΑΠΟΛΟΓΙΣΜΟΣ', 'period.json'), 'utf8'), '{"year":2026}');
  assert.equal(readFileSync(join(restored, 'ΑΠΟΛΟΓΙΣΜΟΣ', 'media', 'slide.jpg'), 'utf8'), 'img');
  assert.equal(readFileSync(join(restored, 'ANATHESEIS_ERGASION', 'task.json'), 'utf8'), '{"id":"t-1"}');
  assert.equal(readFileSync(join(restored, 'config', 'calendar.json'), 'utf8'), '{"alerts":true}');
  assert.equal(readFileSync(join(restored, 'config', 'email-config.json'), 'utf8'), '{"host":"smtp"}');
  assert.equal(readFileSync(join(restored, 'ΣΗΜΕΙΩΣΕΙΣ', 'note.txt'), 'utf8'), 'σημείωση');
  assert.equal(readFileSync(join(restored, 'ΜΗΤΡΩΟ ΑΝΑΔΟΧΩΝ', 'c-1', 'files', 'εγγύηση.pdf'), 'utf8'), 'guarantee');
  assert.equal(readFileSync(join(restored, 'ΗΜΕΡΟΛΟΓΙΟ ΕΡΓΟΤΑΞΙΟΥ', 'd-1', 'ΦΩΤΟΓΡΑΦΙΕΣ', 'φωτο.jpg'), 'utf8'), 'photo');
  assert.equal(readFileSync(join(restored, 'DOCUMENT_TEMPLATES', 'tmpl.docx'), 'utf8'), 'docx');
  assert.equal(readFileSync(join(restored, 'config', 'municipal-units.json'), 'utf8'), '{"units":["Κέντρο"]}');
  assert.equal(readFileSync(join(restored, 'config', 'orimanthi-config.json'), 'utf8'), '{"pendingTemplates":true}');
  assert.equal(
    readFileSync(join(restored, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', '11111111-2222-4333-8444-555555555555', 'data.json'), 'utf8'),
    '{"title":"Άδεια","note":"εκκρεμεί"}'
  );
  assert.equal(
    readFileSync(join(restored, 'ΕΚΚΡΕΜΟΤΗΤΕΣ', '11111111-2222-4333-8444-555555555555', 'ARXEIA', 'συνημμένο.pdf'), 'utf8'),
    'pending-file'
  );
  assert.equal(readFileSync(join(restored, 'ΝΕΑ_ΥΠΗΡΕΣΙΑ', 'kartela.json'), 'utf8'), '{"ok":true}');
  assert.equal(JSON.parse(readFileSync(join(restored, PROJECT_ID, SUB_ID, 'data.json'), 'utf8')).title, 'Γέφυρα');
  assert.equal(JSON.parse(readFileSync(join(restored, PROJECT_ID, SUB_ID, 'data.json'), 'utf8')).newField, 'νέο');
  assert.equal(
    readFileSync(join(restored, PROJECT_ID, SUB_ID, 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ', 'σύμβαση.txt'), 'utf8'),
    'περιεχόμενο-σύμβασης'
  );
  assert.ok(existsSync(join(restored, 'ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ')));
  assert.equal(readFileSync(join(restored, 'backups', 'keep.zip'), 'utf8'), 'ΜΗ-ΜΠΕΙ');
  assert.equal(existsSync(join(restored, 'users.json.bak')), false);

  const liveFiles = walkFiles(live).filter((rel) => !bk.isSkippedBackupEntry(rel.split('/')[0]));
  const restoredFiles = walkFiles(restored).filter((rel) => !bk.isSkippedBackupEntry(rel.split('/')[0]));
  assert.deepEqual(restoredFiles, liveFiles);
  liveFiles.forEach((rel) => {
    assert.equal(
      readFileSync(join(restored, rel), 'utf8'),
      readFileSync(join(live, rel), 'utf8'),
      rel
    );
  });
  assert.ok(result.applied.includes('ΑΠΟΛΟΓΙΣΜΟΣ'));
  assert.ok(result.applied.includes('ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ'));
  assert.ok(result.applied.includes(PROJECT_ID));

  rmSync(live, { recursive: true, force: true });
  rmSync(zipDir, { recursive: true, force: true });
  rmSync(extractTo, { recursive: true, force: true });
  rmSync(restored, { recursive: true, force: true });
});

test('κύκλος αντιγράφου: αν λείπει γεμάτος τομέας το zip απορρίπτεται και τα ζωντανά μένουν', async () => {
  const live = makeDir();
  const zipDir = makeDir();
  seedLiveApp(live);
  writeFileSync(join(live, 'users.json'), '{"name":"τρέχον-ασφαλές"}');
  const zipPath = join(zipDir, 'bad.zip');
  const created = await createVerifiedBackup(live, zipPath, { omit: ['ΑΠΟΛΟΓΙΣΜΟΣ'] });
  assert.equal(created.coverage.ok, false);
  assert.ok(created.coverage.missing.includes('ΑΠΟΛΟΓΙΣΜΟΣ'));
  assert.match(created.coverage.message, /Απολογισμός/);
  assert.equal(JSON.parse(readFileSync(join(live, 'users.json'), 'utf8')).name, 'τρέχον-ασφαλές');
  assert.ok(existsSync(join(live, 'ΑΠΟΛΟΓΙΣΜΟΣ', 'period.json')));
  rmSync(live, { recursive: true, force: true });
  rmSync(zipDir, { recursive: true, force: true });
});

test('κύκλος αντιγράφου: λείπουν εκκρεμότητες → απόρριψη', async () => {
  const live = makeDir();
  const zipDir = makeDir();
  seedLiveApp(live);
  const zipPath = join(zipDir, 'no-pending.zip');
  const created = await createVerifiedBackup(live, zipPath, { omit: ['ΕΚΚΡΕΜΟΤΗΤΕΣ'] });
  assert.equal(created.coverage.ok, false);
  assert.ok(created.coverage.missing.includes('ΕΚΚΡΕΜΟΤΗΤΕΣ'));
  assert.match(created.coverage.message, /Εκκρεμότητες/);
  rmSync(live, { recursive: true, force: true });
  rmSync(zipDir, { recursive: true, force: true });
});

test('κύκλος αντιγράφου: λείπει ωρίμανση ή έργα → απόρριψη', async () => {
  const live = makeDir();
  const zipDir = makeDir();
  seedLiveApp(live);
  writeFileSync(join(live, 'ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ', 'card.json'), '{"id":"ori-1"}');
  const zipPath = join(zipDir, 'no-ori.zip');
  const created = await createVerifiedBackup(live, zipPath, { omit: ['ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ', PROJECT_ID] });
  assert.equal(created.coverage.ok, false);
  assert.ok(created.coverage.missing.includes('ΩΡΙΜΑΝΣΗ_ΕΡΓΩΝ'));
  assert.ok(created.coverage.missing.includes(PROJECT_ID));
  rmSync(live, { recursive: true, force: true });
  rmSync(zipDir, { recursive: true, force: true });
});

test('κύκλος αντιγράφου: ημιτελές / κατεστραμμένο zip δεν διαβάζεται ως πλήρες', async () => {
  const dir = makeDir();
  const zipPath = join(dir, 'broken.zip');
  writeFileSync(zipPath, 'αυτό-δεν-είναι-zip');
  await assert.rejects(() => apply.listZipTopLevelNames(zipPath));
  rmSync(dir, { recursive: true, force: true });
});
