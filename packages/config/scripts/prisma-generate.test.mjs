import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { generateClient, stampFor, withLock } from './prisma-generate.mjs';

const roots = [];
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'digimart-prisma-'));
  roots.push(dir);
  return dir;
};
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A package folder with a fake @prisma/client, a schema, and a place for the generated client. */
function project({ version = '6.0.0', schema = 'model A {}\n' } = {}) {
  const root = temp();
  const pkg = join(root, 'pkg');
  const client = join(pkg, 'node_modules', '@prisma', 'client');
  mkdirSync(client, { recursive: true });
  mkdirSync(join(pkg, 'prisma'), { recursive: true });
  writeFileSync(join(pkg, 'package.json'), '{"name":"pkg"}');
  writeFileSync(
    join(client, 'package.json'),
    JSON.stringify({ name: '@prisma/client', version, main: 'default.js' }),
  );
  writeFileSync(join(client, 'default.js'), '');
  writeFileSync(join(pkg, 'prisma', 'schema.prisma'), schema);
  const generated = join(pkg, 'node_modules', '.prisma', 'client');
  return { root, pkg, client, generated, lockDir: join(root, 'lock') };
}

/** A fake `prisma generate` that writes the client like the real one and counts its calls. */
function fakePrisma(generated, status = 0) {
  const calls = [];
  const run = (schema, cwd) => {
    calls.push({ schema, cwd });
    if (status === 0) {
      mkdirSync(generated, { recursive: true });
      writeFileSync(join(generated, 'index.js'), '// generated');
    }
    return status;
  };
  return { run, calls };
}

describe('withLock', () => {
  it('runs the task and releases the lock afterwards, also when the task throws', () => {
    const lockDir = join(temp(), 'lock');
    assert.equal(
      withLock(lockDir, () => 'done'),
      'done',
    );
    assert.equal(existsSync(lockDir), false);
    assert.throws(
      () =>
        withLock(lockDir, () => {
          throw new Error('boom');
        }),
      /boom/,
    );
    assert.equal(existsSync(lockDir), false);
  });

  it('waits while somebody else holds the lock, then runs', () => {
    const lockDir = join(temp(), 'lock');
    mkdirSync(lockDir);
    const pauses = [];
    const order = [];
    withLock(lockDir, () => order.push('task'), {
      pause: () => {
        pauses.push(1);
        // The other process finishes during the third wait.
        if (pauses.length === 3) rmSync(lockDir, { recursive: true });
      },
    });
    assert.equal(pauses.length, 3);
    assert.deepEqual(order, ['task']);
  });

  it('breaks a lock that a dead process left behind', () => {
    const lockDir = join(temp(), 'lock');
    mkdirSync(lockDir);
    const old = new Date(Date.now() - 10 * 60_000);
    utimesSync(lockDir, old, old);
    const ran = [];
    withLock(lockDir, () => ran.push(1), { pause: () => assert.fail('should not wait') });
    assert.deepEqual(ran, [1]);
  });

  it('gives up waiting after a long time and takes the lock over', () => {
    const lockDir = join(temp(), 'lock');
    mkdirSync(lockDir);
    let clock = 0;
    const ran = [];
    withLock(lockDir, () => ran.push(1), {
      waitMs: 1000,
      staleMs: 10 ** 9,
      now: () => clock,
      pause: (ms) => {
        clock += ms * 10;
      },
    });
    assert.deepEqual(ran, [1]);
  });
});

describe('stampFor', () => {
  it('depends on the schema text and the client version, not on line endings', () => {
    assert.equal(stampFor('a\r\nb', '6.0.0'), stampFor('a\nb', '6.0.0'));
    assert.notEqual(stampFor('a', '6.0.0'), stampFor('b', '6.0.0'));
    assert.notEqual(stampFor('a', '6.0.0'), stampFor('a', '6.1.0'));
  });
});

