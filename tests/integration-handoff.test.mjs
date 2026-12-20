import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessIntegration, matchesRun, handoffTask } from '../scripts/integration-handoff.mjs';

test('only the designated iteration 62 task can open a technical PR from the manifest', () => {
  const branch = 'integration/62k-release-evidence';
  const handoff = { branch, title: 'Check release evidence', prerequisite: 10 };
  const manifest = { engineering_iteration: 62, handoff };
  assert.deepEqual(handoffTask(branch, manifest), handoff);
  assert.equal(handoffTask('integration/62h-engineering-automation', manifest).prerequisite, 7);
  assert.equal(handoffTask('integration/62x-other', manifest), undefined);
  for (const name of ['main', 'integration/62', 'integration/63x-other', 'backend/62']) {
    assert.equal(handoffTask(name, { ...manifest, handoff: { ...handoff, branch: name } }), undefined);
  }
  for (const patch of [{ prerequisite: 0 }, { title: '--help' }, { title: 'test\ninvalid' }]) {
    assert.equal(handoffTask(branch, { ...manifest, handoff: { ...handoff, ...patch } }), undefined);
  }
});

function job(name, databaseId = 10, event = 'pull_request') {
  return { name, status: 'COMPLETED', conclusion: 'SUCCESS',
    checkSuite: { workflowRun: { databaseId, event, workflow: { name: 'Platform quality gates' } } } };
}
function pr(nodes = [job('application-acceptance'), job('database-migrations')]) {
  return { number: 8, state: 'OPEN', headRefOid: 'head', headRef: { target: { oid: 'head' } },
    baseRefOid: 'base', baseRef: { target: { oid: 'base' } }, baseRefName: 'integration/62', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
    reviewThreads: { nodes: [], pageInfo: {} },
    commits: { nodes: [{ commit: { oid: 'head', statusCheckRollup: { state: 'SUCCESS', contexts: { nodes, pageInfo: {} } } } }] } };
}

test('integration status requires both PR jobs on one current run, never a green push or old run', () => {
  assert.deepEqual(assessIntegration(pr(), 'head', true, true).blockers, []);
  const status = assessIntegration(pr([job('application-acceptance'), job('database-migrations', 9),
    job('database-migrations', 11, 'push')]), 'head', true, true);
  assert.match(status.ci, /runs\/10$/);
  assert.match(status.blockers.join(), /database-migrations/);
  const failed = { ...job('database-migrations'), conclusion: 'FAILURE' };
  assert.ok(assessIntegration(pr([job('application-acceptance'), failed]), 'head', true, true).blockers.length);
});

test('draft, another branch, missing prerequisites, stale base and unresolved reviews block handoff', () => {
  for (const patch of [{ isDraft: true }, { isCrossRepository: true }, { headRefOid: 'old' }, { baseRefName: 'main' },
    { mergeable: 'UNKNOWN' }, { reviewDecision: 'CHANGES_REQUESTED' }, { reviewThreads: { nodes: [{ isResolved: false }], pageInfo: {} } }]) {
    assert.ok(assessIntegration({ ...pr(), ...patch }, 'head', true, true).blockers.length);
  }
  assert.equal(assessIntegration(pr(), 'head', false, false).blockers.length, 2);
});

test('live GitHub branch tips take precedence over a stale PR snapshot', () => {
  // After #7 merged GitHub still reported the old baseRefOid and CLEAN on #8.
  const stale = pr();
  stale.baseRef.target.oid = 'merge-7';
  assert.ok(assessIntegration(stale, 'head', true, true).blockers.length);
  for (const patch of [{ headRef: { target: { oid: 'another' } } }, { baseRef: null }, { state: 'MERGED' }]) {
    assert.ok(assessIntegration({ ...pr(), ...patch }, 'head', true, true).blockers.length);
  }
});

test('pending or failed overall checks and a different checked commit block integration', () => {
  for (const state of ['PENDING', 'FAILURE', 'ERROR']) {
    const sample = pr();
    sample.commits.nodes[0].commit.statusCheckRollup.state = state;
    assert.ok(assessIntegration(sample, 'head', true, true).blockers.length);
  }
  const sample = pr();
  sample.commits.nodes[0].commit.oid = 'another';
  assert.ok(assessIntegration(sample, 'head', true, true).blockers.length);
});

test('successful run must match the PR number, workflow and both revisions', () => {
  const pair = { number: 8, base: { ref: 'integration/62', sha: 'base' }, head: { sha: 'head' } };
  const run = { event: 'pull_request', path: '.github/workflows/quality.yml', head_sha: 'head',
    status: 'completed', conclusion: 'success', pull_requests: [pair] };
  assert.equal(matchesRun(run, pr()), true);
  for (const patch of [{ event: 'push' }, { path: 'another.yml' }, { status: 'queued' },
    { conclusion: 'failure' }, { head_sha: 'new' }, { pull_requests: [] },
    { pull_requests: [{ ...pair, number: 7 }] }, { pull_requests: [{ ...pair, base: { ...pair.base, sha: 'previous' } }] }]) {
    assert.equal(matchesRun({ ...run, ...patch }, pr()), false);
  }
});
