import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const winLongPath = require('../../public/winLongPath.js');

test('η μεγάλη διαδρομή των Windows μένει ορατή', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'long-pdf-'));
  const folder = `${'ΒΙΟΚΛΙΜΑΤΙΚΗ ΑΝΑΒΑΘΜΙΣΗ '.repeat(6)}ΤΜΗΜΑΤΟΣ`;
  const nested = path.join(root, folder, folder);
  const filePath = path.join(nested, '03-09-2024.pdf');
  fs.mkdirSync(winLongPath.toWinLongPath(path.join(root, folder)));
  fs.mkdirSync(winLongPath.toWinLongPath(nested));
  fs.writeFileSync(winLongPath.toWinLongPath(filePath), '%PDF-1.4 δοκιμή');
  assert.equal(filePath.length > 260, true);
  assert.equal(winLongPath.exists(filePath), true);
  assert.match(winLongPath.toWinLongPath(filePath), /^\\\\\?\\/);
  fs.rmSync(winLongPath.toWinLongPath(root), { recursive: true, force: true });
});
