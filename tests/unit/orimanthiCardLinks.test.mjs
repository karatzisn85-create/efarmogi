import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const psk = require('../../app/core/prosklisiCatalog.js');

const ROAD_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const HYDRO_ID = 'hydro-1';
const PORT_ID = 'port-1';

function sample() {
  return {
    proskliseis: [
      {
        prosklisiId: 'psk-schools',
        linkedSubprojectId: 'sub-bridge',
        linkedProjects: [{ title: 'Οδικό δίκτυο Αρχανών', projectId: 'proj-road' }],
        linkedOrimanthiProposals: [{
          id: ROAD_ID,
          title: 'Ανακατασκευή οδού Αρχανών',
          status: 'Υπό ωρίμανση',
        }],
      },
      {
        prosklisiId: 'psk-water',
        linkedProjects: [{ title: 'Ύδρευση Αστερουσίων', projectId: 'proj-water' }],
        linkedOrimanthiProposals: [
          { id: HYDRO_ID, title: 'Δίκτυο ύδρευσης Παρανύμφων' },
          { id: PORT_ID, title: 'Μακρινή ΑΕΠΟ λιμένα' },
        ],
      },
    ],
    projects: [
      { projectId: 'proj-road', projectTitle: 'Οδικό δίκτυο Αρχανών', subprojectId: 'sub-bridge' },
      { projectId: 'proj-road', projectTitle: 'Οδικό δίκτυο Αρχανών', subprojectId: 'sub-lights' },
      { projectId: 'proj-water', projectTitle: 'Ύδρευση Αστερουσίων', subprojectId: 'sub-tank' },
      { projectId: 'proj-other', projectTitle: 'Οδικό δίκτυο', subprojectId: 'sub-other' },
    ],
  };
}

function idsOf(rows) {
  return (rows || []).map((row) => row.id);
}

test('η έτοιμη λίστα ανά κάρτα λέει τα ίδια με τον σημερινό υπολογισμό', () => {
  const data = sample();
  const map = psk.orimanthiLinksBySubproject(data.proskliseis, data.projects);
  data.projects.forEach((project) => {
    const direct = psk.findOrimanthiLinksForProject(data.proskliseis, project);
    assert.deepEqual(map[project.subprojectId], direct);
  });
  assert.deepEqual(idsOf(map['sub-bridge']), [ROAD_ID]);
  assert.deepEqual(idsOf(map['sub-lights']), [ROAD_ID]);
  assert.deepEqual(idsOf(map['sub-tank']), [HYDRO_ID, PORT_ID]);
});

test('κάρτα χωρίς ωρίμανση κρατά την ίδια άδεια λίστα σε κάθε κλικ', () => {
  const data = sample();
  const first = psk.orimanthiLinksBySubproject(data.proskliseis, data.projects);
  const second = psk.orimanthiLinksBySubproject(data.proskliseis, data.projects);
  assert.equal(first['sub-other'], psk.EMPTY_ORIMANTHI_LINKS);
  assert.equal(second['sub-other'], first['sub-other']);
  assert.equal(first['sub-other'].length, 0);
});

test('αφαίρεση, νέος τίτλος και αλλαγή κατάστασης φαίνονται μόνο στην κάρτα που άλλαξε', () => {
  const data = sample();
  const first = psk.orimanthiLinksBySubproject(data.proskliseis, data.projects);

  const removed = data.proskliseis.map((row) => (
    row.prosklisiId === 'psk-schools'
      ? { ...row, linkedOrimanthiProposals: [] }
      : row
  ));
  const afterRemoval = psk.orimanthiLinksBySubproject(removed, data.projects, first);
  assert.equal(afterRemoval['sub-bridge'], psk.EMPTY_ORIMANTHI_LINKS);
  assert.equal(afterRemoval['sub-lights'], psk.EMPTY_ORIMANTHI_LINKS);
  assert.equal(afterRemoval['sub-tank'], first['sub-tank']);

  const renamed = data.proskliseis.map((row) => (
    row.prosklisiId === 'psk-schools'
      ? {
        ...row,
        linkedOrimanthiProposals: [{
          id: ROAD_ID,
          title: 'Νέος τίτλος οδού',
          status: 'Υπό ωρίμανση',
        }],
      }
      : row
  ));
  const afterRename = psk.orimanthiLinksBySubproject(renamed, data.projects, first);
  assert.equal(afterRename['sub-bridge'][0].title, 'Νέος τίτλος οδού');
  assert.notEqual(afterRename['sub-bridge'], first['sub-bridge']);
  assert.equal(afterRename['sub-tank'], first['sub-tank']);

  const statusChanged = data.proskliseis.map((row) => (
    row.prosklisiId === 'psk-schools'
      ? {
        ...row,
        linkedOrimanthiProposals: [{
          id: ROAD_ID,
          title: 'Ανακατασκευή οδού Αρχανών',
          status: 'Ολοκληρωμένη',
        }],
      }
      : row
  ));
  const afterStatus = psk.orimanthiLinksBySubproject(statusChanged, data.projects, first);
  assert.equal(afterStatus['sub-bridge'][0].status, 'Ολοκληρωμένη');
  assert.notEqual(afterStatus['sub-bridge'], first['sub-bridge']);
  assert.equal(afterStatus['sub-tank'], first['sub-tank']);
});

