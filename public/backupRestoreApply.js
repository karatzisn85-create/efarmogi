/**
 * Ασφαλής πλήρης επαναφορά: αντιγραφή από έτοιμο φάκελο πάνω στα ζωντανά δεδομένα,
 * χωρίς να αγγίζει αντίγραφα / κλειδώματα / προσωρινά.
 */
'use strict';

const path = require('path');
const yauzl = require('yauzl');
const winLongPath = require('./winLongPath');

const DEFAULT_EXCLUDE = new Set([
  'backups',
  'locks',
  'app-config.json',
  'data-dir.json',
  'backup_settings.json',
  'backup_location.json',
]);

function isProtectedEntry(name, opts) {
  const exclude = (opts && opts.exclude) || DEFAULT_EXCLUDE;
  if (!name || exclude.has(name)) return true;
  if (name.startsWith('.')) return true;
  if (name.startsWith('temp_')) return true;
  const dataDir = opts && opts.dataDir;
  const backupDir = opts && opts.backupDir;
  if (dataDir && backupDir && path.resolve(dataDir, name) === path.resolve(backupDir)) {
    return true;
  }
  return false;
}

function resolveExtractedSourceDir(tempExtractDir) {
  if (!tempExtractDir || !winLongPath.exists(tempExtractDir)) return null;
  const nested = path.join(tempExtractDir, 'dedomena_ergon');
  return winLongPath.exists(nested) ? nested : tempExtractDir;
}

function listRestoreEntries(dir, opts) {
  if (!dir || !winLongPath.exists(dir)) return [];
  return winLongPath.readDir(dir).map((entry) => entry.name).filter((name) => !isProtectedEntry(name, opts));
}

function isExtractedRestoreReady(sourceDir, opts) {
  return listRestoreEntries(sourceDir, opts).length > 0;
}

function resolveSafeExtractPath(extractTo, entryName) {
  const root = path.resolve(extractTo);
  const resolved = path.resolve(root, entryName);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function yieldTick() {
  return new Promise((resolve) => setImmediate(resolve));
}

function listZipTopLevelNames(zipPath) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err) {
        reject(err);
        return;
      }
      const names = new Set();
      zipfile.readEntry();
      zipfile.on('entry', (entry) => {
        const normalized = String(entry.fileName || '').replace(/\\/g, '/');
        const top = normalized.split('/').filter(Boolean)[0];
        if (top) names.add(top);
        zipfile.readEntry();
      });
      zipfile.on('end', () => resolve([...names]));
      zipfile.on('error', reject);
    });
  });
}

async function applyFullRestore(input) {
  const opts = input || {};
  const dataDir = opts.dataDir;
  const sourceDir = opts.sourceDir;
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  if (!dataDir || !sourceDir) {
    throw new Error('Απαιτείται φάκελος δεδομένων και προέλευσης');
  }
  const ctx = {
    dataDir,
    backupDir: opts.backupDir,
    exclude: opts.exclude || DEFAULT_EXCLUDE,
  };
  if (!isExtractedRestoreReady(sourceDir, ctx)) {
    throw new Error('Το αντίγραφο είναι κενό ή δεν μπορεί να διαβαστεί.');
  }

  const sourceNames = winLongPath.readDir(sourceDir).map((entry) => entry.name);
  const toCopy = sourceNames.filter((name) => !isProtectedEntry(name, ctx));
  const applied = [];
  for (let i = 0; i < toCopy.length; i++) {
    const name = toCopy[i];
    const src = path.join(sourceDir, name);
    const dest = path.join(dataDir, name);
    const st = winLongPath.stat(src);
    if (winLongPath.exists(dest)) winLongPath.removeTree(dest);
    if (st.isDirectory()) winLongPath.copyTree(src, dest);
    else {
      winLongPath.mkdirp(path.dirname(dest));
      winLongPath.copyFile(src, dest);
    }
    applied.push(name);
    if (onProgress) {
      onProgress({
        phase: opts.phase || 'restore-apply',
        entries: i + 1,
        total: toCopy.length,
        current: name,
      });
    }
    await yieldTick();
  }

  const sourceSet = new Set(toCopy);
  for (const name of winLongPath.readDir(dataDir).map((entry) => entry.name)) {
    if (isProtectedEntry(name, ctx)) continue;
    if (sourceSet.has(name)) continue;
    winLongPath.removeTree(path.join(dataDir, name));
  }

  return { applied };
}

module.exports = {
  DEFAULT_EXCLUDE,
  isProtectedEntry,
  resolveExtractedSourceDir,
  isExtractedRestoreReady,
  resolveSafeExtractPath,
  listZipTopLevelNames,
  applyFullRestore,
};
