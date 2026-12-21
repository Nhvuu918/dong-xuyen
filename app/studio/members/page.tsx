import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { isCommunityUuid } from '../../../lib/community-security';
import { SubNav } from '../navigation';
import { SubmitButton } from '../../../components/submit-button';
import { MemberDesk } from './desk';

type Params = { q?: string; locked?: string; report?: string; after?: string };
export default async function Members({ searchParams }: { searchParams: Promise<Params> }) {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, admin] = await Promise.all([client.rpc('dx_session_active'), client.rpc('dx_is_admin')]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (admin.error || admin.data !== true) redirect('/account');
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 60) : '';
  const { after, report } = params,
    locked = params.locked === '1';
  if ((report !== undefined && !isCommunityUuid(report)) || (after !== undefined && !isCommunityUuid(after)))
    redirect('/studio/members');
  const result = await client.rpc('dx_admin_members', {
    p_query: q,
    p_locked: locked,
    p_report: report || null,
    p_after: after || null,
  });
  return (
    <main className="studio-home">
      <SubNav current="members" />
      <MemberDesk
        key={JSON.stringify([q, locked, report, after])}
        initial={result.error ? null : result.data}
        query={q}
        filtered={locked}
        report={report}
        after={after}
        searchButton={<SubmitButton>Tìm</SubmitButton>}
      />
    </main>
  );
}