test('ωρίμανση ενός έργου δεν εμφανίζεται σε κάρτα άλλου, ούτε με παρόμοιο τίτλο', () => {
  const data = sample();
  const map = psk.orimanthiLinksBySubproject(data.proskliseis, data.projects);
  assert.equal(map['sub-other'], psk.EMPTY_ORIMANTHI_LINKS);
  assert.deepEqual(idsOf(map['sub-tank']), [HYDRO_ID, PORT_ID]);
  assert.ok(!idsOf(map['sub-tank']).includes(ROAD_ID));
});

test('ίδια πρόταση από δύο προσκλήσεις μένει μία, δύο διαφορετικές μένουν δύο', () => {
  const data = sample();
  const duplicated = data.proskliseis.concat([{
    prosklisiId: 'psk-schools-copy',
    linkedProjects: [{ title: 'Οδικό δίκτυο Αρχανών', projectId: 'proj-road' }],
    linkedOrimanthiProposals: [{ id: ROAD_ID, title: 'Ανακατασκευή οδού Αρχανών' }],
  }]);
  const map = psk.orimanthiLinksBySubproject(duplicated, data.projects);
  assert.deepEqual(idsOf(map['sub-bridge']), [ROAD_ID]);
  assert.deepEqual(idsOf(map['sub-tank']), [HYDRO_ID, PORT_ID]);
});

test('όταν τίποτα δεν άλλαξε, η κάρτα κρατά την ίδια λίστα και τον ίδιο κωδικό πρότασης', () => {
  const data = sample();
  const first = psk.orimanthiLinksBySubproject(data.proskliseis, data.projects);
  const again = psk.orimanthiLinksBySubproject(
    data.proskliseis.map((row) => ({ ...row })),
    data.projects.map((row) => ({ ...row })),
    first
  );
  assert.equal(again['sub-bridge'], first['sub-bridge']);
  assert.equal(again['sub-lights'], first['sub-lights']);
  assert.equal(again['sub-tank'], first['sub-tank']);
  assert.deepEqual(idsOf(again['sub-bridge']), [ROAD_ID]);
  assert.deepEqual(idsOf(again['sub-tank']), [HYDRO_ID, PORT_ID]);
});

test('η οθόνη των καρτών διαβάζει την έτοιμη λίστα και δεν την ξαναφτιάχνει ανά κάρτα', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const src = fs.readFileSync(path.join(root, 'src/components/Dashboard.js'), 'utf8');
  const card = fs.readFileSync(path.join(root, 'src/components/ProjectCard.js'), 'utf8');
  assert.equal(src.includes('findOrimanthiLinksForProject('), false);
  assert.match(src, /orimanthiLinksForCards\[project\.subprojectId\] \|\| EMPTY_ORIMANTHI_LINKS/);
  assert.match(
    src,
    /orimanthiLinksBySubproject\(proskliseis, projects, orimanthiLinksForCardsRef\.current\);\s*orimanthiLinksForCardsRef\.current = next;\s*return next;\s*\}, \[proskliseis, projects\]\);/
  );
  assert.match(card, /export default React\.memo\(ProjectCard\)/);
});

function cardScreen() {
  const seen = {};
  const renders = { bridge: 0, tank: 0 };
  let deps = null;
  let map = null;
  return {
    renders,
    update(proskliseis, projects) {
      if (!deps || deps[0] !== proskliseis || deps[1] !== projects) {
        map = psk.orimanthiLinksBySubproject(proskliseis, projects, map);
        deps = [proskliseis, projects];
      }
      paint('bridge', map['sub-bridge'] || psk.EMPTY_ORIMANTHI_LINKS);
      paint('tank', map['sub-tank'] || psk.EMPTY_ORIMANTHI_LINKS);
    },
  };
  function paint(key, links) {
    if (seen[key] === links) return;
    seen[key] = links;
    renders[key] += 1;
  }
}

test('άνοιγμα παραθύρου, χωρίς αλλαγή δεδομένων, δεν ξαναζωγραφίζει καμία κάρτα', () => {
  const data = sample();
  const screen = cardScreen();
  screen.update(data.proskliseis, data.projects);
  const afterMount = { ...screen.renders };
  screen.update(data.proskliseis, data.projects);
  screen.update(data.proskliseis, data.projects);
  assert.deepEqual(screen.renders, afterMount);
});

test('αλλαγή ωρίμανσης σε μία κάρτα αφήνει την άλλη ως έχει', () => {
  const data = sample();
  const screen = cardScreen();
  screen.update(data.proskliseis, data.projects);
  const afterMount = { ...screen.renders };
  const renamed = data.proskliseis.map((row) => (
    row.prosklisiId === 'psk-schools'
      ? {
        ...row,
        linkedOrimanthiProposals: [{
          id: ROAD_ID,
          title: 'Νέος τίτλος οδού',
          status: 'Υπό ωρίμανση',
        }],
      }
      : row
  ));
  screen.update(renamed, data.projects);
  assert.equal(screen.renders.bridge, afterMount.bridge + 1);
  assert.equal(screen.renders.tank, afterMount.tank);
});
