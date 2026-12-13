const path = require('path');
const winLongPath = require('./winLongPath');

function zipName(relativePath) {
  return String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * Βάζει έναν φάκελο στο αντίγραφο διαβάζοντας και τις μεγάλες διαδρομές.
 * Αν ένας φάκελος δεν διαβάζεται, το αντίγραφο σταματάει αντί να τον παραλείψει σιωπηλά.
 */
function appendLongTree(archive, rootPath, relativePath) {
  const rel = zipName(relativePath);
  let entries;
  try {
    entries = winLongPath.readDir(rootPath);
  } catch (error) {
    throw new Error(`Δεν διαβάστηκε για το αντίγραφο: ${rel || path.basename(rootPath)}`);
  }
  if (entries.length === 0) {
    if (rel) archive.append(Buffer.alloc(0), { name: `${rel}/` });
    return;
  }
  entries.forEach((entry) => {
    const full = path.join(rootPath, entry.name);
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      appendLongTree(archive, full, child);
      return;
    }
    if (!entry.isFile()) return;
    // Το αρχείο ανοίγει όταν έρθει η σειρά του, όχι όλα μαζί.
    archive.file(winLongPath.toWinLongPath(full), {
      name: child,
      stats: winLongPath.stat(full)
    });
  });
}

module.exports = {
  appendLongTree,
  zipName
};
