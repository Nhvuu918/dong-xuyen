import { randomUUID } from 'node:crypto';
import { authClient } from '../../lib/auth';
import { addStoreItem, checkoutStoreCart, removeStoreItem } from './actions';

export const dynamic = 'force-dynamic';
type Product = { product_id: string; slug: string; title: string; description: string; product_type: string; price_coins: number; giftable: boolean; category_slug: string; category_title: string; seller_name: string; metadata: Record<string, unknown> };
type CartItem = { product_id: string; title: string; product_type: string; price_coins: number; giftable: boolean; category_title: string };
const icons: Record<string,string> = { profile_frame:'✿',profile_theme:'山',sticker_pack:'❀',badge:'✧',gift:'🎁' };
export default async function StorePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  let products: Product[] = [];
  let cart: CartItem[] = [];
  let userId: string | null = null;
  let coins: number | null = null;
  let friends: Array<{ user_id: string; display_name: string }> = [];
  try {
    const client = await authClient();
    const [catalog, auth] = await Promise.all([client.rpc('dx_store_catalog_list',{p_category:null}),client.auth.getUser()]);
    if (!catalog.error && Array.isArray(catalog.data)) products = catalog.data as Product[];
    if (auth.data.user?.email_confirmed_at) {
      const session = await client.rpc('dx_session_active');
      if (!session.error && session.data === true) {
        userId = auth.data.user.id;
        const [walletResult, cartResult, friendsResult] = await Promise.all([client.rpc('dx_game_wallet_get'),client.rpc('dx_store_cart_get'),client.rpc('dx_list_friends')]);
        if (!walletResult.error && walletResult.data?.[0]) coins = Number(walletResult.data[0].coins);
        if (!cartResult.error && Array.isArray(cartResult.data)) cart = cartResult.data as CartItem[];
        if (!friendsResult.error && Array.isArray(friendsResult.data)) friends = friendsResult.data as typeof friends;
      }
    }
  } catch { /* public catalogue gracefully degrades while backend is unconfigured */ }
  const total = cart.reduce((sum,item)=>sum+Number(item.price_coins),0);
  const { status } = await searchParams;
  const notices: Record<string,string> = { key_conflict:'Mã thanh toán đã dùng cho đơn khác. Kiểm tra lịch sử đơn trước khi thử lại.',remove_failed:'Không thể xóa sản phẩm. Vui lòng kiểm tra lại giỏ hàng.',added:'Đã thêm vào giỏ hàng.',removed:'Đã xóa sản phẩm khỏi giỏ.',paid:'Đơn hàng đã được ghi nhận.',insufficient:'Số dư Coin không đủ.',add_failed:'Không thể thêm sản phẩm.',checkout_failed:'Thanh toán không thành công. Kiểm tra giỏ hàng và thử lại.',invalid:'Thông tin không hợp lệ.' };
  return <main>
    <nav className="studio-nav"><a href="/">Đông Xuyên • 东川</a><a href="/map">Bản đồ</a><a href="/games">Game Center</a><a href="/community">Cộng đồng</a><a href="/notifications">Thông báo</a><a href="/store/wallet">Ví Coin</a><a href="/store/orders">Đơn hàng</a><a href="/store/seller">Gian hàng</a></nav>
    <section className="panel store-hero">
      <p className="eyebrow">东川 · DIGITAL MARKET</p><h1>Góc nhỏ Đông Xuyên</h1>
      <p>Khám phá khung hồ sơ, phong cách, sticker và huy hiệu lấy cảm hứng từ hoa lê. Mọi giao dịch trong cửa hàng sử dụng Coin nội bộ, không phải tiền thật.</p>
      <div className="store-summary"><div><small>Số dư của bạn</small><strong>{coins === null ? 'Đăng nhập để xem' : `${coins.toLocaleString('vi-VN')} Coin`}</strong></div><a className="button-link" href="/store/wallet">Quản lý ví</a></div>
      {status && notices[status] && <p role="status" className="store-notice">{notices[status]}</p>}
    </section>
    <div className="store-layout">
      <section className="panel"><div className="section-heading"><div><h2>Vật phẩm số</h2><p>Vật phẩm được mở khóa ngay sau khi giao dịch thành công.</p></div><span>{products.length} sản phẩm</span></div>
        {products.length===0 ? <p className="muted">Chưa có sản phẩm khả dụng hoặc chưa kết nối cơ sở dữ liệu.</p> : <div className="store-grid">{products.map(product=><article className="store-product" data-product-type={product.product_type} key={product.product_id}>
          <div className="store-product-art"><span>{icons[product.product_type] ?? '✿'}</span><small>{product.category_title}</small></div>
          <div className="store-product-copy"><h3>{product.title}</h3><p>{product.description}</p><small>Thiết kế: {product.seller_name}</small></div>
          <div className="store-product-footer"><strong>{product.price_coins.toLocaleString('vi-VN')} Coin</strong>{userId ? <form action={addStoreItem}><input type="hidden" name="product_id" value={product.product_id}/><button type="submit">Thêm vào giỏ</button></form> : <a href="/login">Đăng nhập để mua</a>}</div>
        </article>)}</div>}
      </section>
      <aside className="panel store-cart"><h2>Giỏ hàng</h2>{!userId ? <p className="muted">Đăng nhập để lưu giỏ hàng và mua vật phẩm.</p> : cart.length===0 ? <p className="muted">Giỏ hàng đang trống.</p> : <>
        <div className="store-cart-items">{cart.map(item=><div className="store-cart-row" key={item.product_id}><div><strong>{item.title}</strong><small>{item.price_coins} Coin</small></div><form action={removeStoreItem}><input type="hidden" name="product_id" value={item.product_id}/><button className="button-subtle" type="submit">Xóa</button></form></div>)}</div>
        <div className="store-total"><span>Tạm tính</span><strong>{total.toLocaleString('vi-VN')} Coin</strong></div>
        <form action={checkoutStoreCart} className="store-checkout"><input type="hidden" name="idempotency_key" value={randomUUID()}/><label>Mã khuyến mãi (nếu có)<input name="promo_code" maxLength={24} placeholder="Ví dụ: PEAR10"/></label><label>Tặng cho thành viên (không bắt buộc)<input name="recipient_id" list={friends.length>0?'dx-store-friends':undefined} placeholder={friends.length>0?'Chọn bạn bè hoặc nhập UUID':'ID thành viên đã kết bạn'}/></label>{friends.length>0&&<datalist id="dx-store-friends">{friends.map(f=><option key={f.user_id} value={f.user_id} label={f.display_name}/>)}</datalist>}<button type="submit">Thanh toán bằng Coin</button><small>Quà tặng chỉ gửi được cho bạn bè đã chấp nhận kết bạn. Giao dịch vật phẩm số không hỗ trợ hoàn tiền tự động.</small></form>
      </>}
      <div className="store-policy"><strong>Thông tin cửa hàng</strong><p>Vật phẩm số · Không giao hàng vật lý · Không nạp/rút tiền thật · Giao dịch được ghi vào sổ cái Coin.</p></div>
      </aside>
    </div>
  </main>;
}
