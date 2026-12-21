import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { isCommunityUuid } from '../../../lib/community-security';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import { cosmeticTypeLabel } from '../../../components/cosmetic-helpers';
import { trustedReceipt } from '../../../lib/store-integrity';
import { Inventory, type Owned } from '../../../components/shop/inventory';
import { equipStoreItem, unequipStoreItem } from '../actions';

export const dynamic = 'force-dynamic';

const ORDER_STATUS_LABELS: Record<string, string> = {
  paid: 'Đã thanh toán',
  pending: 'Đang xử lý',
  cancelled: 'Đã hủy',
  refunded: 'Đã hoàn trả',
};

export default async function StoreOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; order?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const active = await client.rpc('dx_session_active');
  if (active.error || active.data !== true) redirect('/login?status=session');

  const [orders, items, profile, notifications] = await Promise.all([
    client.rpc('dx_store_orders_list', { p_limit: 40 }),
    client.rpc('dx_store_my_items'),
    client.from('dx_profiles').select('display_name,avatar_path').eq('user_id',user.id).maybeSingle(),
    client.rpc('dx_notification_center_search',{p_category:'economy',p_limit:50}),
  ]);
  const { status, order } = await searchParams;
  const selectedOrderId = isCommunityUuid(order) ? order : null;
  let detail: any = null;
  if (selectedOrderId) {
    const d = await client.rpc('dx_store_order_detail', { p_order_id: selectedOrderId });
    if (!d.error) detail = d.data;
  }

  const orderRows = Array.isArray(orders.data) ? orders.data : [];
  const itemRows:Owned[] = Array.isArray(items.data) ? items.data : [];

  const verified = Boolean(selectedOrderId && trustedReceipt(detail) && detail.id===selectedOrderId);
  const viewer={name:profile.data?.display_name||'Bạn', avatar:profile.data?.avatar_path ?
    client.storage.from('dx-member-media').getPublicUrl(profile.data.avatar_path).data.publicUrl:null};
  const received=new Set<string>();
  if(Array.isArray(notifications.data?.items)){
    for(const entry of notifications.data.items){
      if(entry.kind==='store_item_received' && entry.payload?.gifted===true)received.add(entry.entity_id);
    }
  }
  return (
    <main className="shop-page">
      <SubNav
        label="Điều hướng cửa hàng"
        items={[
          { href: '/store', label: 'Cửa hàng' },
          { href: '/store/wallet', label: 'Ví Coin' },
          { href: '/store/orders', label: 'Đơn hàng & Kho đồ', active: true },
          { href: '/store/seller', label: 'Kênh người bán' },
        ]}
      />
      <section id="bien-nhan" className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">东川 · ĐƠN HÀNG &amp; KHO ĐỒ</p>
            <h1>Tàng Bảo Các</h1>
          </div>
          <a className="button-link button-subtle" href={`/members/${user.id}`}>Xem hồ sơ công khai ↗</a>
        </div>
        {status === 'equipped' && <p role="status" className="dx-status-banner is-ok">Đã áp dụng vật phẩm cho hồ sơ.</p>}
        {status === 'equip_failed' && <p role="alert" className="dx-status-banner is-error">Vật phẩm này chưa thể trang bị.</p>}
        {status === 'unequipped' && <p role="status" className="dx-status-banner is-ok">Đã tháo vật phẩm khỏi hồ sơ.</p>}
        {status === 'unequip_failed' && <p role="alert" className="dx-status-banner is-error">Không thể tháo vật phẩm này.</p>}
        {verified ? (
          <div className="order-detail">
            <h2>Biên nhận · #{String(detail.id).slice(0,8).toUpperCase()}</h2>
            <p role="status">Đã thanh toán · {new Date(detail.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</p>
            {received.has(detail.id) && <strong>Quà nhận được</strong>}
            {detail.recipient_id && detail.recipient_id!==user.id && <p>Tặng cho <strong>{detail.recipient_display_name || 'Thành viên Đông Xuyên'}</strong></p>}
            {detail.items.map((item:any,i:number)=><p key={i}>{item.title} ({cosmeticTypeLabel(item.product_type)}) · {item.unit_price_coins.toLocaleString('vi-VN')} Coin</p>)}
            {detail.discount_coins>0 && <p>Đã giảm {detail.discount_coins.toLocaleString('vi-VN')} Coin</p>}
            <strong>Tổng cộng {detail.total_coins.toLocaleString('vi-VN')} Coin</strong>
          </div>
        ) : (status==='paid'||order) && <p role="alert">Chưa xác minh được biên nhận. Hãy kiểm tra lịch sử đơn và ví trước khi thử lại.</p>}
        <nav className="shop-quick"><a href="#kho-do">Kho đồ ↓</a><a href="#don-hang">Lịch sử đơn ↓</a><a href="/store/wallet">Đối chiếu ví ↗</a></nav>
      </section>
      <section id="kho-do">
        <div className="shop-row"><h2>Kho vật phẩm</h2><a href="/store">Đến Thương Phố ↗</a></div>
        {items.error || !Array.isArray(items.data) ? <p role="alert">Không tải được kho vật phẩm. <a href="/store/orders">Thử lại</a></p> :
          !itemRows.length ? <p className="shop-state">Kho còn trống. Hãy <a href="/store#bo-suu-tap">thử một bộ sưu tập</a> hoặc xem <a href="/notifications?category=economy">thông báo quà tặng</a>.</p> :
          <Inventory items={itemRows} viewer={viewer} actions={itemRows.map(item=>{
            const canEquip = ['profile_frame','profile_theme','badge'].includes(item.product_type);
            if(!canEquip)return null;
            return <form key={item.entitlement_id} action={item.is_equipped?unequipStoreItem:equipStoreItem}>
              {item.is_equipped ? <input type="hidden" name="product_type" value={item.product_type}/> :
                <input type="hidden" name="product_id" value={item.product_id}/>}
              <SubmitButton className={item.is_equipped?'button-subtle':undefined} pendingText="Đang cập nhật…">
                {item.is_equipped?'Tháo trang bị':'Trang bị'}
              </SubmitButton>
            </form>;
          })}/>}
      </section>
      <section className="panel" id="don-hang">
        <div className="shop-row"><h2>Lịch sử đơn hàng</h2><a href="/notifications?category=economy">Thông báo nhận quà ↗</a></div>
        <p>40 đơn gần nhất · Quà nhận được đánh dấu theo thông báo gần đây.</p>
          {orders.error || !Array.isArray(orders.data) ? (
            <p className="dx-status-banner is-error">Không tải được đơn hàng.</p>
          ) : !orderRows.length ? (
            <p className="muted">Bạn chưa có đơn hàng.</p>
          ) : (
            orderRows.map((o: any) => (
              <a
                className={`ledger-row${selectedOrderId === o.order_id ? ' is-selected' : ''}`}
                key={o.order_id}
                href={`?order=${o.order_id}#bien-nhan`}
              >
                <div>
                  <strong>
                    {o.recipient_id && o.recipient_id!==user.id ? 'Tặng bạn · ' : received.has(o.order_id)?'Quà nhận · ':''}
                    {ORDER_STATUS_LABELS[o.status] ?? o.status} ·{' '}
                    <span title={String(o.order_id)}>#{String(o.order_id).slice(0, 8).toUpperCase()}</span>
                  </strong>
                  <small>{new Date(o.created_at).toLocaleString('vi-VN')} · {o.item_count} vật phẩm</small>
                </div>
                <strong>{Number(o.total_coins).toLocaleString('vi-VN')} Coin</strong>
              </a>
            ))
          )}
        </section>
    </main>
  );
}
