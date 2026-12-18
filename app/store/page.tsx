import { randomUUID } from 'node:crypto';
import { authClient } from '../../lib/auth';
import { SubNav } from '../../components/sub-nav';
import { SubmitButton } from '../../components/submit-button';
import { cosmeticAccentStyle, cosmeticGlyph, cosmeticTypeLabel } from '../../components/cosmetic-helpers';
import { StoreFriendPicker } from '../../components/store-friend-picker';
import { addStoreItem, checkoutStoreCart, removeStoreItem } from './actions';

export const dynamic = 'force-dynamic';

type Product = {
  product_id: string;
  slug: string;
  title: string;
  description: string;
  product_type: string;
  price_coins: number;
  giftable: boolean;
  category_slug: string;
  category_title: string;
  seller_name: string;
  metadata: Record<string, unknown>;
};
type CartItem = {
  product_id: string;
  title: string;
  product_type: string;
  price_coins: number;
  giftable: boolean;
  category_title: string;
};
type OwnedItem = { product_id: string };

const TYPE_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'profile_frame', label: 'Khung hồ sơ' },
  { key: 'profile_theme', label: 'Chủ đề hồ sơ' },
  { key: 'badge', label: 'Huy hiệu' },
] as const;

const OK_STATUSES = new Set(['added', 'removed', 'paid']);

