'use client';
import { useState, type ReactNode } from 'react';
import { MemberDialog } from '../members/desk';
import { findMembers, type Member } from '../members/actions';

const labels: Record<string, string> = {
  open: 'Chờ xử lý',
  reviewing: 'Đang xem xét',
  resolved: 'Đã xử lý',
  dismissed: 'Đã bỏ qua',
};
export function ReportCard({
  id,
  initial,
  member,
  wall = false,
  contentHidden = false,
  action,
  confirm,
  children,
}: {
  id: string;
  initial: string;
  member?: string;
  wall?: boolean;
  contentHidden?: boolean;
  action: (data: FormData) => Promise<boolean>;
  confirm?: ReactNode;
  children: ReactNode;
}) {
  const [status, setStatus] = useState(initial),
    [hidden, setHidden] = useState(contentHidden);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [row, select] = useState<Member | null>(null);
  async function run(decision: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (decision === 'member') {
        const result = await findMembers(wall ? member! : '', false, null, wall ? null : id);
        const item = result?.find((m) => !wall || m.member_id === member);
        if (item) select(item);
        else setError('Không tìm thấy thành viên hoặc báo cáo đã thay đổi.');
        return;
      }
      const data = new FormData();
      data.set('report_id', id);
      data.set(wall ? 'decision' : 'status', decision);
      if (!(await action(data))) {
        setError('Không thể cập nhật báo cáo.');
        return;
      }
      if (decision === 'hide_content') {
        setHidden(true);
        setStatus('resolved');
      } else setStatus(decision);
    } catch {
      setError('Không thể kết nối. Hãy kiểm tra lại báo cáo.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="moderation-card studio-report">
      <div>
        {children}
        <p role="status">
          {labels[status] ?? status}
          {hidden ? ' · Đã ẩn nội dung' : ''}
        </p>
      </div>
      <div className="report-tools" aria-busy={busy}>
        {member && (wall || status === 'open' || status === 'reviewing') && (
          <button disabled={busy} onClick={() => run('member')}>
            Xem thành viên
          </button>
        )}
        {status !== 'reviewing' && (
          <button disabled={busy} onClick={() => run('reviewing')}>
            Xem xét
          </button>
        )}
        {!wall && status !== 'resolved' && (
          <button disabled={busy} onClick={() => run('resolved')}>
            Đã xử lý
          </button>
        )}
        {status !== 'dismissed' && (
          <button disabled={busy} onClick={() => run('dismissed')}>
            Bỏ qua
          </button>
        )}
        {wall && !hidden && (
          <details className="dx-inline-confirm">
            <summary className="button-subtle">Ẩn nội dung…</summary>
            <p>Ẩn nội dung vi phạm với mọi người và đóng báo cáo?</p>
            <form action={() => run('hide_content')}>
              <fieldset disabled={busy}>{confirm}</fieldset>
            </form>
          </details>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {row && (
        <MemberDialog
          selection={{ row, decision: 'info' }}
          report={wall ? undefined : id}
          onClose={() => select(null)}
          onResult={(result) => {
            select(null);
            if (result.ok && !wall) setStatus('resolved');
            if (result.stale) setError(result.message);
          }}
        />
      )}
    </article>
  );
}
