import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { base, repo } from '../scripts/integration-handoff.mjs';
import { checkDeployment, releaseBlockers, resolveReleaseTarget, verifiedRun } from '../scripts/release-evidence.mjs';

const sha = 'a'.repeat(40);
const main = 'b'.repeat(40);
const manifest = { runtime_version: 'v1', migration_level: 51, production_ready: true,
  hosted_rollback_status: 'PASS', hosted_rollback_evidence_commit: main, hosted_staging_status: 'PASS' };
const rc = { headRefOid: sha, baseRefOid: main, number: 11, confirmed: true, ready: true };
const passed = { status: 'completed', conclusion: 'success' };
const run = { ...passed, event: 'pull_request', path: '.github/workflows/quality.yml',
  head_repository: { full_name: repo }, head_branch: base, head_sha: sha, id: 432, run_attempt: 2,
  pull_requests: [{ number: 11, head: { sha }, base: { ref: 'main', sha: main } }] };
const job = name => ({ ...passed, name, head_sha: sha, run_id: run.id, run_attempt: run.run_attempt });
const jobs = [job('application-acceptance'), job('database-migrations')];

test('RC quality checks require the current repository, PR pair and one complete attempt', () => {
  const check = (patch, items = jobs) => verifiedRun({ ...run, ...patch }, items, 'pull_request', sha, rc);
  assert.equal(check({}), true);
  for (const patch of [{ head_branch: 'main' }, { head_sha: main }, { head_repository: { full_name: 'another/repo' } },
    { pull_requests: [] }, { event: 'push' }, { run_attempt: 3 }, { conclusion: 'failure' }]) assert.equal(check(patch), false);
  for (const patch of [{ run_id: 433 }, { run_attempt: 1 }, { head_sha: main }, { conclusion: 'skipped' }]) {
    assert.equal(check({}, [jobs[0], { ...jobs[1], ...patch }]), false);
  }
  assert.equal(check({}, [...jobs, jobs[0]]), false);
  assert.equal(verifiedRun(run, jobs, 'pull_request', sha, { ...rc, baseRefOid: sha }), false);
  assert.equal(verifiedRun({ ...run, event: 'push' }, jobs, 'push', sha), true);
});

test('a successful dry-run or partial staging run never counts as full acceptance', () => {
  const workflow = readFileSync(new URL('../.github/workflows/staging-acceptance.yml', import.meta.url), 'utf8');
  const steps = [...workflow.matchAll(/^      - name: (.+)$/gm)].map(([, name]) => ({ ...passed, name }));
  const staging = { ...run, path: '.github/workflows/staging-acceptance.yml', event: 'workflow_dispatch' };
  const check = items => verifiedRun(staging, [{ ...job('staging-acceptance'), steps: items }], 'workflow_dispatch', sha);
  assert.equal(check(steps), true);
  for (const step of steps.slice(-4)) {
    assert.equal(check(steps.map(item => item === step ? { ...step, conclusion: 'skipped' } : item)), false);
    assert.equal(check(steps.filter(item => item !== step)), false);
  }
  assert.equal(check(undefined), false);
  assert.match(workflow, /persist-credentials: false\s+fetch-depth: 0/);
  assert.equal(workflow.match(/uses: \S+@[a-f0-9]{40} /g)?.length, 3);
});

test('build metadata accepts only a full revision and gives Vercel precedence', async () => {
  const env = { ...process.env };
  try {
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    process.env.DX_BUILD_COMMIT = sha;
    const build = async key => (await import('../next.config.ts?' + key)).default.env.DX_RELEASE_BUILD;
    assert.equal(await build('manual'), createHash('sha256').update(sha).digest('hex'));
    process.env.VERCEL_GIT_COMMIT_SHA = main;
    assert.equal(await build('vercel'), createHash('sha256').update(main).digest('hex'));
    process.env.VERCEL_GIT_COMMIT_SHA = 'invalid environment data';
    assert.equal(await build('invalid'), '');
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    delete process.env.DX_BUILD_COMMIT;
    assert.equal(await build('missing'), '');
  } finally {
    for (const key of ['VERCEL_GIT_COMMIT_SHA', 'DX_BUILD_COMMIT']) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  }
});

test('the same runtime version cannot mask a stale build or an unhealthy database', () => {
  const build = createHash('sha256').update(sha).digest('hex');
  const health = { service: 'dong-xuyen', version: 'v1', status: 'ok', build };
  const ready = { version: 'v1', expected_version: 'v1', status: 'ready', migration_level: 51, build,
    checks: { supabase: true, storage_credentials: true, app_origin: true, database_schema: true, release_contract: true } };
  const check = (h, r) => checkDeployment({ ...health, ...h }, { ...ready, ...r }, manifest, sha);
  assert.equal(check().build, 'MATCH');
  assert.equal(check().healthy && check().ready, true);
  assert.equal(check({ build: undefined }).build, 'UNKNOWN');
  assert.equal(check({}, { build: 'old' }).build, 'MISMATCH');
  assert.equal(check({ version: 'v0' }).healthy, false);
  for (const patch of [{ status: 'not_ready' }, { migration_level: 50 }, { checks: {} }, { expected_version: 'v2' }]) {
    assert.equal(check({}, patch).ready, false);
  }
});

test('manifest flags alone cannot certify the RC, a changed checkout or missing manual evidence', () => {
  const success = { status: 'PASS' };
  const state = { main, integration: sha, checkout: sha, clean: true, rc, push: success, pr: success, staging: success,
    deployment: { healthy: true, ready: true, build: 'MATCH' } };
  assert.deepEqual(releaseBlockers(manifest, state), []);
  assert.ok(releaseBlockers(manifest).length);
  for (const patch of [{ clean: false }, { checkout: main }, { main: sha }, { rc: null }, { rc: { ...rc, confirmed: false } },
    { rc: { ...rc, ready: false } }, { push: {} }, { pr: {} }, { staging: { status: 'STALE' } },
    { deployment: { ...state.deployment, build: 'UNKNOWN' } }]) {
    assert.ok(releaseBlockers(manifest, { ...state, ...patch }).length);
  }
  for (const patch of [{ production_ready: false }, { hosted_staging_status: 'BLOCKED' },
    { hosted_rollback_evidence_commit: null }]) assert.ok(releaseBlockers({ ...manifest, ...patch }, state).length);
});

test('release target resolves main without requiring legacy integration/62 PR state', () => {
  assert.deepEqual(resolveReleaseTarget({}, {}), { branch: 'main', site: 'https://dong-xuyen-staging.vercel.app' });
  assert.deepEqual(
    resolveReleaseTarget({ release_branch: 'main' }, { DX_RELEASE_SITE: 'https://dong-xuyen.example' }),
    { branch: 'main', site: 'https://dong-xuyen.example' },
  );
  const success = { status: 'PASS' };
  const mainState = {
    branch: 'main', main, integration: main, checkout: main, clean: true, rc: null,
    push: success, pr: { status: 'NOT_APPLICABLE' }, staging: success,
    deployment: { healthy: true, ready: true, build: 'MATCH' },
  };
  assert.deepEqual(releaseBlockers(manifest, mainState), []);
  const wrongBranch = releaseBlockers(manifest, { ...mainState, checkout: sha });
  assert.ok(wrongBranch.some(item => item.includes('main tip')));
  assert.equal(wrongBranch.some(item => item.includes('integration/62')), false);
});