export default async function StorePage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string }> }) {
  let products: Product[] = [];
  let cart: CartItem[] = [];
  let ownedIds = new Set<string>();
  let userId: string | null = null;
  let coins: number | null = null;
  let friends: Array<{ user_id: string; display_name: string }> = [];

  try {
    const client = await authClient();
    const [catalog, auth] = await Promise.all([
      client.rpc('dx_store_catalog_list', { p_category: null }),
      client.auth.getUser(),
    ]);
    if (!catalog.error && Array.isArray(catalog.data)) products = catalog.data as Product[];
    if (auth.data.user?.email_confirmed_at) {
      const session = await client.rpc('dx_session_active');
      if (!session.error && session.data === true) {
        userId = auth.data.user.id;
        const [walletResult, cartResult, friendsResult, myItemsResult] = await Promise.all([
          client.rpc('dx_game_wallet_get'),
          client.rpc('dx_store_cart_get'),
          client.rpc('dx_list_friends'),
          client.rpc('dx_store_my_items'),
        ]);
        if (!walletResult.error && walletResult.data?.[0]) coins = Number(walletResult.data[0].coins);
        if (!cartResult.error && Array.isArray(cartResult.data)) cart = cartResult.data as CartItem[];
        if (!friendsResult.error && Array.isArray(friendsResult.data)) friends = friendsResult.data as typeof friends;
        if (!myItemsResult.error && Array.isArray(myItemsResult.data)) {
          ownedIds = new Set((myItemsResult.data as OwnedItem[]).map((item) => item.product_id));
        }
      }
    }
  } catch { /* public catalogue gracefully degrades while backend is unconfigured */ }

  const { status, type } = await searchParams;
  const activeType = TYPE_TABS.some((tab) => tab.key === type) ? type ?? 'all' : 'all';
  const visibleProducts = activeType === 'all' ? products : products.filter((p) => p.product_type === activeType);
  const cartIds = new Set(cart.map((item) => item.product_id));
  const total = cart.reduce((sum, item) => sum + Number(item.price_coins), 0);

  const notices: Record<string, string> = {
    key_conflict: 'Mã thanh toán đã dùng cho đơn khác. Kiểm tra lịch sử đơn trước khi thử lại.',
    remove_failed: 'Không thể xóa sản phẩm. Vui lòng kiểm tra lại giỏ hàng.',
    added: 'Đã thêm vào giỏ hàng.',
    removed: 'Đã xóa sản phẩm khỏi giỏ.',
    paid: 'Đơn hàng đã được ghi nhận.',
    insufficient: 'Số dư Coin không đủ.',
    add_failed: 'Không thể thêm sản phẩm.',
    checkout_failed: 'Thanh toán không thành công. Kiểm tra giỏ hàng và thử lại.',
    invalid: 'Thông tin không hợp lệ.',
  };

  return (
    <main>
      <SubNav
        label="Điều hướng cửa hàng"
        items={[
          { href: '/store', label: 'Cửa hàng', active: true },
          { href: '/store/wallet', label: 'Ví Coin' },
          { href: '/store/orders', label: 'Đơn hàng & Kho đồ' },
          { href: '/store/seller', label: 'Kênh người bán' },
        ]}
      />
      <section className="panel store-hero">
        <p className="eyebrow">东川 · DIGITAL MARKET</p>
        <h1>Góc nhỏ Đông Xuyên</h1>
        <p>Khám phá khung hồ sơ, phong cách, sticker và huy hiệu lấy cảm hứng từ hoa lê. Mọi giao dịch trong cửa hàng sử dụng Coin nội bộ, không phải tiền thật.</p>
        <div className="store-summary">
          <div>
            <small>Số dư của bạn</small>
            <strong>{coins === null ? 'Đăng nhập để xem' : `${coins.toLocaleString('vi-VN')} Coin`}</strong>
          </div>
          <a className="button-link" href="/store/wallet">Quản lý ví</a>
          <a className="button-link button-subtle" href="/notifications">Thông báo</a>
        </div>
        {status && notices[status] && (
          <p role="status" className={`store-notice dx-status-banner ${OK_STATUSES.has(status) ? 'is-ok' : 'is-error'}`}>
            {notices[status]}
          </p>
        )}
      </section>
      <div className="store-layout">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Vật phẩm số</h2>
              <p>Vật phẩm được mở khóa ngay sau khi giao dịch thành công.</p>
            </div>
            <span>{visibleProducts.length} sản phẩm</span>
          </div>
          <div className="game-leaderboard-tabs" role="navigation" aria-label="Lọc loại vật phẩm">
            {TYPE_TABS.map((tab) => (
              <a
                key={tab.key}
                href={tab.key === 'all' ? '/store' : `/store?type=${tab.key}`}
                className={`button-link ${activeType === tab.key ? 'is-active' : 'button-subtle'}`}
                aria-current={activeType === tab.key ? 'page' : undefined}
              >
                {tab.label}
              </a>
            ))}
          </div>
          {visibleProducts.length === 0 ? (
            <p className="muted">
              {products.length === 0
                ? 'Chưa có sản phẩm khả dụng hoặc chưa kết nối cơ sở dữ liệu.'
                : 'Không có sản phẩm thuộc mục này.'}
            </p>
          ) : (
            <div className="store-grid">
              {visibleProducts.map((product) => {
                const isOwned = ownedIds.has(product.product_id);
                const inCart = cartIds.has(product.product_id);
                const accentStyle = cosmeticAccentStyle(product.metadata);
                const glyph = cosmeticGlyph(product.metadata, product.product_type);
                return (
                  <article className="store-product" data-product-type={product.product_type} key={product.product_id}>
                    <div className="store-product-art" style={accentStyle}>
                      <span className="store-frame-preview" style={accentStyle}>{glyph}</span>
                      <span className="store-badge-chip">{cosmeticTypeLabel(product.product_type)}</span>
                    </div>
                    <div className="store-product-copy">
                      <div className="store-product-meta">
                        {isOwned && <span className="store-owned-tag">Đã sở hữu</span>}
                        {!isOwned && inCart && <span className="store-owned-tag">Trong giỏ</span>}
                      </div>
                      <h3>{product.title}</h3>
                      <p>{product.description}</p>
                      <small>Thiết kế: {product.seller_name} · {product.giftable ? 'Có thể tặng bạn bè' : 'Dùng cho tài khoản'}</small>
                    </div>
                    <div className="store-product-footer">
                      <strong>{product.price_coins.toLocaleString('vi-VN')} Coin</strong>
                      {!userId ? (
                        <a href="/login">Đăng nhập để mua</a>
                      ) : isOwned ? (
                        <a className="button-link button-subtle" href="/store/orders">Xem trong kho</a>
                      ) : inCart ? (
                        <span className="store-owned-tag">Trong giỏ</span>
                      ) : (
                        <form action={addStoreItem}>
                          <input type="hidden" name="product_id" value={product.product_id} />
                          <SubmitButton pendingText="Đang thêm…">Thêm vào giỏ</SubmitButton>
                        </form>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
        <aside className="panel store-cart">
          <h2>Giỏ hàng</h2>
          {!userId ? (
            <p className="muted">Đăng nhập để lưu giỏ hàng và mua vật phẩm.</p>
          ) : cart.length === 0 ? (
            <p className="muted">Giỏ hàng đang trống.</p>
          ) : (
            <>
              <div className="store-cart-items">
                {cart.map((item) => (
                  <div className="store-cart-row" key={item.product_id}>
                    <div>
                      <strong>{item.title}</strong>
                      <small>{cosmeticTypeLabel(item.product_type)} · {item.price_coins.toLocaleString('vi-VN')} Coin</small>
                    </div>
                    <form action={removeStoreItem}>
                      <input type="hidden" name="product_id" value={item.product_id} />
                      <SubmitButton className="button-subtle" pendingText="Đang xóa…">Xóa</SubmitButton>
                    </form>
                  </div>
                ))}
              </div>
              <div className="store-total">
                <span>Tạm tính</span>
                <strong>{total.toLocaleString('vi-VN')} Coin</strong>
              </div>
              <form action={checkoutStoreCart} className="store-checkout">
                <input type="hidden" name="idempotency_key" value={randomUUID()} />
                <label>
                  Mã khuyến mãi (nếu có)
                  <input name="promo_code" maxLength={24} placeholder="Ví dụ: PEAR10" />
                </label>
                <StoreFriendPicker friends={friends} listId="dx-store-friends" />
                {friends.length > 0 && (
                  <datalist id="dx-store-friends">
                    {friends.map((f) => (
                      <option key={f.user_id} value={f.user_id} label={f.display_name} />
                    ))}
                  </datalist>
                )}
                <SubmitButton pendingText="Đang thanh toán…">Thanh toán bằng Coin</SubmitButton>
                <small>Quà tặng chỉ gửi được cho bạn bè đã chấp nhận kết bạn. Giao dịch vật phẩm số không hỗ trợ hoàn tiền tự động.</small>
              </form>
            </>
          )}
          <div className="store-policy">
            <strong>Thông tin cửa hàng</strong>
            <p>Vật phẩm số · Không giao hàng vật lý · Không nạp/rút tiền thật · Giao dịch được ghi vào sổ cái Coin.</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
