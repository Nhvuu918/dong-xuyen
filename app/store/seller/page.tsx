import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import { applySeller, saveSellerProduct } from '../actions';

export const dynamic = 'force-dynamic';

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  profile_frame: 'Khung hồ sơ',
  profile_theme: 'Chủ đề hồ sơ',
  sticker_pack: 'Bộ sticker',
  badge: 'Huy hiệu',
  gift: 'Quà tặng số',
};

const PRODUCT_STATUS_LABELS: Record<string, string> = {
  draft: 'Bản nháp',
  pending: 'Chờ duyệt',
  active: 'Đang bán',
  rejected: 'Từ chối',
  archived: 'Đã lưu trữ',
};

const SELLER_STATUS_LABELS: Record<string, string> = {
  approved: 'Đã duyệt',
  pending: 'Chờ duyệt',
  rejected: 'Từ chối',
  suspended: 'Tạm ngưng',
};

function defaultCategorySlug(productType: string): string {
  if (productType === 'sticker_pack') return 'sticker-pack';
  if (productType === 'badge') return 'badge';
  if (productType === 'gift') return 'gift';
  return 'profile-style';
}

const OK_STATUSES = new Set(['applied', 'product_pending']);

export default async function SellerPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const active = await client.rpc('dx_session_active');
  if (active.error || active.data !== true) redirect('/login?status=session');

  const [seller, products] = await Promise.all([
    client.rpc('dx_store_seller_get'),
    client.rpc('dx_store_seller_products_list'),
  ]);
  const profile = seller.data?.[0] ?? null;
  const productRows = Array.isArray(products.data) ? products.data : [];
  const { status } = await searchParams;

  const notices: Record<string, string> = {
    applied: 'Đã gửi hồ sơ người bán. Chờ Admin xét duyệt.',
    product_pending: 'Sản phẩm đã gửi duyệt.',
    apply_failed: 'Không thể gửi hồ sơ.',
    product_failed: 'Không thể lưu sản phẩm.',
    invalid: 'Thông tin không hợp lệ.',
  };

  return (
    <main>
      <SubNav
        label="Điều hướng cửa hàng"
        items={[
          { href: '/store', label: 'Cửa hàng' },
          { href: '/store/wallet', label: 'Ví Coin' },
          { href: '/store/orders', label: 'Đơn hàng & Kho đồ' },
          { href: '/store/seller', label: 'Kênh người bán', active: true },
        ]}
      />
      <section className="panel">
        <p className="eyebrow">东川 · KÊNH NGƯỜI BÁN</p>
        <h1>Gian hàng thành viên</h1>
        <p>Người bán có thể đăng sản phẩm số, nhận Coin khi có đơn. Hoa hồng nền tảng là 10%. Không hỗ trợ sản phẩm vật lý hoặc rút Coin ra tiền thật.</p>
        {status && notices[status] && (
          <p role="status" className={`dx-status-banner ${OK_STATUSES.has(status) ? 'is-ok' : 'is-error'}`}>
            {notices[status]}
          </p>
        )}
      </section>
      {seller.error ? (
        <section className="panel">
          <p role="alert" className="dx-status-banner is-error">Không tải được hồ sơ gian hàng. Vui lòng thử lại sau.</p>
        </section>
      ) : !profile || profile.status === 'rejected' ? (
        <section className="panel">
          {profile?.status === 'rejected' && (
            <p role="status" className="dx-status-banner is-error">
              Hồ sơ gian hàng trước đó chưa được duyệt. Bạn có thể chỉnh sửa tên hoặc giới thiệu và gửi đăng ký lại.
            </p>
          )}
          <h2>Đăng ký gian hàng</h2>
          <form action={applySeller} className="store-checkout">
            <label>
              Tên gian hàng
              <input name="store_name" minLength={2} maxLength={60} defaultValue={profile?.store_name ?? ''} required />
            </label>
            <label>
              Giới thiệu
              <textarea name="description" maxLength={500} defaultValue={profile?.description ?? ''} />
            </label>
            <SubmitButton pendingText="Đang gửi…">Gửi đăng ký</SubmitButton>
          </form>
        </section>
      ) : (
        <>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>{profile.store_name}</h2>
                <p>{profile.description}</p>
              </div>
              <span className={`seller-status ${profile.status}`}>
                {SELLER_STATUS_LABELS[profile.status] ?? profile.status}
              </span>
            </div>
          </section>
          {profile.status === 'approved' && (
            <section className="panel">
              <h2>Đăng sản phẩm số</h2>
              <form action={saveSellerProduct} className="store-checkout">
                <label>
                  Tên sản phẩm
                  <input name="title" minLength={2} maxLength={80} required />
                </label>
                <label>
                  Mô tả
                  <textarea name="description" maxLength={800} />
                </label>
                <label>
                  Danh mục
                  <select name="category_slug">
                    <option value="profile-style">Diện mạo hồ sơ</option>
                    <option value="sticker-pack">Sticker</option>
                    <option value="badge">Huy hiệu</option>
                    <option value="gift">Quà tặng</option>
                  </select>
                </label>
                <label>
                  Loại vật phẩm
                  <select name="product_type">
                    <option value="profile_frame">Khung avatar</option>
                    <option value="profile_theme">Chủ đề hồ sơ</option>
                    <option value="sticker_pack">Bộ sticker</option>
                    <option value="badge">Huy hiệu</option>
                    <option value="gift">Quà tặng số</option>
                  </select>
                </label>
                <label>
                  Giá (Coin)
                  <input name="price_coins" type="number" min="1" max="100000" required />
                </label>
                <label>
                  Có thể tặng
                  <select name="giftable">
                    <option value="true">Có</option>
                    <option value="false">Không</option>
                  </select>
                </label>
                <SubmitButton pendingText="Đang gửi duyệt…">Gửi sản phẩm để duyệt</SubmitButton>
              </form>
            </section>
          )}
          <section className="panel">
            <h2>Sản phẩm của gian hàng</h2>
            {products.error ? (
              <p className="dx-status-banner is-error">Không tải được sản phẩm.</p>
            ) : !productRows.length ? (
              <p className="muted">Chưa có sản phẩm.</p>
            ) : (
              productRows.map((p: any) => (
                <div className="ledger-row" key={p.product_id} style={{ display: 'grid', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                    <div>
                      <strong>{p.title}</strong>
                      <small>
                        {PRODUCT_TYPE_LABELS[p.product_type] ?? p.product_type} · {Number(p.price_coins).toLocaleString('vi-VN')} Coin · {PRODUCT_STATUS_LABELS[p.status] ?? p.status}
                      </small>
                    </div>
                    <span>{new Date(p.updated_at).toLocaleDateString('vi-VN')}</span>
                  </div>
                  {profile.status === 'approved' && p.status !== 'archived' && (
                    <details>
                      <summary>Chỉnh sửa</summary>
                      <p className="muted" style={{ margin: '8px 0 0', fontSize: '.85rem' }}>
                        Lưu ý: Khi cập nhật sản phẩm, vui lòng kiểm tra và xác nhận lại Danh mục và tùy chọn Có thể tặng trước khi lưu.
                      </p>
                      <form action={saveSellerProduct} className="store-checkout" style={{ marginTop: '10px' }}>
                        <input type="hidden" name="product_id" value={p.product_id} />
                        <label>
                          Tên sản phẩm
                          <input name="title" minLength={2} maxLength={80} defaultValue={p.title} required />
                        </label>
                        <label>
                          Mô tả
                          <textarea name="description" maxLength={800} defaultValue={p.description ?? ''} />
                        </label>
                        <label>
                          Danh mục
                          <select name="category_slug" defaultValue={defaultCategorySlug(p.product_type)}>
                            <option value="profile-style">Diện mạo hồ sơ</option>
                            <option value="sticker-pack">Sticker</option>
                            <option value="badge">Huy hiệu</option>
                            <option value="gift">Quà tặng</option>
                          </select>
                        </label>
                        <label>
                          Loại vật phẩm
                          <select name="product_type" defaultValue={p.product_type}>
                            <option value="profile_frame">Khung avatar</option>
                            <option value="profile_theme">Chủ đề hồ sơ</option>
                            <option value="sticker_pack">Bộ sticker</option>
                            <option value="badge">Huy hiệu</option>
                            <option value="gift">Quà tặng số</option>
                          </select>
                        </label>
                        <label>
                          Giá (Coin)
                          <input name="price_coins" type="number" min="1" max="100000" defaultValue={p.price_coins} required />
                        </label>
                        <label>
                          Có thể tặng
                          <select name="giftable" defaultValue="true">
                            <option value="true">Có</option>
                            <option value="false">Không</option>
                          </select>
                        </label>
                        <SubmitButton pendingText="Đang cập nhật…">Lưu chỉnh sửa</SubmitButton>
                      </form>
                    </details>
                  )}
                </div>
              ))
            )}
          </section>
        </>
      )}
    </main>
  );
}
