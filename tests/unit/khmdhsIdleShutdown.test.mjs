import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const {
  createKhmdhsIdleShutdown,
  BACKUP_IDLE_SHUTDOWN_COMMENT,
} = require('../../public/khmdhsIdleShutdown.js');

test('η μαζική ανανέωση κρατά τον υπολογιστή ξύπνιο και τον αφήνει στο τέλος', () => {
  const started = [];
  const stopped = [];
  const powerSaveBlocker = {
    start(type) {
      const id = started.length + 1;
      started.push({ id, type });
      return id;
    },
    isStarted(id) { return started.some((s) => s.id === id) && !stopped.includes(id); },
    stop(id) { stopped.push(id); },
  };
  const svc = createKhmdhsIdleShutdown({ powerSaveBlocker, platform: 'win32' });
  svc.holdBatchAwake();
  assert.equal(svc.isBatchAwakeHeld(), true);
  assert.ok(started.some((s) => s.type === 'prevent-app-suspension'));
  svc.holdBatchAwake();
  assert.equal(started.length, 2);
  svc.releaseBatchAwake();
  assert.equal(svc.isBatchAwakeHeld(), false);
  assert.equal(stopped.length, 2);
});

test('το σβήσιμο μετά από αντίγραφο λέει ότι τελείωσε το αντίγραφο', async () => {
  let args = null;
  const spawn = () => {
    const child = {
      on(event, cb) {
        if (event === 'exit') cb(0);
      },
    };
    return child;
  };
  const wrapped = (cmd, argv) => {
    args = argv;
    return spawn(cmd, argv);
  };
  const sent = [];
  const svc = createKhmdhsIdleShutdown({
    platform: 'win32',
    spawn: wrapped,
    getMainWindow: () => ({
      isDestroyed: () => false,
      webContents: { send: (channel, payload) => sent.push({ channel, payload }) },
    }),
  });
  svc.arm({ purpose: 'backup' });
  const result = await svc.commit({ delaySec: 2, osDelaySec: 3 });
  assert.equal(result.shutdownScheduled, true);
  assert.match(args.join(' '), /αντίγραφο ασφαλείας/);
  assert.equal(args[args.length - 1], BACKUP_IDLE_SHUTDOWN_COMMENT);
  assert.equal(sent[0].payload.purpose, 'backup');
  await svc.disarm();
});

test('νέο σβήσιμο ακυρώνει το προηγούμενο προγραμματισμένο', async () => {
  const calls = [];
  const spawn = (_cmd, argv) => {
    calls.push(argv);
    return { on(event, cb) { if (event === 'exit') cb(0); } };
  };
  const svc = createKhmdhsIdleShutdown({ platform: 'win32', spawn });
  await svc.arm({ purpose: 'khmdhs' });
  const first = await svc.commit({ delaySec: 5, osDelaySec: 6 });
  assert.equal(first.shutdownScheduled, true);
  const second = await svc.arm({ purpose: 'backup' });
  assert.equal(second.success, true);
  assert.ok(calls.some((argv) => argv[0] === '/a'));
  await svc.disarm();
});

test('στους αυτόματους ελέγχους δεν καλείται shutdown.exe', async () => {
  let spawned = 0;
  const spawn = () => {
    spawned += 1;
    return { on() {} };
  };
  const svc = createKhmdhsIdleShutdown({
    platform: 'win32',
    spawn,
    skipOsShutdown: true,
  });
  svc.arm();
  const result = await svc.commit({ delaySec: 2, osDelaySec: 3 });
  assert.equal(result.success, true);
  assert.equal(result.shutdownScheduled, false);
  assert.equal(spawned, 0);
  await svc.disarm();
});
