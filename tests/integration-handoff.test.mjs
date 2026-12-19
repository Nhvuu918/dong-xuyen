import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessIntegration } from '../scripts/integration-handoff.mjs';

function job(name, databaseId = 10, event = 'pull_request') {
  return { name, status: 'COMPLETED', conclusion: 'SUCCESS',
    checkSuite: { workflowRun: { databaseId, event, workflow: { name: 'Platform quality gates' } } } };
}
function pr(nodes = [job('application-acceptance'), job('database-migrations')]) {
  return { headRefOid: 'head', baseRefName: 'integration/62', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
    reviewThreads: { nodes: [], pageInfo: {} },
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes, pageInfo: {} } } } }] } };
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
