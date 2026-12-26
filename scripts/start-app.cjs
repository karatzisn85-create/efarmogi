/**
 * npm start        → κανονικός φάκελος του Δήμου
 * npm start demo   → φάκελος επίδειξης, μόνο για αυτή την εκκίνηση
 */
'use strict';

const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DEMO_DIR = path.join(ROOT, 'Παρουσίαση', 'Κιτ Εξόδου', 'Πηγές κιτ (εργασία)', 'ERGOHUB δεδομένα - Επίδειξη');

function isDemoArg(argv) {
  return (argv || []).slice(2).some((arg) => String(arg).toLowerCase() === 'demo');
}

function launchEnv(demo, baseEnv) {
  const env = { ...(baseEnv || {}) };
  Object.keys(env).forEach((key) => {
    const lower = key.toLowerCase();
    if (lower === 'data_dir' || lower === 'electron_run_as_node' || lower === 'ergohub_e2e') {
      delete env[key];
    }
  });
  if (demo) env.DATA_DIR = DEMO_DIR;
  return env;
}

function launch(demo) {
  if (demo && !fs.existsSync(path.join(DEMO_DIR, 'users.json'))) {
    console.error('Δεν βρέθηκε φάκελος επίδειξης. Τρέξε πρώτα: npm run seed:demo');
    process.exit(1);
  }

  const env = launchEnv(demo, process.env);

  const electronPath = require('electron');
  const child = spawn(electronPath, ['.', '--no-sandbox'], {
    cwd: ROOT,
    env,
    stdio: 'inherit',
  });

  child.on('exit', (code) => process.exit(code == null ? 0 : code));
}

if (require.main === module) {
  launch(isDemoArg(process.argv));
}

module.exports = { launch, launchEnv, isDemoArg, DEMO_DIR };