describe('generateClient', () => {
  const messages = [];
  const log = (message) => messages.push(message);

  it('generates the first time and skips while nothing has changed', () => {
    const p = project();
    const { run, calls } = fakePrisma(p.generated);
    const args = { schema: 'prisma/schema.prisma', from: p.pkg, lockDir: p.lockDir, run, log };
    assert.equal(generateClient(args), 0);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { schema: 'prisma/schema.prisma', cwd: p.pkg });
    assert.equal(generateClient(args), 0);
    assert.equal(generateClient(args), 0);
    assert.equal(calls.length, 1, 'an up-to-date client is not generated again');
    assert.match(messages.at(-1), /up to date/);
  });

  it('generates again when the schema changes, or the client version does', () => {
    const p = project();
    const { run, calls } = fakePrisma(p.generated);
    const args = { schema: 'prisma/schema.prisma', from: p.pkg, lockDir: p.lockDir, run, log };
    generateClient(args);
    writeFileSync(join(p.pkg, 'prisma', 'schema.prisma'), 'model A {}\nmodel B {}\n');
    generateClient(args);
    assert.equal(calls.length, 2);
    writeFileSync(
      join(p.client, 'package.json'),
      JSON.stringify({ name: '@prisma/client', version: '6.1.0', main: 'default.js' }),
    );
    generateClient(args);
    assert.equal(calls.length, 3);
  });

  it('generates when the client folder is missing or was never stamped', () => {
    const p = project();
    const { run, calls } = fakePrisma(p.generated);
    const args = { schema: 'prisma/schema.prisma', from: p.pkg, lockDir: p.lockDir, run, log };
    // A client generated by hand (no stamp): not trusted, so it is generated once more.
    mkdirSync(p.generated, { recursive: true });
    writeFileSync(join(p.generated, 'index.js'), '// by hand');
    generateClient(args);
    assert.equal(calls.length, 1);
    rmSync(p.generated, { recursive: true });
    generateClient(args);
    assert.equal(calls.length, 2);
  });

  it('does not stamp a failed generate, so the next run tries again', () => {
    const p = project();
    const failing = fakePrisma(p.generated, 1);
    const args = { schema: 'prisma/schema.prisma', from: p.pkg, lockDir: p.lockDir, log };
    assert.equal(generateClient({ ...args, run: failing.run }), 1);
    assert.equal(existsSync(join(p.generated, '.digimart-stamp')), false);
    const working = fakePrisma(p.generated);
    assert.equal(generateClient({ ...args, run: working.run }), 0);
    assert.equal(working.calls.length, 1);
  });

  it('generates anyway when forced', () => {
    const p = project();
    const { run, calls } = fakePrisma(p.generated);
    const args = { schema: 'prisma/schema.prisma', from: p.pkg, lockDir: p.lockDir, run, log };
    generateClient(args);
    generateClient({ ...args, force: true });
    assert.equal(calls.length, 2);
  });

  it('writes the stamp next to the generated client and releases the lock', () => {
    const p = project();
    const { run } = fakePrisma(p.generated);
    generateClient({ schema: 'prisma/schema.prisma', from: p.pkg, lockDir: p.lockDir, run, log });
    const stamp = readFileSync(join(p.generated, '.digimart-stamp'), 'utf8').trim();
    assert.equal(stamp, stampFor('model A {}\n', '6.0.0'));
    assert.equal(existsSync(p.lockDir), false);
  });

  it('never overlaps two generates: the second waits for the first to finish', () => {
    const p = project();
    const events = [];
    const slow = (_schema, _cwd) => {
      events.push('start');
      // While this generate runs, a second caller tries to start (the lock is held).
      assert.equal(existsSync(p.lockDir), true);
      mkdirSync(p.generated, { recursive: true });
      writeFileSync(join(p.generated, 'index.js'), '// generated');
      events.push('end');
      return 0;
    };
    generateClient({
      schema: 'prisma/schema.prisma',
      from: p.pkg,
      lockDir: p.lockDir,
      run: slow,
      log,
    });
    generateClient({
      schema: 'prisma/schema.prisma',
      from: p.pkg,
      lockDir: p.lockDir,
      run: slow,
      log,
    });
    assert.deepEqual(events, ['start', 'end']);
  });
});
