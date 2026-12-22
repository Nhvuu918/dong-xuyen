import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { base, gates, matchesRun, repo } from './integration-handoff.mjs';

const defaultSite = 'https://dong-xuyen-staging.vercel.app';
const github = 'https://github.com/' + repo;
const stagingSteps = [
  'Show migration plan',
  'Apply migrations to staging only',
  'Run ordered SQL acceptance and report sanitized readiness',
  'Check two independent staging accounts in Chromium',
];

export function resolveReleaseTarget(manifest, env = process.env) {
  const branch = env.DX_RELEASE_BRANCH || manifest?.release_branch || 'main';
  const site = env.DX_RELEASE_SITE || defaultSite;
  return { branch, site };
}

const success = item => item?.status === 'completed' && item.conclusion === 'success';
const passedOnce = (items, name) => {
  const matches = items.filter(item => item.name === name);
  return matches.length === 1 && success(matches[0]);
};

// A dry-run, a partial rerun and an older green run cannot certify this candidate.
export function verifiedRun(run, jobs, event, sha, rc, expectedBranch = base) {
  const staging = event === 'workflow_dispatch';
  if (!success(run) || run.event !== event || run.head_branch !== expectedBranch || run.head_sha !== sha ||
      run.head_repository?.full_name !== repo || !Number.isSafeInteger(run.id) ||
      !Number.isSafeInteger(run.run_attempt) || !Array.isArray(jobs) ||
      run.path !== '.github/workflows/' + (staging ? 'staging-acceptance' : 'quality') + '.yml') return false;
  if (event === 'pull_request' && (!rc || !matchesRun(run, rc, 'main'))) return false;
  if (jobs.some(job => job.run_id !== run.id || job.run_attempt !== run.run_attempt || job.head_sha !== sha)) return false;
  if (!staging) return gates.every(name => passedOnce(jobs, name));
  const steps = jobs.find(job => job.name === 'staging-acceptance')?.steps;
  return passedOnce(jobs, 'staging-acceptance') && Array.isArray(steps) &&
    stagingSteps.every(name => passedOnce(steps, name));
}

export function checkDeployment(health, ready, manifest, sha, site = defaultSite) {
  const version = manifest.runtime_version;
  const expected = createHash('sha256').update(sha).digest('hex');
  return {
    site,
    healthy: health?.service === 'dong-xuyen' && health.status === 'ok' && health.version === version,
    ready: ready?.status === 'ready' && ready.version === version && ready.expected_version === version &&
      ready.migration_level === manifest.migration_level &&
      ['supabase', 'storage_credentials', 'app_origin', 'database_schema', 'release_contract']
        .every(key => ready.checks?.[key] === true),
    build: !health?.build || !ready?.build ? 'UNKNOWN' :
      health.build === expected && ready.build === expected ? 'MATCH' : 'MISMATCH',
  };
}

const query = `query($branch:String!) {
  repository(owner:"Nhvuu918", name:"dong-xuyen") {
    main: ref(qualifiedName:"refs/heads/main") { target { oid } }
    target: ref(qualifiedName:$branch) { target { oid } }
    work: pullRequests(first:20, states:OPEN, baseRefName:"integration/62") {
      pageInfo { hasNextPage }
      nodes { number headRefName headRefOid isCrossRepository isDraft }
    }
    pullRequests(first:2, states:OPEN, headRefName:"integration/62", baseRefName:"main") {
      nodes { number isDraft isCrossRepository headRefOid baseRefOid mergeable mergeStateStatus reviewDecision body
        reviewThreads(first:100) { pageInfo { hasNextPage } nodes { isResolved } }
      }
    }
  }
}`;

