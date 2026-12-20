import { authClient } from '../../lib/auth';
import { SubNav } from '../../components/sub-nav';
import { SubmitButton } from '../../components/submit-button';
import { cosmeticAccentStyle, cosmeticGlyph, cosmeticTypeLabel } from '../../components/cosmetic-helpers';
import { StoreCheckoutForm } from '../../components/store-checkout-form';
import { addStoreItem, removeStoreItem } from './actions';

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
  seller_id?: string | null;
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
type OwnedItem = { product_id: string; is_equipped?: boolean };

const TYPE_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'profile_frame', label: 'Khung hồ sơ' },
  { key: 'profile_theme', label: 'Chủ đề hồ sơ' },
  { key: 'badge', label: 'Huy hiệu' },
  { key: 'sticker_pack', label: 'Bộ sticker' },
  { key: 'gift', label: 'Quà tặng số' },
] as const;

const OK_STATUSES = new Set(['added', 'removed', 'paid']);

export default async function StorePage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string }> }) {
  let products: Product[] = [];
  let cart: CartItem[] = [];
  let ownedIds = new Set<string>();
  let equippedIds = new Set<string>();
  let userId: string | null = null;
  let coins: number | null = null;
  let walletError = false;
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
        if (walletResult.error) walletError = true;
        else if (walletResult.data?.[0]) coins = Number(walletResult.data[0].coins);
        if (!cartResult.error && Array.isArray(cartResult.data)) cart = cartResult.data as CartItem[];
        if (!friendsResult.error && Array.isArray(friendsResult.data)) friends = friendsResult.data as typeof friends;
        if (!myItemsResult.error && Array.isArray(myItemsResult.data)) {
          const myItems = myItemsResult.data as OwnedItem[];
          ownedIds = new Set(myItems.map((item) => item.product_id));
          equippedIds = new Set(myItems.filter((item) => item.is_equipped).map((item) => item.product_id));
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
        <p className="eyebrow">东川 · CHỢ VẬT PHẨM</p>
        <h1>Góc nhỏ Đông Xuyên</h1>
        <p>Khám phá khung hồ sơ, phong cách, sticker và huy hiệu lấy cảm hứng từ hoa lê. Mọi giao dịch trong cửa hàng sử dụng Coin nội bộ, không phải tiền thật.</p>
        <div className="store-summary">
          <div>
            <small>Số dư của bạn</small>
            <strong>
              {walletError
                ? 'Không tải được số dư'
                : coins === null
                  ? (userId ? '0 Coin' : 'Đăng nhập để xem')
                  : `${coins.toLocaleString('vi-VN')} Coin`}
            </strong>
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
                const isEquipped = equippedIds.has(product.product_id);
                const isOwned = ownedIds.has(product.product_id);
                const inCart = cartIds.has(product.product_id);
                const accentStyle = cosmeticAccentStyle(product.metadata);
                const glyph = cosmeticGlyph(product.metadata, product.product_type);
                const typeLabel = cosmeticTypeLabel(product.product_type);
                return (
                  <article className="store-product" data-product-type={product.product_type} key={product.product_id}>
                    <div className="store-product-art" style={accentStyle}>
                      {product.product_type === 'profile_frame' ? (
                        <>
                          <span className="store-frame-preview" style={accentStyle} aria-hidden="true">{glyph}</span>
                          <span className="store-badge-chip">{typeLabel}</span>
                        </>
                      ) : product.product_type === 'profile_theme' ? (
                        <>
                          <div
                            className="profile-theme-card"
                            style={{
                              ...accentStyle,
                              width: '100%',
                              padding: '10px 14px',
                              borderRadius: '12px',
                              border: '1px solid var(--dx-line)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                            }}
                            aria-hidden="true"
                          >
                            <span style={{ fontSize: '.88rem', fontWeight: 600 }}>{glyph} Bảng màu chủ đề</span>
                            <span
                              style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '50%',
                                background: 'var(--dx-cosmetic-accent, var(--primary))',
                                border: '2px solid var(--surface)',
                                flexShrink: 0,
                              }}
                            />
                          </div>
                          <span className="store-badge-chip">{typeLabel}</span>
                        </>
                      ) : (
                        <span className="store-badge-chip" style={accentStyle}>
                          <span aria-hidden="true">{glyph}</span> {typeLabel}
                        </span>
                      )}
                    </div>
                    <div className="store-product-copy">
                      <div className="store-product-meta">
                        {isEquipped ? (
                          <span className="store-owned-tag">Đang trang bị</span>
                        ) : isOwned ? (
                          <span className="store-owned-tag">Đã sở hữu</span>
                        ) : null}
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
                      ) : product.seller_id && product.seller_id === userId ? (
                        <a className="button-link button-subtle" href="/store/seller">Sản phẩm của bạn</a>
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
              <StoreCheckoutForm
                cartProductIds={cart.map((item) => item.product_id)}
                friends={friends}
                listId="dx-store-friends"
                status={status}
              />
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
