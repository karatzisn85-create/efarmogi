import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const email = require('../../public/taskAssignmentEmailService.js');

test('το τελευταίο αρχείο της εκκρεμότητας μπαίνει συνημμένο, όχι μόνο ο τίτλος', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const filePath = path.join(dir, 'report (3).pdf');
  fs.writeFileSync(filePath, '%PDF-1.4 δοκιμή');
  const item = {
    files: [
      {
        name: 'report (3).pdf',
        path: filePath,
        uploadedAt: '2026-12-01T09:33:00.000Z',
        uploadedBy: 'superadmin',
        size: fs.statSync(filePath).size
      }
    ],
    comments: [
      {
        createdAt: '2026-12-01T09:28:00.000Z',
        author: 'kavvou',
        text: 'Εντάξει',
        via: 'app',
        files: []
      }
    ]
  };
  const mail = email.collectPendingMailFiles(item);
  assert.deepEqual(mail.skipped, []);
  assert.equal(mail.attached.length, 1);
  assert.equal(mail.attached[0].filename, 'report (3).pdf');
  assert.equal(mail.attached[0].path, filePath);
  const html = email.buildPendingThreadHtml(item, [], mail);
  assert.match(html, /Συνημμένο σε αυτό το email: report \(3\)\.pdf/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('νεότερο μήνυμα χωρίς αρχείο δεν ξαναστέλνει παλιό αρχείο', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const filePath = path.join(dir, 'παλιο.pdf');
  fs.writeFileSync(filePath, '%PDF-1.4 παλιο');
  const item = {
    files: [{
      name: 'παλιο.pdf',
      path: filePath,
      uploadedAt: '2026-12-01T09:00:00.000Z',
      uploadedBy: 'superadmin'
    }],
    comments: [{
      createdAt: '2026-12-01T09:40:00.000Z',
      author: 'superadmin',
      text: 'μόνο κείμενο',
      via: 'app',
      files: []
    }]
  };
  const mail = email.collectPendingMailFiles(item);
  assert.equal(mail.attached.length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('πολλά αρχεία που μπήκαν μαζί φεύγουν όλα συνημμένα', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-mail-'));
  const first = path.join(dir, 'ena.pdf');
  const second = path.join(dir, 'dyo.pdf');
  fs.writeFileSync(first, '%PDF-1.4 ena');
  fs.writeFileSync(second, '%PDF-1.4 dyo');
  const item = {
    files: [
      { id: 'a', name: 'ena.pdf', path: first, uploadedAt: '2026-12-01T09:33:00.100Z', uploadedBy: 'superadmin' },
      { id: 'b', name: 'dyo.pdf', path: second, uploadedAt: '2026-12-01T09:33:00.900Z', uploadedBy: 'superadmin' }
    ],
    comments: []
  };
  const onlyLatest = email.collectPendingMailFiles(item);
  assert.deepEqual(onlyLatest.attached.map((file) => file.filename), ['dyo.pdf']);
  const both = email.collectPendingMailFiles(item, ['a', 'b']);
  assert.deepEqual(both.attached.map((file) => file.filename), ['ena.pdf', 'dyo.pdf']);
  const html = email.buildPendingThreadHtml(item, [], both);
  assert.match(html, /Συνημμένο σε αυτό το email: ena\.pdf/);
  assert.match(html, /Συνημμένο σε αυτό το email: dyo\.pdf/);
  fs.rmSync(dir, { recursive: true, force: true });
});
