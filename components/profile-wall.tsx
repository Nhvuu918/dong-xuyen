import Link from 'next/link';
import { authClient } from '../lib/auth';
import { audiences, feelings, wallId, wallUrl } from '../lib/wall';
import { reportWallContent, writeWall } from '../app/members/actions';
import WallButton from './wall-button';
import WallMediaInput from './wall-media-input';

type Post = {
  post_id: string;
  body: string;
  media_path: string | null;
  audience: keyof typeof audiences;
  revision: number;
  created_at: string;
  reactions: Record<string, number>;
  mine: string | null;
  comments: number;
};
type Reply = {
  comment_id: string;
  author_id: string;
  display_name: string;
  body: string;
  created_at: string;
};
export type WallQuery = { before?: string; thread?: string; older?: string; status?: string };
const date = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function Audience({ initial = 'self' }: { initial?: string }) {
  return (
    <select name="value" aria-label="Ai có thể xem bài này" defaultValue={initial}>
      {Object.entries(audiences).map(([id, text]) => (
        <option key={id} value={id}>
          {text}
        </option>
      ))}
    </select>
  );
}

export default async function ProfileWall({
  owner,
  viewer,
  query,
  name,
}: {
  owner: string;
  viewer: string;
  query: WallQuery;
  name: string;
}) {
  const own = owner === viewer;
  const client = await authClient();
  const before = wallId(query.before);
  const thread = wallId(query.thread);
  const older = wallId(query.older);
  const feed = await client.rpc('dx_wall_feed', { p_owner: owner, p_before: before });
  const posts: Post[] = feed.data ?? [];
  const visible = posts.slice(0, 10);
  const inVisible = Boolean(thread && visible.some((p) => p.post_id === thread));
  const focusedRes = thread && !inVisible ? await client.rpc('dx_wall_post', { p_post: thread }) : null;
  const focusedError = Boolean(focusedRes?.error);
  const focusedPost: Post | null =
    !focusedError && Array.isArray(focusedRes?.data) && focusedRes.data[0]
      ? focusedRes.data[0]
      : null;
  const renderedPosts = focusedPost ? [focusedPost, ...visible] : visible;
  const result =
    thread && (inVisible || focusedPost)
      ? await client.rpc('dx_wall_thread', { p_post: thread, p_before: older })
      : null;
  const replies: Reply[] = result?.data ?? [];
  const action = writeWall.bind(null, owner, before);
  const publishKey = `${posts[0]?.post_id ?? 'empty'}-${posts.length}`;

  return (
    <section className="wall" id="wall" aria-label="Tường nhà">
      <header>
        <span aria-hidden="true">梨花</span>
        <h2>{own ? 'Tường nhà của tôi' : 'Tường nhà'}</h2>
      </header>
      {query.status === 'invalid' && (
        <p role="alert" className="dx-status-banner is-error">
          Nội dung hoặc tệp ảnh chưa hợp lệ. Hãy nhập văn bản hoặc đính kèm ảnh hợp lệ.
        </p>
      )}
      {query.status === 'failed' && (
        <p role="alert" className="dx-status-banner is-error">
          Không thể lưu. Hãy kiểm tra lại nội dung và quyền truy cập.
        </p>
      )}
      {query.status === 'stale' && (
        <p role="alert" className="dx-status-banner is-error">
          Bài viết đã thay đổi ở phiên khác. Hãy xem lại trước khi sửa.
        </p>
      )}
      {query.status === 'reported' && (
        <p role="status" className="dx-status-banner is-ok">
          Đã gửi báo cáo nội dung tới quản trị viên.
        </p>
      )}
      {query.status === 'report_failed' && (
        <p role="alert" className="dx-status-banner is-error">
          Không thể gửi báo cáo. Vui lòng thử lại.
        </p>
      )}
      {focusedError && (
        <p role="alert" className="dx-status-banner is-error">
          Không tải được bài viết được liên kết. Vui lòng thử lại.
        </p>
      )}
      {thread && !inVisible && !focusedPost && !focusedError && !feed.error && (
        <p role="status" className="dx-status-banner is-info">
          Bài viết được liên kết không còn khả dụng hoặc đã bị ẩn.
        </p>
      )}
      {focusedPost && (
        <p className="wall-focus-banner">
          <span>Đang mở bài viết được liên kết</span>
          <Link href={wallUrl(owner, null)}>Xem bài mới nhất</Link>
        </p>
      )}
      {own && !feed.error && (
        <form
          key={publishKey}
          className="panel wall-compose"
          action={action.bind(null, 'publish', null, null)}
        >
          <textarea
            name="body"
            rows={3}
            maxLength={3000}
            placeholder="Hôm nay bạn muốn lưu lại điều gì?"
            aria-label="Bài viết mới"
          />
          <WallMediaInput key={publishKey} />
          <div className="wall-tools">
            <Audience />
            <WallButton
              label="Đăng bài"
              pendingText="Đang đăng…"
              requireBodyOrMedia
              defaultHasContent={false}
            />
          </div>
        </form>
      )}
      {feed.error ? (
        <p role="alert" className="dx-status-banner is-error">
          Chưa tải được tường nhà.
        </p>
      ) : (
        !renderedPosts.length && (
          <p className="muted">
            {before ? 'Đã hết bài viết.' : 'Chưa có bài viết nào để hiển thị.'}
          </p>
        )
      )}
      {renderedPosts.map((p) => {
        const id = p.post_id;
        const open = thread === id;
        const isFocused = thread === id;
        const write = (kind: string) => action.bind(null, kind, id, p.revision);
        const reportPost = reportWallContent.bind(null, owner, before, id, null);
        const commentCount = Number(p.comments ?? 0);
        const mediaUrl = p.media_path
          ? client.storage.from('dx-member-media').getPublicUrl(p.media_path).data.publicUrl
          : null;

        return (
          <article
            className={`panel wall-entry wall-post${isFocused ? ' is-focused' : ''}`}
            id={'post-' + id}
            key={id}
          >
            <header>
              <strong>{name}</strong>
              <small>
                {date.format(new Date(p.created_at))} · {audiences[p.audience]}
                {p.revision > 1 ? ' · Đã sửa' : ''}
              </small>
            </header>
            {p.body && <p className="wall-body">{p.body}</p>}
            {mediaUrl && (
              <figure className="wall-media">
                <img
                  src={mediaUrl}
                  alt={'Ảnh trong bài viết của ' + name}
                  width={720}
                  height={480}
                  loading="lazy"
                  decoding="async"
                />
              </figure>
            )}
            {own && (
              <details key={`${id}-${p.revision ?? id}`}>
                <summary>Chỉnh sửa bài viết</summary>
                <form action={write('edit')} key={p.revision + '-' + (p.media_path ?? '')}>
                  {thread && <input type="hidden" name="thread" value={thread} />}
                  {thread && older && <input type="hidden" name="older" value={older} />}
                  <textarea
                    rows={4}
                    aria-label="Sửa nội dung"
                    name="body"
                    maxLength={3000}
                    defaultValue={p.body}
                  />
                  <WallMediaInput
                    initialPath={p.media_path}
                    initialUrl={mediaUrl}
                    label="Ảnh bài viết"
                  />
                  <div className="wall-tools">
                    <Audience initial={p.audience} />
                    <WallButton
                      label="Lưu thay đổi"
                      pendingText="Đang lưu…"
                      requireBodyOrMedia
                      defaultHasContent={Boolean(p.body?.trim() || p.media_path)}
                    />
                  </div>
                </form>
                <form className="wall-remove" action={write('delete')}>
                  {thread && <input type="hidden" name="thread" value={thread} />}
                  {thread && older && <input type="hidden" name="older" value={older} />}
                  <label>
                    <input type="checkbox" required /> Xác nhận ẩn bài và mọi bình luận
                  </label>
                  <WallButton label="Xóa bài" pendingText="Đang xóa…" />
                </form>
              </details>
            )}
            {!own && (
              <details className="wall-report">
                <summary>Báo cáo bài viết</summary>
                <form action={reportPost}>
                  {thread && <input type="hidden" name="thread" value={thread} />}
                  {thread && older && <input type="hidden" name="older" value={older} />}
                  <label>
                    Lý do
                    <select name="reason">
                      <option>Spam</option>
                      <option>Quấy rối</option>
                      <option>Nội dung không phù hợp</option>
                      <option>Giả mạo</option>
                      <option>Khác</option>
                    </select>
                  </label>
                  <label>
                    Chi tiết
                    <textarea
                      name="details"
                      rows={2}
                      maxLength={1000}
                      placeholder="Mô tả thêm (không bắt buộc)"
                    />
                  </label>
                  <WallButton label="Gửi báo cáo" pendingText="Đang gửi…" />
                </form>
              </details>
            )}
            <div className="wall-tools wall-responses">
              <form action={write('react')} className="wall-tools">
                {thread && <input type="hidden" name="thread" value={thread} />}
                {thread && older && <input type="hidden" name="older" value={older} />}
                {Object.entries(feelings).map(([key, label]) => (
                  <WallButton
                    key={key}
                    value={p.mine === key ? 'clear' : key}
                    selected={p.mine === key}
                    label={label + ' ' + (p.reactions[key] ?? 0)}
                  />
                ))}
              </form>
              <Link href={wallUrl(owner, before, open ? null : id)} aria-expanded={open}>
                {open ? 'Thu gọn' : commentCount + ' bình luận'}
              </Link>
            </div>
            {open && (
              <div className="wall-thread">
                <form action={write('comment')}>
                  <input type="hidden" name="thread" value={id} />
                  <textarea
                    aria-label="Viết bình luận"
                    name="body"
                    maxLength={800}
                    rows={2}
                    required
                    placeholder="Viết bình luận…"
                  />
                  <WallButton label="Gửi bình luận" pendingText="Đang gửi…" />
                </form>
                {result?.error && (
                  <p role="alert" className="dx-status-banner is-error">
                    Không tải được bình luận.
                  </p>
                )}
                {!result?.error && replies.length === 0 && (
                  <p className="muted">Chưa có bình luận nào. Hãy mở đầu cuộc trò chuyện.</p>
                )}
                {replies.slice(0, 20).map((c) => (
                  <div className="wall-reply" key={c.comment_id}>
                    <Link href={'/members/' + c.author_id}>{c.display_name}</Link>{' '}
                    <small>{date.format(new Date(c.created_at))}</small>
                    <p className="wall-body">{c.body}</p>
                    {(own || viewer === c.author_id) && (
                      <details className="dx-inline-confirm">
                        <summary>Gỡ bình luận</summary>
                        <form className="wall-remove" action={write('remove_comment')}>
                          <input type="hidden" name="thread" value={id} />
                          {older && <input type="hidden" name="older" value={older} />}
                          <input type="hidden" name="comment" value={c.comment_id} />
                          <label>
                            <input type="checkbox" required /> Xác nhận gỡ bình luận này
                          </label>
                          <WallButton label="Xác nhận gỡ" pendingText="Đang gỡ…" />
                        </form>
                      </details>
                    )}
                    {viewer !== c.author_id && (
                      <details className="wall-report">
                        <summary>Báo cáo bình luận</summary>
                        <form action={reportWallContent.bind(null, owner, before, id, c.comment_id)}>
                          <input type="hidden" name="thread" value={id} />
                          {older && <input type="hidden" name="older" value={older} />}
                          <label>
                            Lý do
                            <select name="reason">
                              <option>Spam</option>
                              <option>Quấy rối</option>
                              <option>Nội dung không phù hợp</option>
                              <option>Giả mạo</option>
                              <option>Khác</option>
                            </select>
                          </label>
                          <label>
                            Chi tiết
                            <textarea name="details" rows={2} maxLength={1000} />
                          </label>
                          <WallButton label="Gửi báo cáo" pendingText="Đang gửi…" />
                        </form>
                      </details>
                    )}
                  </div>
                ))}
                {older && <Link href={wallUrl(owner, before, id)}>Bình luận mới nhất</Link>}
                {replies.length > 20 && (
                  <Link href={wallUrl(owner, before, id, replies[19].comment_id)}>
                    Bình luận cũ hơn ↓
                  </Link>
                )}
              </div>
            )}
          </article>
        );
      })}
      <nav className="wall-tools" aria-label="Phân trang tường nhà">
        {before && <Link href={wallUrl(owner, null)}>Mới nhất ↑</Link>}
        {posts.length > 10 && <Link href={wallUrl(owner, posts[9].post_id)}>Bài cũ hơn ↓</Link>}
      </nav>
    </section>
  );
}