function read(cmd, ...args) {
  return execFileSync(cmd, args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
function api(path, ...args) {
  return JSON.parse(read('gh', 'api', '--hostname', 'github.com', path, ...args));
}
function snapshot(branch) {
  const data = api('graphql', '-f', 'query=' + query, '-f', 'branch=refs/heads/' + branch).data.repository;
  const main = data.main.target.oid;
  const tip = data.target?.target?.oid ?? main;
  if (![main, tip].every(sha => /^[a-f0-9]{40}$/.test(sha))) throw new Error('Missing release refs');
  const prs = data.pullRequests.nodes;
  return { main, integration: tip, branch, work: data.work, rc: prs.length === 1 && !prs[0].isCrossRepository ? prs[0] : null };
}

function endpoint(site, route) {
  try {
    // No redirects, credentials or response bodies in logs. Honor the system HTTPS proxy.
    const response = read('curl', '--disable', '--silent', '--max-time', '10', '--max-filesize', '16384',
      '--write-out', '\n%{http_code}', site + '/api/' + route);
    if (response.endsWith('\n200')) return JSON.parse(response.slice(0, -4));
  } catch { /* Missing or invalid evidence blocks readiness. */ }
  return null;
}

function latest(event, sha, rc, branch = base) {
  const workflow = event === 'workflow_dispatch' ? 'staging-acceptance' : 'quality';
  const actions = 'repos/' + repo + '/actions/';
  try {
    const path = actions + 'workflows/' + workflow + '.yml/runs?event=' + event +
      '&branch=' + encodeURIComponent(branch) + '&per_page=1';
    const [run] = api(path).workflow_runs;
    if (!run) return { status: 'MISSING' };
    const evidence = { url: github + '/actions/runs/' + run.id, attempt: run.run_attempt, sha: run.head_sha };
    if (run.head_sha !== sha) return { ...evidence, status: 'STALE' };
    if (!success(run)) return { ...evidence, status: run.conclusion || run.status };
    const result = api(actions + 'runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100');
    const valid = result.total_count === result.jobs.length && verifiedRun(run, result.jobs, event, sha, rc, branch);
    return { ...evidence, status: valid ? 'PASS' : 'INCOMPLETE' };
  } catch { return { status: 'UNAVAILABLE' }; }
}

export function releaseBlockers(manifest, live) {
  const blockers = [];
  if (!live) blockers.push('Run release:readiness -- --live in a trusted checkout to verify GitHub and HTTPS.');
  else {
    const { main, integration, branch = base, checkout, clean, rc, push, pr, staging, deployment } = live;
    const isMain = branch === 'main';
    if (!clean || checkout !== integration) blockers.push('Fetch and check out the clean ' + branch + ' tip.');
    if (!isMain && (!rc || rc.headRefOid !== integration || rc.baseRefOid !== main)) blockers.push('Check the unique RC and current main/integration pair.');
    if (push.status !== 'PASS' || (!isMain && pr.status !== 'PASS')) blockers.push('Codex: verify both quality jobs on the ' + branch + (isMain ? ' push.' : ' push and RC.'));
    if (staging.status !== 'PASS') blockers.push('Anti: verify SQL and two-account steps in one full staging run on this SHA.');
    if (!deployment.healthy || !deployment.ready || deployment.build !== 'MATCH') blockers.push('Anti: verify the deployed build, version and database contract.');
    if (!isMain && !rc?.confirmed) blockers.push('Anti: record HTTPS, SMTP and rollback verification for this SHA in the RC.');
    if (!isMain && !rc?.ready) blockers.push('Anti: keep the RC on hold until review, conflicts and draft status are resolved.');
  }
  if (manifest.hosted_staging_status !== 'PASS') blockers.push('Hosted staging sign-off is pending in the manifest.');
  if (manifest.hosted_rollback_status !== 'PASS' || !manifest.hosted_rollback_evidence_commit) blockers.push('Verify the hosted rollback record.');
  if (manifest.production_ready !== true) blockers.push('Production approval is not recorded.');
  return blockers;
}

export function liveReadiness(manifest) {
  const { branch, site } = resolveReleaseTarget(manifest);
  const before = snapshot(branch);
  const { main, integration, rc } = before;
  const isMain = branch === 'main';
  const checkout = read('git', 'rev-parse', 'HEAD');
  const clean = !read('git', 'status', '--porcelain') && read('git', 'rev-parse', '--is-shallow-repository') === 'false';
  const push = latest('push', integration, null, branch);
  const pr = isMain ? { status: 'NOT_APPLICABLE' } : latest('pull_request', integration, rc, branch);
  const staging = latest('workflow_dispatch', integration, null, branch);
  const deployment = checkDeployment(endpoint(site, 'health'), endpoint(site, 'ready'), manifest, integration, site);
  const candidate = !isMain && rc ? {
    url: github + '/pull/' + rc.number, headRefOid: rc.headRefOid, baseRefOid: rc.baseRefOid, draft: rc.isDraft,
    confirmed: rc.body.split(/\r?\n/).includes('HTTPS + SMTP + rollback verified @ ' + integration),
    ready: !rc.isDraft && !/\bHOLD\b/i.test(rc.body) && rc.mergeable === 'MERGEABLE' && rc.mergeStateStatus === 'CLEAN' &&
      (!rc.reviewDecision || rc.reviewDecision === 'APPROVED') && !rc.reviewThreads.pageInfo.hasNextPage &&
      rc.reviewThreads.nodes.every(thread => thread.isResolved),
  } : null;
  const work = before.work.nodes.map(item => ({
    url: github + '/pull/' + item.number, branch: item.headRefName, sha: item.headRefOid, draft: item.isDraft,
    owner: !item.isCrossRepository && item.headRefName === manifest.handoff?.branch ? manifest.handoff.owner : null,
  }));
  const live = { branch, main, integration, checkout, clean, work, moreWork: before.work.pageInfo.hasNextPage,
    rcOwner: manifest.handoff?.rc_owner, rc: candidate, push, pr, staging, deployment };
  const blockers = releaseBlockers(manifest, live);
  if (JSON.stringify(snapshot(branch)) !== JSON.stringify(before)) blockers.unshift('GitHub refs or RC changed. Refresh the evidence.');
  return { iteration: manifest.engineering_iteration, checkpoint: manifest.checkpoint, version: manifest.runtime_version,
    migration: manifest.migration_level, ...live, blockers, next: blockers[0] ?? 'Review the release with the RC owner.',
    readiness: blockers.length ? 'BLOCKED' : 'READY' };
}
