// Run from a trusted developer checkout. No write token or PR code runs in a privileged workflow.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const repo = 'Nhvuu918/dong-xuyen';
export const base = 'integration/62';
const work = new Map([
  ['integration/62h-engineering-automation', { prerequisite: 7, title: '62H — Studio validation, database regression and release automation' }],
  ['integration/62i-consolidation', { prerequisite: 8, title: '62I — Verify live integration refs and record the 62G/62H baseline' }],
]);
export const gates = ['application-acceptance', 'database-migrations'];

export function handoffTask(branch, manifest) {
  if (work.has(branch)) return work.get(branch);
  const task = manifest.handoff;
  if (manifest.engineering_iteration === 62 && task?.branch === branch &&
      /^integration\/62[a-z]-[a-z0-9-]+$/.test(branch) &&
      Number.isSafeInteger(task.prerequisite) && task.prerequisite > 0 &&
      typeof task.title === 'string' && /^[^\r\n-][^\r\n]{1,180}$/.test(task.title)) return task;
}

export function assessIntegration(pr, head, baseIncluded, prerequisiteMerged) {
  const blockers = [];
  if (pr.state !== 'OPEN' || pr.headRefOid !== head || pr.headRef?.target?.oid !== head ||
      pr.baseRefName !== base || pr.isCrossRepository) blockers.push('Check the open PR, repository, base and head SHA.');
  if (!prerequisiteMerged) blockers.push('Verify that the prerequisite merged into integration/62.');
  // The PR's baseRefOid may still describe the previous comparison after another PR lands.
  if (!pr.baseRef?.target?.oid || pr.baseRef.target.oid !== pr.baseRefOid || !baseIncluded) blockers.push('Merge the latest integration/62 and rerun CI.');
  if (pr.isDraft) blockers.push('Complete review and mark the PR ready.');
  if (pr.mergeable !== 'MERGEABLE' || pr.mergeStateStatus !== 'CLEAN') blockers.push('Resolve conflicts and outstanding GitHub requirements.');
  if (pr.reviewDecision && pr.reviewDecision !== 'APPROVED') blockers.push('Complete required reviews.');
  if (pr.reviewThreads.pageInfo.hasNextPage || pr.reviewThreads.nodes.some(t => !t.isResolved)) blockers.push('Check all review threads and resolve outstanding conversations.');
  const checked = pr.commits.nodes[0]?.commit;
  if (checked?.oid !== head || checked?.statusCheckRollup?.state !== 'SUCCESS') {
    blockers.push('Wait for the complete check rollup on the current head.');
  }
  const contexts = checked?.statusCheckRollup?.contexts;
  const runs = (contexts?.nodes ?? []).filter(job => {
    const run = job.checkSuite?.workflowRun;
    return run?.event === 'pull_request' && run.workflow?.name === 'Platform quality gates';
  });
  const runId = Math.max(0, ...runs.map(j => j.checkSuite.workflowRun.databaseId));
  const jobs = runs.filter(j => j.checkSuite.workflowRun.databaseId === runId);
  if (contexts?.pageInfo.hasNextPage) blockers.push('Review the full check list on GitHub.');
  for (const name of gates) {
    const matches = jobs.filter(j => j.name === name);
    if (matches.length !== 1 || matches[0].status !== 'COMPLETED' || matches[0].conclusion !== 'SUCCESS') {
      blockers.push('Require a successful PR check for ' + name + '.');
    }
  }
  return { runId, ci: runId ? 'https://github.com/' + repo + '/actions/runs/' + runId : null, blockers };
}

// A commit can have PR checks from another base or an earlier comparison.
export function matchesRun(run, pr, target = base) {
  return run.event === 'pull_request' && run.path === '.github/workflows/quality.yml' &&
    run.status === 'completed' && run.conclusion === 'success' && run.head_sha === pr.headRefOid &&
    Array.isArray(run.pull_requests) && run.pull_requests.some(item => item.number === pr.number && item.head?.sha === pr.headRefOid &&
      item.base?.ref === target && item.base.sha === pr.baseRefOid);
}

