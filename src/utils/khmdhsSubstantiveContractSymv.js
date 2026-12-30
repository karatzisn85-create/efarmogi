/**
 * Αναγνώριση πρακτικών SYMV που δεν είναι πραγματικές συμβάσεις — sync με public/khmdhsParallelContracts.js
 */

const RE_NON_CONTRACT_SYMV_TITLE = /διακήρυξη|διακηρυξη|προκήρυξη|προκηρυξη|απόφαση|αποφαση|δημοτικη\s*επιτροπ|δημοτική\s*επιτροπ|έγκριση\s+πρακτικ|εγκριση\s+πρακτικ|πρακτικ[οα]?\s+διαγωνισμ/i;

export function isProgrammaticContractTitle(title) {
  return String(title || '').toLocaleLowerCase('el-GR').includes('προγραμματικ');
}

export function isSubstantiveContractSymvSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return true;
  const title = String(snapshot.title || '').trim();
  if (!title) return true;
  if (isProgrammaticContractTitle(title)) return false;
  if (RE_NON_CONTRACT_SYMV_TITLE.test(title)) return false;
  return true;
}

export function nonContractSymvReason(snapshot) {
  if (!snapshot || isSubstantiveContractSymvSnapshot(snapshot)) return '';
  const title = String(snapshot.title || '').trim();
  if (isProgrammaticContractTitle(title)) return 'Προγραμματική σύμβαση';
  const upper = title.toUpperCase();
  if (/διακήρυξη|διακηρυξη/.test(upper)) return 'Διακήρυξη (όχι σύμβαση)';
  if (/προκήρυξη|προκηρυξη/.test(upper)) return 'Προκήρυξη (όχι σύμβαση)';
  if (/απόφαση|αποφαση|επιτροπ|πρακτικ/.test(upper)) return 'Απόφαση / πρακτικό (όχι σύμβαση)';
  return 'Δεν φαίνεται σύμβαση από τον τίτλο ΚΗΜΔΗΣ';
}
