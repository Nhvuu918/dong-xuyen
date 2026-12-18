import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateStagingDatabaseUrl } from '../scripts/verify-staging-target.mjs';

const projectRef = 'abcdefghijklmnopqrst';
const direct = `postgresql://postgres:secret@db.${projectRef}.supabase.co:5432/postgres?sslmode=require`;
const pooler = `postgresql://postgres.${projectRef}:secret@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=verify-full`;

test('accepts a direct TLS connection bound to the confirmed Supabase project', () => {
  const result = validateStagingDatabaseUrl(direct, projectRef);
  assert.equal(result.connectionKind, 'direct');
  assert.equal(result.projectRef, projectRef);
  assert.equal(result.database, 'postgres');
});

test('accepts a Supabase session-pooler connection whose username binds the project ref', () => {
  const result = validateStagingDatabaseUrl(pooler, projectRef);
  assert.equal(result.connectionKind, 'pooler');
  assert.equal(result.host, 'aws-0-ap-southeast-1.pooler.supabase.com');
});

test('rejects a direct database URL belonging to a different project', () => {
  const wrong = direct.replace(projectRef, 'zyxwvutsrqponmlkjihg');
  assert.throws(() => validateStagingDatabaseUrl(wrong, projectRef), /does not identify/);
});

test('rejects a pooler URL whose username belongs to another project', () => {
  const wrong = pooler.replace(`postgres.${projectRef}`, 'postgres.zyxwvutsrqponmlkjihg');
  assert.throws(() => validateStagingDatabaseUrl(wrong, projectRef), /does not identify/);
});

test('rejects missing TLS enforcement', () => {
  assert.throws(() => validateStagingDatabaseUrl(direct.replace('?sslmode=require', ''), projectRef), /must require TLS/);
});

test('rejects non-PostgreSQL protocols and unexpected database names', () => {
  assert.throws(() => validateStagingDatabaseUrl(direct.replace('postgresql://', 'https://'), projectRef), /protocol/);
  assert.throws(() => validateStagingDatabaseUrl(direct.replace('/postgres?', '/template1?'), projectRef), /postgres database/);
});

test('rejects malformed project refs and malformed connection strings without echoing secrets', () => {
  assert.throws(() => validateStagingDatabaseUrl(direct, 'production'));
  assert.throws(() => validateStagingDatabaseUrl('not-a-url', projectRef), /valid PostgreSQL URL/);
});

test('rejects libpq query overrides and duplicate TLS parameters', () => {
  assert.throws(() => validateStagingDatabaseUrl(`${direct}&host=db.production.supabase.co`, projectRef), /connection overrides/);
  assert.throws(() => validateStagingDatabaseUrl(`${direct}&sslmode=disable`, projectRef), /connection overrides/);
});

test('rejects a non-session-pooler port for SQL acceptance', () => {
  assert.throws(() => validateStagingDatabaseUrl(pooler.replace(':5432/', ':6543/'), projectRef), /port 5432/);
});

test('CLI never prints the database password or full connection string on rejection', () => {
  const secretUrl = `postgresql://postgres:do-not-print-this@db.zyxwvutsrqponmlkjihg.supabase.co:5432/postgres?sslmode=require`;
  const script = fileURLToPath(new URL('../scripts/verify-staging-target.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: { ...process.env, STAGING_PROJECT_REF: projectRef, STAGING_DATABASE_URL: secretUrl },
  });
  const output = `${result.stdout}${result.stderr}`;
  assert.equal(result.status, 1);
  assert.equal(output.includes('do-not-print-this'), false);
  assert.equal(output.includes(secretUrl), false);
});
