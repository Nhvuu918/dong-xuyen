// Run from a trusted developer checkout. No write token or PR code runs in a privileged workflow.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const repo = 'Nhvuu918/dong-xuyen';
const base = 'integration/62';
const gates = ['application-acceptance', 'database-migrations'];

export function assessIntegration(pr, head, baseIncluded, prerequisiteMerged) {
  const blockers = [];
  if (pr.headRefOid !== head || pr.baseRefName !== base || pr.isCrossRepository) blockers.push('Check the PR repository, base and head SHA.');
  if (!prerequisiteMerged) blockers.push('Wait for Anti to integrate PR #7 before promoting 62H.');
  if (!baseIncluded) blockers.push('Merge the latest integration/62 and rerun CI.');
  if (pr.isDraft) blockers.push('Complete review and mark the PR ready.');
  if (pr.mergeable !== 'MERGEABLE' || pr.mergeStateStatus !== 'CLEAN') blockers.push('Resolve conflicts and outstanding GitHub requirements.');
  if (pr.reviewDecision && pr.reviewDecision !== 'APPROVED') blockers.push('Complete required reviews.');
  if (pr.reviewThreads.pageInfo.hasNextPage || pr.reviewThreads.nodes.some(t => !t.isResolved)) blockers.push('Check all review threads and resolve outstanding conversations.');
  const contexts = pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts;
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
  return { ci: runId ? 'https://github.com/' + repo + '/actions/runs/' + runId : null, blockers };
}

const query = `query($head:String!) {
  repository(owner:"Nhvuu918", name:"dong-xuyen") {
    autoMergeAllowed
    prerequisite: pullRequest(number:7) { merged }
    pullRequests(first:2, states:OPEN, headRefName:$head, baseRefName:"integration/62") {
      nodes {
        url headRefOid baseRefOid baseRefName isCrossRepository isDraft mergeable mergeStateStatus reviewDecision
        reviewThreads(first:100) { pageInfo { hasNextPage } nodes { isResolved } }
        commits(last:1) { nodes { commit {
          statusCheckRollup { contexts(first:100) { pageInfo { hasNextPage } nodes {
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
  if (branch !== 'integration/62h-engineering-automation' || run('git', 'status', '--porcelain')) {
    throw new Error('Use a clean, committed 62H checkout.');
  }
  const remote = run('gh', 'api', 'repos/' + repo + '/branches/' + encodeURIComponent(branch), '--jq', '.commit.sha');
  if (head !== remote) throw new Error('Push 62H and verify its remote SHA first.');
  const read = () => JSON.parse(run('gh', 'api', 'graphql', '-f', 'query=' + query, '-f', 'head=' + branch)).data.repository;
  let info = read();
  if (!info.pullRequests.nodes.length && process.argv.includes('--open')) {
    run('npm', 'run', 'verify:release:strict');
    console.log(run('gh', 'pr', 'create', '--repo', repo, '--draft', '--head', branch, '--base', base,
      '--title', '62H — Studio validation, database regression and release automation',
      '--body', 'Depends on #7. See CHECKPOINT.md and CODEX_TAKEOVER_HANDOFF.md. Integration only. Hosted acceptance and rollback evidence remain required before promotion.'));
    info = read();
  }
  if (info.pullRequests.nodes.length !== 1) throw new Error('Expected one open 62H PR to integration/62. Use --open to create a missing draft.');
  const [pr] = info.pullRequests.nodes;
  const included = run('git', 'merge-base', pr.baseRefOid, head) === pr.baseRefOid;
  const { ci, blockers } = assessIntegration(pr, head, included, info.prerequisite.merged);
  console.log(JSON.stringify({ branch, head, base, baseSha: pr.baseRefOid, pr: pr.url, ci, nativeAutoMergeAllowed: info.autoMergeAllowed,
    checks: blockers.length ? 'BLOCKED' : 'PASS', blockers }, null, 2));
  if (blockers.length) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) handoff();
