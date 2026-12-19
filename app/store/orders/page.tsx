import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { isCommunityUuid } from '../../../lib/community-security';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import { cosmeticAccentStyle, cosmeticGlyph, cosmeticTypeLabel } from '../../../components/cosmetic-helpers';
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

  const [orders, items] = await Promise.all([
    client.rpc('dx_store_orders_list', { p_limit: 40 }),
    client.rpc('dx_store_my_items'),
  ]);
  const { status, order } = await searchParams;
  const selectedOrderId = isCommunityUuid(order) ? order : null;
  let detail: any = null;
  if (selectedOrderId) {
    const d = await client.rpc('dx_store_order_detail', { p_order_id: selectedOrderId });
    if (!d.error) detail = d.data;
  }

  const orderRows = Array.isArray(orders.data) ? orders.data : [];
  const itemRows = Array.isArray(items.data) ? items.data : [];

  return (
    <main>
      <SubNav
        label="Điều hướng cửa hàng"
        items={[
          { href: '/store', label: 'Cửa hàng' },
          { href: '/store/wallet', label: 'Ví Coin' },
          { href: '/store/orders', label: 'Đơn hàng & Kho đồ', active: true },
          { href: '/store/seller', label: 'Kênh người bán' },
        ]}
      />
      <section className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">东川 · ĐƠN HÀNG &amp; KHO ĐỒ</p>
            <h1>Đơn hàng &amp; vật phẩm</h1>
          </div>
          <a className="button-link button-subtle" href={`/members/${user.id}`}>Xem hồ sơ công khai ↗</a>
        </div>
        {status === 'equipped' && <p role="status" className="dx-status-banner is-ok">Đã áp dụng vật phẩm cho hồ sơ.</p>}
        {status === 'equip_failed' && <p role="alert" className="dx-status-banner is-error">Vật phẩm này chưa thể trang bị.</p>}
        {status === 'unequipped' && <p role="status" className="dx-status-banner is-ok">Đã tháo vật phẩm khỏi hồ sơ.</p>}
        {status === 'unequip_failed' && <p role="alert" className="dx-status-banner is-error">Không thể tháo vật phẩm này.</p>}
        {status === 'paid' && <p role="status" className="dx-status-banner is-ok">Giao dịch đã được ghi nhận.</p>}
        {detail && (
          <div className="order-detail">
            <h2>Chi tiết đơn hàng</h2>
            <p>
              Mã đơn: <strong title={String(detail.id)}>#{String(detail.id).slice(0, 8).toUpperCase()}</strong>
            </p>
            {detail.recipient_id && detail.recipient_id !== user.id && (
              <p>Người nhận: <strong>{detail.recipient_display_name || 'Thành viên Đông Xuyên'}</strong></p>
            )}
            <strong>Tổng cộng: {Number(detail.total_coins).toLocaleString('vi-VN')} Coin</strong>
            {(detail.items ?? []).map((item: any, i: number) => (
              <p key={i}>
                {item.title} ({cosmeticTypeLabel(item.product_type)}) · {Number(item.unit_price_coins).toLocaleString('vi-VN')} Coin
              </p>
            ))}
          </div>
        )}
      </section>
      <div className="store-layout">
        <section className="panel">
          <h2>Lịch sử đơn hàng</h2>
          {orders.error ? (
            <p className="dx-status-banner is-error">Không tải được đơn hàng.</p>
          ) : !orderRows.length ? (
            <p className="muted">Bạn chưa có đơn hàng.</p>
          ) : (
            orderRows.map((o: any) => (
              <a
                className={`ledger-row${selectedOrderId === o.order_id ? ' is-selected' : ''}`}
                key={o.order_id}
                href={`?order=${o.order_id}`}
              >
                <div>
                  <strong>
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
        <aside className="panel">
          <h2>Kho vật phẩm</h2>
          {items.error ? (
            <p className="dx-status-banner is-error">Không tải được kho vật phẩm.</p>
          ) : !itemRows.length ? (
            <p className="muted">Chưa sở hữu vật phẩm nào.</p>
          ) : (
            itemRows.map((item: any) => {
              const canEquip = ['profile_frame','profile_theme','badge'].includes(item.product_type);
              const accentStyle = cosmeticAccentStyle(item.metadata);
              const glyph = cosmeticGlyph(item.metadata, item.product_type);
              return (
                <div className="owned-item" key={item.entitlement_id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span className="store-frame-preview" style={accentStyle} aria-hidden="true">{glyph}</span>
                    <div>
                      <strong>{item.title} {item.is_equipped ? '· Đang dùng' : ''}</strong>
                      <small>{cosmeticTypeLabel(item.product_type)} · Nhận {new Date(item.acquired_at).toLocaleDateString('vi-VN')}</small>
                    </div>
                  </div>
                  {canEquip && !item.is_equipped && (
                    <form action={equipStoreItem}>
                      <input type="hidden" name="product_id" value={item.product_id} />
                      <SubmitButton pendingText="Đang trang bị…">Trang bị</SubmitButton>
                    </form>
                  )}
                  {canEquip && item.is_equipped && (
                    <form action={unequipStoreItem}>
                      <input type="hidden" name="product_type" value={item.product_type} />
                      <SubmitButton className="button-subtle" pendingText="Đang tháo…">Tháo trang bị</SubmitButton>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </aside>
      </div>
    </main>
  );
}
