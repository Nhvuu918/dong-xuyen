'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { type Member, findMembers, moderate, finishMediaCleanup } from './actions';

type Counts = {
  total: number;
  locked: number;
  open_reports: number;
  sellers: number;
  products: number;
  media: number;
};
type Decision = 'lock' | 'unlock' | 'revoke' | 'delete' | 'info';
type Selection = { row: Member; decision: Decision };
type Result = Awaited<ReturnType<typeof moderate>>;
const labels = {
  lock: 'Khóa tài khoản',
  unlock: 'Mở khóa',
  revoke: 'Thu hồi mọi phiên',
  delete: 'Xóa vĩnh viễn',
  info: 'Thông tin thành viên',
};
const explanation = {
  lock: 'Mọi phiên hiện tại sẽ bị thu hồi. Bạn có thể mở khóa sau.',
  unlock: 'Thành viên có thể đăng nhập lại. Các phiên cũ vẫn mất hiệu lực.',
  revoke: 'Thành viên phải đăng nhập lại trên mọi thiết bị.',
  delete:
    'Thao tác không thể hoàn tác. Hồ sơ, quyền truy cập, tin nhắn do người này viết và kết nối cá nhân sẽ bị xóa. Lịch sử giao dịch và nhật ký được giữ dưới mã ẩn danh.',
};
const state = (m: Member) => (m.protected ? 'Admin · Được bảo vệ' : m.locked ? 'Đã khóa' : 'Hoạt động');
function Face({ row }: { row: Member }) {
  return (
    <span className={'desk-face' + (row.protected ? ' is-admin' : '')} aria-hidden="true">
      {Array.from(row.display_name)[0]}
    </span>
  );
}
export function MemberDialog({
  selection,
  report,
  onClose,
  onResult,
}: {
  selection: Selection;
  report?: string;
  onClose: () => void;
  onResult: (r: Result) => void;
}) {
  const { row } = selection;
  const [decision, choose] = useState<Decision>(selection.decision);
  const ref = useRef<HTMLDialogElement>(null);
  const inflight = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const request = useRef('');
  useEffect(() => {
    const node = ref.current!;
    request.current = crypto.randomUUID();
    node.showModal();
    return () => node.close();
  }, []);
  const operation = decision === 'info' ? null : decision;
  async function submit(form: HTMLFormElement) {
    if (inflight.current || !operation || row.protected) return;
    inflight.current = true;
    setBusy(true);
    setError('');
    const body = new FormData(form);
    body.set('member', row.member_id);
    body.set('revision', String(row.revision));
    body.set('decision', operation);
    if (report) body.set('report', report);
    if (operation === 'delete') {
      body.set('request', request.current);
      (form.elements.namedItem('password') as HTMLInputElement).value = '';
    }
    try {
      const result = await moderate(body);
      if (result.ok || result.stale) onResult(result);
      else setError(result.message);
    } catch {
      setError('Mất kết nối. Hãy thử lại cùng yêu cầu để kiểm tra kết quả.');
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }
  const token = 'XÓA ' + row.member_id.slice(-8);
  return (
    <dialog
      ref={ref}
      className="desk-dialog"
      aria-labelledby="decision-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="desk-heading">
        <h2 id="decision-title">{labels[decision]}</h2>
        <button className="desk-close" aria-label="Đóng" disabled={busy} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="desk-person">
        <Face row={row} />
        <div>
          <strong>{row.display_name}</strong>
          <small>{state(row)}</small>
        </div>
      </div>
      <code>{row.member_id}</code>
      {row.reason && <p className="desk-reason">Lý do gần nhất · {row.reason}</p>}
      {!operation && !row.protected && (
        <div className="desk-choices">
          {!row.locked && (
            <button onClick={() => choose('lock')}>
              {report ? 'Khóa và đóng báo cáo' : 'Khóa tài khoản'}
            </button>
          )}
          {!report && (
            <>
              {row.locked ? (
                <button onClick={() => choose('unlock')}>Mở khóa</button>
              ) : (
                <button onClick={() => choose('revoke')}>Thu hồi mọi phiên</button>
              )}
              <button className="desk-danger" onClick={() => choose('delete')}>
                Xóa vĩnh viễn…
              </button>
            </>
          )}
        </div>
      )}
      {operation && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
          aria-busy={busy}
        >
          <p>{explanation[operation]}</p>
          <label>
            Lý do nội bộ
            <textarea
              name="reason"
              minLength={3}
              maxLength={300}
              autoFocus
              rows={2}
              required
              disabled={busy}
            />
          </label>
          {operation === 'delete' && (
            <>
              <label>
                <span>Nhập <b>{token}</b> để xác nhận</span>
                <input name="confirmation" autoComplete="off" required pattern={token} disabled={busy} />
              </label>
              <label>
                Mật khẩu của Admin đang đăng nhập
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  disabled={busy}
                />
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="desk-actions">
            <button type="button" onClick={onClose} disabled={busy}>
              Hủy
            </button>
            <button
              type="submit"
              className={operation === 'delete' ? 'desk-erase' : 'desk-primary'}
              disabled={busy}
            >
              {busy ? 'Đang xử lý…' : report ? 'Khóa và đóng báo cáo' : labels[operation]}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

export function MemberDesk({
  initial,
  overview,
  query = '',
  filtered = false,
  report,
  after,
  searchButton,
}: {
  initial: Member[] | null;
  overview?: Counts | null;
  query?: string;
  filtered?: boolean;
  report?: string;
  after?: string;
  searchButton: ReactNode;
}) {
  const [counts, setCounts] = useState(overview);
  const [rows, setRows] = useState(initial),
    [q, setQ] = useState(query),
    [locked, setLocked] = useState(filtered);
  const [stack, setStack] = useState<(string | null)[]>(after ? [null, after] : [null]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [notice, setNotice] = useState(''),
    [loading, setLoading] = useState(false),
    [cleaning, setCleaning] = useState(false);
  const ticket = useRef(0),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const load = useCallback(
    async (term: string, filter: boolean, pages: (string | null)[]) => {
      const seq = ++ticket.current;
      setLoading(true);
      if (timer.current) clearTimeout(timer.current);
      const next = await findMembers(term, filter, pages.at(-1) ?? null, report ?? null).catch(() => null);
      if (seq !== ticket.current) return;
      setRows(next);
      setStack(pages);
      setLoading(false);
    },
    [report],
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      ticket.current++;
    },
    [],
  );
  function search(value: string) {
    setQ(value);
    setNotice('');
    ticket.current++;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(value, locked, [null]), 280);
  }
  function filter(value: boolean) {
    setLocked(value);
    setNotice('');
    void load(q, value, [null]);
  }
  function saved(r: Result) {
    if (!selection) return;
    const old = selection.row;
    setSelection(null);
    setNotice(r.message);
    if (r.stale || (!r.deleted && !r.member)) {
      void load(q, locked, stack);
      return;
    }
    if (counts)
      setCounts({
        ...counts,
        total: counts.total - Number(!!r.deleted),
        locked: counts.locked + Number(!!r.member?.locked) - Number(old.locked),
        media: r.pendingMedia ? Math.max(1, counts.media) : counts.media,
      });
    const keep = r.member && (!locked || r.member.locked) && !report;
    if (!keep && (rows?.length === 1 || rows?.length === 26)) {
      void load(q, locked, rows.length === 1 && stack.length > 1 ? stack.slice(0, -1) : stack);
      return;
    }
    setRows(
      (rows) => rows?.flatMap((m) => (m.member_id !== old.member_id ? [m] : keep ? [r.member!] : [])) ?? null,
    );
  }
  async function cleanup() {
    if (cleaning) return;
    setCleaning(true);
    const ok = await finishMediaCleanup().catch(() => false);
    if (counts && ok) setCounts({ ...counts, media: 0 });
    setNotice(ok ? 'Đã dọn tệp còn lại.' : 'Vẫn còn tệp chờ xử lý. Hãy thử lại.');
    setCleaning(false);
  }
  return (
    <>
      {counts === null && <p role="alert">Chưa tải được số liệu tổng quan.</p>}
      {counts && (
        <div className="desk-stats">
          <button onClick={() => filter(false)} aria-pressed={!locked}>
            Thành viên <b>{counts.total}</b>
          </button>
          <button onClick={() => filter(true)} aria-pressed={locked}>
            Đã khóa <b>{counts.locked}</b>
          </button>
          <Link href="/studio/community">
            Báo cáo đang mở <b>{counts.open_reports}</b>
          </Link>
          <Link href="/studio/store">
            Chờ duyệt ở cửa hàng <b>{counts.sellers + counts.products}</b>
          </Link>
        </div>
      )}
      {counts && counts.media > 0 && (
        <p role="status">
          Còn tệp của tài khoản đã xóa.{' '}
          <button disabled={cleaning} onClick={cleanup}>
            Dọn tệp còn lại
          </button>
        </p>
      )}
      <section className="desk-panel" id="thanh-vien">
        <div className="desk-heading">
          {overview !== undefined ? <h2>Thành viên</h2> : <h1>Thành viên</h1>}
          {report ? (
            <Link href="/studio/community">‹ Quay lại báo cáo</Link>
          ) : (
            <form
              role="search"
              className="desk-filter"
              onSubmit={(e) => {
                e.preventDefault();
                void load(q, locked, [null]);
              }}
            >
              <input
                type="search"
                aria-label="Tên hoặc mã thành viên"
                value={q}
                maxLength={60}
                placeholder="Tên hoặc mã thành viên"
                onChange={(e) => search(e.target.value)}
              />
              {searchButton}
              {!counts && (
                <select
                  aria-label="Trạng thái"
                  value={locked ? 'locked' : 'all'}
                  onChange={(e) => filter(e.target.value === 'locked')}
                >
                  <option value="all">Tất cả</option>
                  <option value="locked">Đã khóa</option>
                </select>
              )}
            </form>
          )}
        </div>
        {notice && (
          <p role="status" className="desk-feedback">
            {notice}
          </p>
        )}
        {loading && <small role="status">Đang tìm…</small>}
        {!rows ? (
          <p role="alert">
            Không đọc được danh sách. <button onClick={() => load(q, locked, stack)}>Thử lại</button>
          </p>
        ) : !rows.length ? (
          <p role="status">
            {report ? 'Báo cáo đã đóng hoặc không còn thành viên.' : 'Không tìm thấy thành viên phù hợp.'}
          </p>
        ) : (
          rows.slice(0, 25).map((row) => (
            <div className="desk-row" key={row.member_id}>
              <button
                className="desk-person"
                title="Thông tin và thao tác"
                disabled={loading}
                onClick={() => setSelection({ row, decision: 'info' })}
              >
                <Face row={row} />
                <span>
                  <strong>{row.display_name}</strong>
                  <small>#{row.member_id.slice(-8)}</small>
                </span>
              </button>
              <span className={'desk-state' + (row.locked ? ' locked' : '')}>{state(row)}</span>
              <div className="desk-actions">
                {!row.protected && !(row.locked && report) && (
                  <button
                    disabled={loading}
                    onClick={() => setSelection({ row, decision: row.locked ? 'unlock' : 'lock' })}
                  >
                    {report ? 'Khóa và đóng báo cáo' : row.locked ? 'Mở khóa' : 'Khóa'}
                  </button>
                )}
                <button
                  disabled={loading}
                  aria-label={'Chi tiết ' + row.display_name}
                  onClick={() => setSelection({ row, decision: 'info' })}
                >
                  •••
                </button>
              </div>
            </div>
          ))
        )}
        {(stack.length > 1 || (rows && rows.length > 25)) && (
          <div className="desk-actions">
            <button
              disabled={loading || stack.length === 1}
              onClick={() => load(q, locked, stack.slice(0, -1))}
            >
              ← Trước
            </button>
            <span>Trang {stack.length}</span>
            <button
              disabled={loading || !rows || rows.length <= 25}
              onClick={() => rows && load(q, locked, [...stack, rows[24].member_id])}
            >
              Tiếp →
            </button>
          </div>
        )}
        {selection && (
          <MemberDialog
            selection={selection}
            report={report}
            onClose={() => setSelection(null)}
            onResult={saved}
          />
        )}
      </section>
    </>
  );
}
