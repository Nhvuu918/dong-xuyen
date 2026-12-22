import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decryptDump, encryptDump, verifySqlDumpBytes } from '../scripts/backup-encrypted.mjs';

test('encrypted backup roundtrip verifies integrity and rejects wrong passphrase or tampering', () => {
  const sample = Buffer.from('-- PostgreSQL database dump\nCREATE TABLE public.t(id int);\n');
  const pass = 'unit-test-passphrase-123456';
  const archive = encryptDump(sample, pass);
  assert.equal(archive.includes(sample), false);
  const restored = decryptDump(archive, pass);
  assert.deepEqual(restored, sample);
  assert.equal(verifySqlDumpBytes(restored), true);
  assert.throws(() => decryptDump(archive, 'wrong-passphrase-123456'));
  const tampered = Buffer.from(archive);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => decryptDump(tampered, pass));
  assert.throws(() => encryptDump(sample, 'short'));
});

test('Studio permanent deletion stays disabled unless DX_ALLOW_PERMANENT_DELETE=true', () => {
  const source = readFileSync(new URL('../app/studio/members/actions.ts', import.meta.url), 'utf8');
  const guardIdx = source.indexOf("process.env.DX_ALLOW_PERMANENT_DELETE !== 'true'");
  const beginIdx = source.indexOf("dx_admin_begin_deletion");
  assert.ok(guardIdx > 0 && beginIdx > guardIdx, 'env guard must run before dx_admin_begin_deletion');
});
