import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { uniqueProjectsForLinking } = require('../../public/projectsIndex');

test('η συσχέτιση παίρνει έναν τίτλο ανά έργο από το ευρετήριο, χωρίς δεύτερο πέρασμα στους φακέλους', () => {
  const projects = uniqueProjectsForLinking([
    { projectId: 'p1', projectTitle: 'Οδός Αρχανών', subprojectTitle: 'Ασφαλτόστρωση' },
    { projectId: 'p1', projectTitle: 'Οδός Αρχανών', subprojectTitle: 'Πεζοδρόμια' },
    { projectId: 'p2', projectTitle: '  Δεξαμενή  ', subprojectTitle: 'Υποέργο' },
    { projectId: '', projectTitle: 'Χωρίς ταυτότητα' },
    { projectId: 'p3', projectTitle: '   ' },
  ]);
  assert.deepEqual(projects, [
    { id: 'p1', title: 'Οδός Αρχανών', projectId: 'p1' },
    { id: 'p2', title: 'Δεξαμενή', projectId: 'p2' },
  ]);
});

test('άδειο ευρετήριο δεν επιστρέφει έργα', () => {
  assert.deepEqual(uniqueProjectsForLinking(null), []);
  assert.deepEqual(uniqueProjectsForLinking([]), []);
});
