import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const appConfig = require('../../public/appConfig.js');
const starter = require('../../scripts/start-app.cjs');

test('η επίδειξη δεν αντικαθιστά τον φάκελο της κανονικής εκκίνησης', () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-pointer-'));
  const normalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-normal-'));
  const demoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-demo-'));
  const previous = process.env.DATA_DIR;
  const previousE2E = process.env.ERGOHUB_E2E;
  delete process.env.ERGOHUB_E2E;
  appConfig.initConfigPath({
    isPackaged: false,
    getPath: () => userData,
  });

  delete process.env.DATA_DIR;
  appConfig.writeDataDirPointer(normalDir);
  const pointer = path.join(userData, 'data-dir.json');
  assert.equal(JSON.parse(fs.readFileSync(pointer, 'utf8')).dataDir, normalDir);

  process.env.DATA_DIR = demoDir;
  appConfig.writeDataDirPointer(demoDir);
  assert.equal(JSON.parse(fs.readFileSync(pointer, 'utf8')).dataDir, normalDir);

  if (previous == null) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previous;
  if (previousE2E == null) delete process.env.ERGOHUB_E2E;
  else process.env.ERGOHUB_E2E = previousE2E;
  fs.rmSync(userData, { recursive: true, force: true });
  fs.rmSync(normalDir, { recursive: true, force: true });
  fs.rmSync(demoDir, { recursive: true, force: true });
});

test('η κανονική εκκίνηση αγνοεί φάκελο που έμεινε στο περιβάλλον, όποια κι αν είναι τα κεφαλαία', () => {
  const normal = starter.launchEnv(false, {
    Data_Dir: 'C:\\επίδειξη',
    ELECTRON_RUN_AS_NODE: '1',
    KEEP: 'ναι',
  });
  assert.equal(normal.DATA_DIR, undefined);
  assert.equal(normal.Data_Dir, undefined);
  assert.equal(normal.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(normal.KEEP, 'ναι');

  const demo = starter.launchEnv(true, { data_dir: 'C:\\αλλού' });
  assert.equal(demo.DATA_DIR, starter.DEMO_DIR);
  assert.equal(Object.keys(demo).filter((key) => key.toLowerCase() === 'data_dir').length, 1);
});

test('μόνο το demo στην εντολή εκκίνησης ανοίγει την επίδειξη', () => {
  assert.equal(starter.isDemoArg(['node', 'start-app.cjs']), false);
  assert.equal(starter.isDemoArg(['node', 'start-app.cjs', 'demo']), true);
  assert.equal(starter.isDemoArg(['node', 'start-app.cjs', 'Demo']), true);
  assert.equal(starter.isDemoArg(['node', 'start-app.cjs', '--no-sandbox']), false);
});