const query = `query($head:String!, $prerequisite:Int!) {
  repository(owner:"Nhvuu918", name:"dong-xuyen") {
    autoMergeAllowed
    integration: ref(qualifiedName:"refs/heads/integration/62") { target { oid } }
    prerequisite: pullRequest(number:$prerequisite) { merged baseRefName }
    pullRequests(first:2, headRefName:$head) {
      nodes {
        url number state mergeCommit { oid } headRefOid headRef { target { oid } } baseRefOid baseRef { target { oid } } baseRefName isCrossRepository isDraft mergeable mergeStateStatus reviewDecision
        reviewThreads(first:100) { pageInfo { hasNextPage } nodes { isResolved } }
        commits(last:1) { nodes { commit { oid
          statusCheckRollup { state contexts(first:100) { pageInfo { hasNextPage } nodes {
            ... on CheckRun { name conclusion status checkSuite { workflowRun { event workflow { name } databaseId } } }
          } } }
        } } }
      }
    }
  }
}`;

function handoff() {
  const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
  const branch = run('git', 'branch', '--show-current');
  const head = run('git', 'rev-parse', 'HEAD');
  const manifest = JSON.parse(readFileSync(new URL('../RELEASE_MANIFEST.json', import.meta.url), 'utf8'));
  const task = handoffTask(branch, manifest);
  if (!task || run('git', 'status', '--porcelain')) {
    throw new Error('Use a clean, committed integration task matching RELEASE_MANIFEST.json.');
  }
  const remote = run('gh', 'api', 'repos/' + repo + '/branches/' + encodeURIComponent(branch), '--jq', '.commit.sha');
  if (head !== remote) throw new Error('Push the branch and verify its remote SHA first.');
  const read = () => JSON.parse(run('gh', 'api', 'graphql', '-f', 'query=' + query, '-f', 'head=' + branch,
    '-F', 'prerequisite=' + task.prerequisite)).data.repository;
  let info = read();
  // Look across bases and states first. Retargeting or closing a PR must not silently create a duplicate.
  if (!info.pullRequests.nodes.length && process.argv.includes('--open')) {
    const tip = info.integration?.target?.oid;
    if (!info.prerequisite?.merged || info.prerequisite.baseRefName !== base ||
        !tip || tip === head || run('git', 'merge-base', tip, head) !== tip) {
      throw new Error('Verify the prerequisite and fetch and integrate the current base before opening a PR.');
    }
    run('npm', 'run', 'verify:release:strict');
    console.log(run('gh', 'pr', 'create', '--repo', repo, '--draft', '--head', branch, '--base', base,
      '--title', task.title, '--body', 'Depends on #' + task.prerequisite + '. Integration only. See CHECKPOINT.md and CODEX_TAKEOVER_HANDOFF.md.'));
    info = read();
  }
  if (info.pullRequests.nodes.length !== 1) throw new Error('Expected a unique PR for this branch. Check existing PRs before using --open.');
  const [pr] = info.pullRequests.nodes;
  const liveBase = pr.baseRef?.target?.oid;
  if (pr.state === 'MERGED' && !pr.isCrossRepository && pr.baseRefName === base && pr.headRefOid === head) {
    console.log(JSON.stringify({ branch, head, base, baseSha: liveBase, pr: pr.url,
      state: pr.state, mergeCommit: pr.mergeCommit?.oid }, null, 2));
    return;
  }
  const included = liveBase && liveBase === info.integration?.target?.oid &&
    liveBase === pr.baseRefOid && run('git', 'merge-base', liveBase, head) === liveBase;
  const prerequisiteMerged = info.prerequisite?.merged && info.prerequisite.baseRefName === base;
  const { runId, ci, blockers } = assessIntegration(pr, head, included, prerequisiteMerged);
  if (runId && !matchesRun(JSON.parse(run('gh', 'api', 'repos/' + repo + '/actions/runs/' + runId)), pr)) {
    blockers.push('Verify the completed quality workflow for this PR and exact base/head pair.');
  }
  console.log(JSON.stringify({ branch, head, base, baseSha: liveBase, comparisonBase: pr.baseRefOid, pr: pr.url, ci, nativeAutoMergeAllowed: info.autoMergeAllowed,
    checks: blockers.length ? 'BLOCKED' : 'PASS', blockers }, null, 2));
  if (blockers.length) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) handoff();
