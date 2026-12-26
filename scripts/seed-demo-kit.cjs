/**
 * Γεμίζει τον φάκελο επίδειξης του κιτ εξόδου με ψεύτικα δεδομένα.
 * Δεν αγγίζει τον φάκελο δεδομένων των Αρχανών-Αστερουσίων.
 *
 * Τρέξιμο: node scripts/seed-demo-kit.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { seedTestDir, writeActiveEpProgram, isoDaysFromToday, dateKeyFromToday } = require('../e2e/helpers/seed.cjs');
const { hashPassword } = require('../public/passwordAuth');
const { upsertProjectsIndexEntry } = require('../public/projectsIndex');

const ROOT = path.join(__dirname, '..');
const DEMO_DIR = path.join(ROOT, 'Παρουσίαση', 'Κιτ Εξόδου', 'Πηγές κιτ (εργασία)', 'ERGOHUB δεδομένα - Επίδειξη');
const DEMO_PASSWORD = 'DemoPass12!';

const REPLACEMENTS = [
  [/ΔΗΜΟΣ ΑΡΧΑΝΩΝ - ΑΣΤΕΡΟΥΣΙΩΝ/g, 'ΔΗΜΟΣ ΑΛΚΥΟΝΙΔΑΣ'],
  [/ΑΡΧΑΝΩΝ - ΑΣΤΕΡΟΥΣΙΩΝ/g, 'ΑΛΚΥΟΝΙΔΑΣ'],
  [/Αρχανών-Αστερουσίων/g, 'Αλκυονίδας'],
  [/Αρχανών/g, 'Αλκυονίδας'],
  [/Αστερουσίων/g, 'Παραλίας'],
  [/Αγίου Σύλλα/g, 'Κάτω Κάμπου'],
  [/Παρανύμφων/g, 'Άνω Κρήνης'],
  [/Δ\.Ε\. ΑΡΧΑΝΩΝ/g, 'Δ.Ε. ΑΛΚΥΟΝΙΔΑΣ'],
  [/Δ\.Ε\. ΑΣΤΕΡΟΥΣΙΩΝ/g, 'Δ.Ε. ΠΑΡΑΛΙΑΣ'],
  [/Δ\.Ε\. Ν\. ΚΑΖΑΝΤΖΑΚΗ/g, 'Δ.Ε. ΟΡΕΙΝΗΣ'],
  [/E2E Υπερδιαχειριστής/g, 'Διαχειριστής Επίδειξης'],
  [/Διαχειριστής Δοκιμών/g, 'Αντιδήμαρχος Τεχνικών'],
  [/e2eadmin/g, 'admin'],
];

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function rewriteTextTree(rootDir) {
  for (const file of walkFiles(rootDir)) {
    if (!/\.(json|md|txt)$/i.test(file)) continue;
    let text = fs.readFileSync(file, 'utf8');
    let next = text;
    for (const [from, to] of REPLACEMENTS) next = next.replace(from, to);
    if (next !== text) fs.writeFileSync(file, next, 'utf8');
  }
}

function buildDemoUsers() {
  const now = new Date().toISOString();
  const hash = hashPassword(DEMO_PASSWORD);
  return [
    {
      username: 'admin',
      passwordHash: hash,
      role: 'SUPERADMIN',
      fullName: 'Διαχειριστής Επίδειξης',
      email: 'demo-admin@example.com',
      active: true,
      approved: true,
      assignedSupervisors: [],
      taskAssignment: { canAssign: true, assignableScope: 'all', assignableUsernames: [] },
      createdAt: now,
    },
    {
      username: 'manager',
      passwordHash: hash,
      role: 'ADMIN',
      fullName: 'Αντιδήμαρχος Τεχνικών',
      email: 'demo-manager@example.com',
      active: true,
      approved: true,
      assignedSupervisors: [],
      taskAssignment: { canAssign: true, assignableScope: 'all', assignableUsernames: [] },
      createdAt: now,
    },
    {
      username: 'maria',
      passwordHash: hash,
      role: 'ENGINEER',
      fullName: 'Μαρία Παπαδοπούλου',
      email: 'demo-maria@example.com',
      active: true,
      approved: true,
      assignedSupervisors: [],
      taskAssignment: { canAssign: false, assignableScope: 'none', assignableUsernames: [] },
      createdAt: now,
    },
    {
      username: 'nikos',
      passwordHash: hash,
      role: 'ENGINEER',
      fullName: 'Νίκος Γεωργίου',
      email: 'demo-nikos@example.com',
      active: true,
      approved: true,
      assignedSupervisors: [],
      taskAssignment: { canAssign: false, assignableScope: 'none', assignableUsernames: [] },
      createdAt: now,
    },
    {
      username: 'elena',
      passwordHash: hash,
      role: 'ENGINEER',
      fullName: 'Ελένη Αντωνίου',
      email: 'demo-elena@example.com',
      active: true,
      approved: true,
      assignedSupervisors: [],
      taskAssignment: { canAssign: false, assignableScope: 'none', assignableUsernames: [] },
      createdAt: now,
    },
    {
      username: 'viewer',
      passwordHash: hash,
      role: 'USER',
      fullName: 'Παρατηρητής Δημοτικού',
      email: 'demo-viewer@example.com',
      active: true,
      approved: true,
      assignedSupervisors: [],
      taskAssignment: { canAssign: false, assignableScope: 'none', assignableUsernames: [] },
      createdAt: now,
    },
  ];
}

function patchSubproject(dataDir, projectId, subprojectId, patch) {
  const file = path.join(dataDir, projectId, subprojectId, 'data.json');
  if (!fs.existsSync(file)) return;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const next = { ...data, ...patch, updatedAt: new Date().toISOString() };
  writeJson(file, next);
  upsertProjectsIndexEntry(dataDir, next);
}

function addExtraShowcaseProjects(dataDir) {
  const extras = [
    {
      projectId: 'proj-square',
      subprojectId: 'sub-square',
      projectTitle: 'Ανάπλαση κέντρου Αλκυονίδας',
      subprojectTitle: 'Πλατεία Ελευθερίας',
      kaCode: '10-0600.100',
      projectStatus: 'ΕΚΤΕΛΟΥΜΕΝΟ - ΣΥΜΒΑΣΙΟΠΟΙΗΜΕΝΟ',
      projectType: 'ΕΡΓΟ',
      implementationForm: 'Μια Σύμβαση',
      fundingSource: 'ΕΣΠΑ 2021_2027',
      fundingDetails: '0501. ΕΠ Ανταγωνιστικότητα',
      approvedAmount: '250.000,00',
      projectBudget: '250.000,00',
      contractAmount: '238.000,00',
      contractEndDate: dateKeyFromToday(14),
      supervisorEngineerIds: ['user:elena'],
      supervisorChargeOutsideEngineers: false,
      supervisorChargeFreePrimary: '',
      supervisorChargeFreeParticipants: '',
      khmdhsContractSnapshot: {
        anadoxosName: 'Κατασκευαστική Αλκυονίδας Α.Ε.',
        anadoxosVat: '099222222',
      },
      fileGroups: [],
      contracts: [],
      egkriseisDialthesisPistosis: [],
      createdAt: '2024-05-01T08:00:00.000Z',
      updatedAt: '2024-05-01T08:00:00.000Z',
    },
    {
      projectId: 'proj-study',
      subprojectId: 'sub-study',
      projectTitle: 'Μελέτες αντιπλημμυρικής προστασίας',
      subprojectTitle: 'Οριστική μελέτη ρεμάτων',
      kaCode: '10-0700.100',
      projectStatus: 'ΥΠΟ ΒΡΑΧΥΠΡΟΘΕΣΜΗ ΩΡΙΜΑΝΣΗ',
      projectType: 'ΜΕΛΕΤΗ',
      implementationForm: 'Μια Σύμβαση',
      fundingSource: 'ΠΔΕ',
      fundingDetails: 'ΣΑΕΠ 123',
      approvedAmount: '45.000,00',
      projectBudget: '45.000,00',
      supervisorEngineerIds: ['user:nikos'],
      supervisorChargeOutsideEngineers: false,
      supervisorChargeFreePrimary: '',
      supervisorChargeFreeParticipants: '',
      fileGroups: [],
      contracts: [],
      egkriseisDialthesisPistosis: [],
      createdAt: '2025-01-15T08:00:00.000Z',
      updatedAt: '2025-01-15T08:00:00.000Z',
    },
    {
      projectId: 'proj-supply',
      subprojectId: 'sub-supply',
      projectTitle: 'Προμήθεια εξοπλισμού Τ.Υ.',
      subprojectTitle: 'Τοπογραφικός εξοπλισμός',
      kaCode: '10-0800.100',
      projectStatus: 'ΣΕ ΔΙΑΔΙΚΑΣΙΑ ΣΥΝΑΨΗΣ ΣΥΜΒΑΣΗΣ',
      projectType: 'ΠΡΟΜΗΘΕΙΑ',
      implementationForm: 'Μια Σύμβαση',
      assignmentProcedure: 'ΑΠΕΥΘΕΙΑΣ ΑΝΑΘΕΣΗ',
      fundingSource: 'ΙΔΙΟΙ ΠΟΡΟΙ',
      fundingDetails: 'Τακτικός προϋπολογισμός',
      approvedAmount: '18.500,00',
      projectBudget: '18.500,00',
      supervisorEngineerIds: ['user:maria'],
      supervisorChargeOutsideEngineers: false,
      supervisorChargeFreePrimary: '',
      supervisorChargeFreeParticipants: '',
      fileGroups: [],
      contracts: [],
      egkriseisDialthesisPistosis: [],
      createdAt: '2025-09-01T08:00:00.000Z',
      updatedAt: '2025-09-01T08:00:00.000Z',
    },
  ];

  for (const p of extras) {
    const dir = path.join(dataDir, p.projectId, p.subprojectId);
    const filesDir = path.join(dir, 'ΑΡΧΕΙΑ ΥΠΟΕΡΓΟΥ');
    fs.mkdirSync(filesDir, { recursive: true });
    writeJson(path.join(dir, 'data.json'), p);
    upsertProjectsIndexEntry(dataDir, p);
  }
}

function writeAccessSheet(dataDir) {
  const text = `# Επίδειξη ERGOHUB — κωδικοί και εκκίνηση

Φανταστικός δήμος: **Δήμος Αλκυονίδας**  
Αυτός ο φάκελος **δεν** είναι τα δεδομένα Αρχανών-Αστερουσίων.

---

## Πώς ανοίγεις την εφαρμογή σε λειτουργία επίδειξης

1. Κλείσε την εφαρμογή αν τρέχει ήδη με τα δεδομένα των Αρχανών.  
2. Άνοιξε PowerShell στη ρίζα του έργου ERGOHUB.  
3. Τρέξε:

\`\`\`powershell
npm run start:demo
\`\`\`

Θα ανοίξει το ERGOHUB φορτώνοντας **μόνο** αυτόν τον φάκελο επίδειξης.  
Ο κανονικός φάκελος των Αρχανών δεν αλλάζει.

Για να επιστρέψεις στα Αρχανών: κλείσε την εφαρμογή και άνοιξέ την όπως συνήθως (\`npm start\` ή το κανονικό εικονίδιο).

---

## Κωδικοί εισόδου

Όλοι οι λογαριασμοί έχουν τον ίδιο κωδικό: **\`DemoPass12!\`**

| Όνομα χρήστη | Κωδικός | Ρόλος |
|--------------|---------|--------|
| \`admin\` | \`DemoPass12!\` | Υπερδιαχειριστής (πλήρης πρόσβαση) |
| \`manager\` | \`DemoPass12!\` | Διαχειριστής |
| \`maria\` | \`DemoPass12!\` | Μηχανικός |
| \`nikos\` | \`DemoPass12!\` | Μηχανικός |
| \`elena\` | \`DemoPass12!\` | Μηχανικός |
| \`viewer\` | \`DemoPass12!\` | Απλός χρήστης (περιορισμένη ανάγνωση) |

Για πλήρη επίδειξη ξεκίνα με **\`admin\`** / **\`DemoPass12!\`**.  
Για να δείξεις τι βλέπει μηχανικός, βγες και μπες ως **\`maria\`**.

---

## Αν χρειαστεί να ξαναγεμίσεις τα δεδομένα επίδειξης

\`\`\`powershell
npm run seed:demo
\`\`\`

Ξαναφτιάχνει αυτόν τον φάκελο από την αρχή (ψεύτικα δεδομένα). Δεν πειράζει τα Αρχανών.
`;
  fs.writeFileSync(path.join(dataDir, 'ΚΩΔΙΚΟΙ ΚΑΙ ΕΚΚΙΝΗΣΗ.md'), text, 'utf8');
  fs.writeFileSync(path.join(dataDir, 'README.md'), text, 'utf8');
}

function main() {
  if (fs.existsSync(DEMO_DIR)) {
    fs.rmSync(DEMO_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(DEMO_DIR, { recursive: true });

  seedTestDir(DEMO_DIR);
  writeActiveEpProgram(DEMO_DIR);

  writeJson(path.join(DEMO_DIR, 'app-config.json'), {
    setupCompleted: true,
    dataDir: DEMO_DIR,
    organizationType: 'ΔΗΜΟΣ',
    organizationName: 'ΑΛΚΥΟΝΙΔΑΣ',
    organizationFullName: 'ΔΗΜΟΣ ΑΛΚΥΟΝΙΔΑΣ',
    department: 'Τεχνική Υπηρεσία',
  });
  writeJson(path.join(DEMO_DIR, 'org-config.json'), {
    organizationType: 'ΔΗΜΟΣ',
    organizationName: 'ΑΛΚΥΟΝΙΔΑΣ',
    organizationFullName: 'ΔΗΜΟΣ ΑΛΚΥΟΝΙΔΑΣ',
    department: 'Τεχνική Υπηρεσία',
  });
  writeJson(path.join(DEMO_DIR, 'users.json'), buildDemoUsers());

  rewriteTextTree(DEMO_DIR);

  patchSubproject(DEMO_DIR, 'proj-road', 'sub-lights', {
    contractEndDate: dateKeyFromToday(9),
    projectTitle: 'Οδικό δίκτυο Αλκυονίδας',
    subprojectTitle: 'Φωτισμός κόμβου',
  });
  patchSubproject(DEMO_DIR, 'proj-water', 'sub-tank', {
    contractEndDate: dateKeyFromToday(3),
    projectTitle: 'Ύδρευση Παραλίας',
    subprojectTitle: 'Δεξαμενή Άνω Κρήνης',
  });
  patchSubproject(DEMO_DIR, 'proj-road', 'sub-bridge', {
    projectTitle: 'Οδικό δίκτυο Αλκυονίδας',
    subprojectTitle: 'Γέφυρα Κάτω Κάμπου',
  });

  addExtraShowcaseProjects(DEMO_DIR);
  writeAccessSheet(DEMO_DIR);

  const projects = walkFiles(DEMO_DIR).filter((f) => /data\.json$/i.test(f) && !f.includes('ΠΡΟΣΚΛΗΣΕΙΣ') && !f.includes('entaxeis') && !f.includes('ΩΡΙΜΑΝΣΗ') && !f.includes('ANATHESEIS') && !f.includes('ΜΕΛΕΤΕΣ'));
  console.log('Demo data dir:', DEMO_DIR);
  console.log('Users: admin / manager / maria / nikos / elena / viewer');
  console.log('Password:', DEMO_PASSWORD);
  console.log('Subproject data files (approx):', projects.length);
  console.log('Start with: npm run start:demo');
}

main();
