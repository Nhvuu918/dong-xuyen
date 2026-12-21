import { DesignPicker } from '../../../components/shop/design-picker';
import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { cosmeticTypeLabel } from '../../../components/cosmetic-helpers';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import { reviewSeller, reviewStoreProduct, savePlatformProduct, saveStorePromotion } from '../../store/actions';

export const dynamic = 'force-dynamic';

const REVIEW_STATUS_LABELS: Record<string, string> = {
  pending: 'Chờ duyệt',
  draft:'Bản nháp',
  active:'Đang bán',
  archived:'Đã lưu trữ',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  suspended: 'Tạm ngưng',
};

const OK_STATUSES = new Set(['reviewed', 'promotion_saved', 'product_saved']);

export default async function StudioStorePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, admin] = await Promise.all([
    client.rpc('dx_session_active'),
    client.rpc('dx_is_admin'),
  ]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (admin.error || admin.data !== true) redirect('/account');

  const [sellers, products, promotions] = await Promise.all([
    client.rpc('dx_store_admin_sellers_list'),
    client.rpc('dx_store_admin_products_list'),
    client.rpc('dx_store_admin_promotions_list'),
  ]);
  const { status } = await searchParams;
  const notices: Record<string, string> = {
    reviewed: 'Đã cập nhật trạng thái duyệt.',
    review_failed: 'Không thể cập nhật.',
    promotion_saved: 'Đã lưu mã khuyến mãi.',
    promotion_failed: 'Chưa lưu được khuyến mãi. Kiểm tra thời gian áp dụng và giới hạn mã.',
    product_saved: 'Đã lưu sản phẩm nền tảng.',
    product_save_failed: 'Chưa tạo được sản phẩm. Kiểm tra danh mục và slug trùng.',
    invalid: 'Kiểm tra giá, mức giảm, lượt sử dụng và thời gian kết thúc theo UTC+7.',
  };
  const isOk = Boolean(status && OK_STATUSES.has(status));

  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Quản lý cửa hàng' }]}
        items={[
          { href: '/studio', label: 'Nội dung' },
          { href: '/studio/media', label: 'Thư viện ảnh' },
          { href: '/studio/map', label: 'Bản đồ & sự kiện' },
          { href: '/studio/community', label: 'Kiểm duyệt' },
          { href: '/studio/members', label: 'Thành viên' },
          { href: '/studio/games', label: 'Trò chơi' },
          { href: '/studio/store', label: 'Cửa hàng', active: true },
          { href: '/studio/notifications', label: 'Thông báo' },
          { href: '/studio/audit', label: 'Nhật ký' },
        ]}
      />
      <section className="panel">
        <p className="eyebrow"><span lang="zh-Hans">东川</span> · QUẢN LÝ CỬA HÀNG</p>
        <h1>Quản lý cửa hàng</h1>
        <p>Hai Admin có quyền ngang nhau. Mọi quyết định duyệt người bán, sản phẩm và khuyến mãi được ghi nhận tại database.</p>
        {status && Object.hasOwn(notices,status) && (
          <p role={isOk ? 'status' : 'alert'} className={`dx-status-banner ${isOk ? 'is-ok' : 'is-error'}`}>
            {notices[status]}
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Hồ sơ người bán</h2>
        {sellers.error ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được hồ sơ người bán.</p>
        ) : !sellers.data?.length ? (
          <p className="muted">Chưa có hồ sơ đăng ký.</p>
        ) : (
          (sellers.data ?? []).map((s: any) => (
            <div className="admin-review-row" key={s.user_id}>
              <div>
                <strong>{s.store_name}</strong>
                <small>{s.user_id} · {REVIEW_STATUS_LABELS[s.status] ?? s.status}</small>
                <p>{s.description}</p>
              </div>
              {s.status === 'pending' && (
                <div className="admin-review-actions">
                  <form action={reviewSeller}>
                    <input type="hidden" name="user_id" value={s.user_id} />
                    <input type="hidden" name="status" value="approved" />
                    <SubmitButton pendingText="Đang duyệt…">Duyệt</SubmitButton>
                  </form>
                  <details className="dx-inline-confirm">
                    <summary className="button-subtle">Từ chối</summary>
                    <p>Xác nhận từ chối hồ sơ người bán {s.store_name}?</p>
                    <div className="dx-inline-confirm-actions">
                      <form action={reviewSeller}>
                        <input type="hidden" name="user_id" value={s.user_id} />
                        <input type="hidden" name="status" value="rejected" />
                        <SubmitButton className="button-subtle" pendingText="Đang xử lý…">Xác nhận từ chối</SubmitButton>
                      </form>
                    </div>
                  </details>
                </div>
              )}
              {s.status === 'approved' && (
                <details className="dx-inline-confirm">
                  <summary className="button-subtle">Tạm ngưng</summary>
                  <p>Tạm ngưng gian hàng {s.store_name}? Các sản phẩm đang bán của người bán này sẽ không thể giao dịch.</p>
                  <div className="dx-inline-confirm-actions">
                    <form action={reviewSeller}>
                      <input type="hidden" name="user_id" value={s.user_id} />
                      <input type="hidden" name="status" value="suspended" />
                      <SubmitButton className="button-subtle" pendingText="Đang xử lý…">Xác nhận tạm ngưng</SubmitButton>
                    </form>
                  </div>
                </details>
              )}
            </div>
          ))
        )}
      </section>
      <section className="panel">
        <h2>Duyệt sản phẩm</h2>
        <p>Đối chiếu mô tả, giá và quyền sử dụng trước khi duyệt. Danh sách xét duyệt chưa cung cấp tệp hình. <a href="/studio/audit">Xem nhật ký</a></p>
        {products.error ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được sản phẩm.</p>
        ) : !products.data?.length ? (
          <p className="muted">Chưa có sản phẩm từ người bán.</p>
        ) : (
          (products.data ?? []).map((p: any) => (
            <div className="admin-review-row" key={p.product_id}>
              <div>
                <strong>{p.title}</strong>
                <small>{p.seller_id?'Gian hàng thành viên':'Đông Xuyên'} · #{String(p.product_id).slice(0,8)}</small>
                <small>{cosmeticTypeLabel(p.product_type)} · {Number(p.price_coins).toLocaleString('vi-VN')} Coin · {REVIEW_STATUS_LABELS[p.status] ?? p.status}</small>
                <p>{p.description}</p>
              </div>
              {p.status === 'pending' && (
                <div className="admin-review-actions">
                  <form action={reviewStoreProduct}>
                    <input type="hidden" name="product_id" value={p.product_id} />
                    <input type="hidden" name="approve" value="true" />
                    <SubmitButton pendingText="Đang duyệt…">Duyệt</SubmitButton>
                  </form>
                  <details className="dx-inline-confirm">
                    <summary className="button-subtle">Từ chối</summary>
                    <p>Xác nhận từ chối sản phẩm {p.title}?</p>
                    <div className="dx-inline-confirm-actions">
                      <form action={reviewStoreProduct}>
                        <input type="hidden" name="product_id" value={p.product_id} />
                        <input type="hidden" name="approve" value="false" />
                        <SubmitButton className="button-subtle" pendingText="Đang xử lý…">Xác nhận từ chối</SubmitButton>
                      </form>
                    </div>
                  </details>
                </div>
              )}
            </div>
          ))
        )}
      </section>
      <section className="panel">
        <h2>Tạo sản phẩm của Đông Xuyên</h2>
        <p className="muted">Biểu mẫu tạo vật phẩm cơ bản. Mẫu có tranh riêng cần nhập qua danh mục đã duyệt.</p>
        <form action={savePlatformProduct} className="store-checkout studio-form-grid">
          <label>Slug<input name="slug" required minLength={3} maxLength={90} pattern="[a-z0-9\-]{3,90}" placeholder="new-pear-frame" /></label>
          <label>Tên sản phẩm<input name="title" minLength={2} maxLength={80} required /></label>
          <label className="is-full">Mô tả<textarea name="description" maxLength={800} /></label>
          <DesignPicker platform/>
          <label>Giá Coin<input name="price_coins" type="number" min="1" max="100000" required /></label>
          <label>Có thể tặng<select name="giftable"><option value="true">Có</option><option value="false">Không</option></select></label>
          <label>Trạng thái<select name="enabled"><option value="true">Hiển thị</option><option value="false">Ẩn</option></select></label>
          <SubmitButton pendingText="Đang tạo…">Tạo sản phẩm</SubmitButton>
        </form>
      </section>
      <section className="panel">
        <h2>Mã khuyến mãi</h2>
        <p className="muted">Thời gian nhập theo giờ Việt Nam (UTC+7).</p>
        <form action={saveStorePromotion} className="store-checkout studio-form-grid">
          <label>Mã code<input name="code" minLength={3} maxLength={24} pattern="[A-Za-z0-9\-]{3,24}" required placeholder="PEAR10" /></label>
          <label>
            Giảm giá (basis points)
            <input name="discount_bps" type="number" min="1" max="5000" required defaultValue="1000" />
            <small>1000 = 10%, tối đa 50%.</small>
          </label>
          <label>Giảm tối đa (Coin)<input name="max_discount_coins" type="number" min="1" max="100000" defaultValue="100" required /></label>
          <label>Bắt đầu<input name="starts_at" type="datetime-local" required /></label>
          <label>Kết thúc<input name="ends_at" type="datetime-local" required /></label>
          <label>Lượt dùng tối đa<input name="max_redemptions" type="number" min="1" max="1000000" placeholder="Không giới hạn" /></label>
          <label>Giới hạn mỗi thành viên<input name="per_user_limit" type="number" min="1" max="20" defaultValue="1" required /></label>
          <label>Trạng thái<select name="enabled"><option value="true">Đang bật</option><option value="false">Tạm tắt</option></select></label>
          <SubmitButton pendingText="Đang lưu…">Lưu mã khuyến mãi</SubmitButton>
        </form>
        <h3>Mã đang quản lý</h3>
        {promotions.error ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được mã khuyến mãi.</p>
        ) : !promotions.data?.length ? (
          <p className="muted">Chưa có mã khuyến mãi nào.</p>
        ) : (
          (promotions.data ?? []).map((p: any) => (
            <div className="ledger-row" key={p.id}>
              <div>
                <strong>{p.code}</strong>
                <small>Giảm {p.discount_bps / 100}% · Tối đa {Number(p.max_discount_coins).toLocaleString('vi-VN')} Coin</small>
              </div>
              <div>
                <strong>{!p.enabled?'Đã tắt':Date.now()<Date.parse(p.starts_at)?'Chưa bắt đầu':Date.now()>Date.parse(p.ends_at)?'Đã hết hạn':'Trong thời gian áp dụng'}</strong>
                <small>{[p.starts_at,p.ends_at].map(d=>new Date(d).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})).join(' – ')} (UTC+7)</small>
              </div>
            </div>
          ))
        )}
      </section>
    </main>
  );
}
