const fs = require('fs');
const path = require('path');

function toWinLongPath(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  if (process.platform !== 'win32') return resolved;
  if (resolved.startsWith('\\\\?\\')) return resolved;
  if (resolved.startsWith('\\\\')) return `\\\\?\\UNC\\${resolved.slice(2)}`;
  return `\\\\?\\${resolved}`;
}

function exists(filePath) {
  try {
    return fs.existsSync(toWinLongPath(filePath));
  } catch {
    return false;
  }
}

function readDir(dirPath) {
  return fs.readdirSync(toWinLongPath(dirPath), { withFileTypes: true });
}

function copyFile(source, dest) {
  fs.copyFileSync(toWinLongPath(source), toWinLongPath(dest));
}

function readFile(filePath) {
  return fs.readFileSync(toWinLongPath(filePath));
}

function writeFile(filePath, data) {
  return fs.promises.writeFile(toWinLongPath(filePath), data);
}

function removeFile(filePath) {
  fs.unlinkSync(toWinLongPath(filePath));
}

function stat(filePath) {
  return fs.statSync(toWinLongPath(filePath));
}

function mkdirp(dirPath) {
  fs.mkdirSync(toWinLongPath(dirPath), { recursive: true });
}

function openRead(filePath) {
  return fs.createReadStream(toWinLongPath(filePath));
}

function copyTree(source, dest) {
  const info = stat(source);
  if (info.isDirectory()) {
    mkdirp(dest);
    readDir(source).forEach((entry) => {
      copyTree(path.join(source, entry.name), path.join(dest, entry.name));
    });
    return;
  }
  mkdirp(path.dirname(dest));
  copyFile(source, dest);
}

function removeTree(target) {
  fs.rmSync(toWinLongPath(target), { recursive: true, force: true });
}

module.exports = {
  toWinLongPath,
  exists,
  readDir,
  copyFile,
  readFile,
  writeFile,
  removeFile,
  stat,
  mkdirp,
  openRead,
  copyTree,
  removeTree
};
