import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const win = require('../../public/winLongPath.js');
const backupLong = require('../../public/backupLongFiles.js');
const apply = require('../../public/backupRestoreApply.js');
const archiver = require('archiver');
const yauzl = require('yauzl');

function longFolder() {
  return `${'ΒΙΟΚΛΙΜΑΤΙΚΗ ΑΝΑΒΑΘΜΙΣΗ '.repeat(6)}ΤΜΗΜΑΤΟΣ`;
}

test('μεγάλος φάκελος έγκρισης μπαίνει στο αντίγραφο και γυρίζει πίσω το ίδιο αρχείο', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'egkrisi-backup-'));
  const folder = longFolder();
  const source = path.join(root, 'live', 'ΕΓΚΡΙΣΕΙΣ ΔΙΑΘΕΣΗΣ ΠΙΣΤΩΣΗΣ', folder, '1', 'pdf');
  win.mkdirp(source);
  const pdf = path.join(source, '03-09-2024.pdf');
  win.writeFile(pdf, Buffer.from('%PDF-1.4 βιοκλιματική'));
  assert.ok(path.resolve(pdf).length > 260);

  const zipPath = path.join(root, 'antigrafo.zip');
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 6 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    backupLong.appendLongTree(archive, path.join(root, 'live'), 'live');
    archive.finalize();
  });

  const extracted = path.join(root, 'temp_restore', 'live');
  await new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err) return reject(err);
      zipfile.readEntry();
      zipfile.on('entry', (entry) => {
        const dest = path.join(root, 'temp_restore', entry.fileName);
        if (/\/$/.test(entry.fileName)) {
          win.mkdirp(dest);
          zipfile.readEntry();
          return;
        }
        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (streamErr) return reject(streamErr);
          win.mkdirp(path.dirname(dest));
          const writeStream = fs.createWriteStream(win.toWinLongPath(dest));
          readStream.pipe(writeStream);
          writeStream.on('close', () => zipfile.readEntry());
          writeStream.on('error', reject);
        });
      });
      zipfile.on('end', resolve);
      zipfile.on('error', reject);
    });
  });

  const restoredPdf = path.join(extracted, 'ΕΓΚΡΙΣΕΙΣ ΔΙΑΘΕΣΗΣ ΠΙΣΤΩΣΗΣ', folder, '1', 'pdf', '03-09-2024.pdf');
  assert.equal(win.readFile(restoredPdf).toString(), '%PDF-1.4 βιοκλιματική');

  const back = path.join(root, 'restored-live');
  win.mkdirp(back);
  const result = await apply.applyFullRestore({
    dataDir: back,
    sourceDir: extracted,
  });
  assert.ok(result.applied.includes('ΕΓΚΡΙΣΕΙΣ ΔΙΑΘΕΣΗΣ ΠΙΣΤΩΣΗΣ'));
  const finalPdf = path.join(back, 'ΕΓΚΡΙΣΕΙΣ ΔΙΑΘΕΣΗΣ ΠΙΣΤΩΣΗΣ', folder, '1', 'pdf', '03-09-2024.pdf');
  assert.equal(win.readFile(finalPdf).toString(), '%PDF-1.4 βιοκλιματική');
  fs.rmSync(win.toWinLongPath(root), { recursive: true, force: true });
});
