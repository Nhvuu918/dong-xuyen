import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { SubNav } from '../../../components/sub-nav';
import CoinTransferForm from '../../../components/coin-transfer-form';
import { isCommunityUuid } from '../../../lib/community-security';

export const dynamic = 'force-dynamic';

type FriendOption = { user_id: string; display_name: string };

const ENTRY_TYPE_LABELS: Record<string, string> = {
  opening_balance: 'Số dư ban đầu',
  game_reward: 'Thưởng trò chơi',
  achievement_reward: 'Thưởng thành tựu',
  quest_reward: 'Thưởng nhiệm vụ',
  purchase: 'Mua vật phẩm',
  seller_sale: 'Doanh thu bán hàng',
  coin_gift_sent: 'Tặng Coin cho bạn',
  coin_gift_received: 'Nhận quà Coin',
  admin_adjustment: 'Điều chỉnh quản trị',
};

const SOURCE_TYPE_LABELS: Record<string, string> = {
  system: 'Hệ thống',
  wallet_update: 'Cập nhật ví',
  store_order: 'Đơn hàng cửa hàng',
  coin_transfer: 'Chuyển Coin',
  map_checkin: 'Check-in Sơn Hà Đồ',
  game_room: 'Phòng trò chơi',
};

export default async function StoreWalletPage({ searchParams }: { searchParams: Promise<{ status?: string; to?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const active = await client.rpc('dx_session_active');
  if (active.error || active.data !== true) redirect('/login?status=session');

  const [wallet, ledger, transfers, friendsRes] = await Promise.all([
    client.rpc('dx_game_wallet_get'),
    client.rpc('dx_store_coin_ledger_get', { p_limit: 40 }),
    client.rpc('dx_store_coin_transfer_history', { p_limit: 20 }),
    client.rpc('dx_list_friends'),
  ]);

  const friends: FriendOption[] = !friendsRes.error && Array.isArray(friendsRes.data)
    ? friendsRes.data.map((f: any) => ({
        user_id: f.user_id,
        display_name: f.display_name,
      }))
    : [];
  const friendNames = new Map(friends.map((f) => [f.user_id, f.display_name]));
  const walletRow = !wallet.error && Array.isArray(wallet.data) ? wallet.data[0] : null;
  const coins = walletRow ? Number(walletRow.coins) : null;
  const { status, to } = await searchParams;
  const initialRecipient = isCommunityUuid(to) ? to : '';
  const ledgerRows = !ledger.error && Array.isArray(ledger.data) ? ledger.data : [];
  const transferRows = !transfers.error && Array.isArray(transfers.data) ? transfers.data : [];

  const notices: Record<string, string> = {
    key_conflict: 'Mã chuyển Coin đã được dùng với thông tin khác. Hãy kiểm tra lịch sử ví.',
    sent: 'Đã gửi Coin thành công.',
    insufficient: 'Số dư không đủ.',
    transfer_failed: 'Không thể gửi Coin. Chỉ gửi cho bạn bè, tối đa 100 Coin/lần và 300 Coin/ngày.',
    invalid: 'Thông tin chuyển Coin không hợp lệ.',
  };

  return (
    <main>
      <SubNav
        label="Điều hướng cửa hàng"
        items={[
          { href: '/store', label: 'Cửa hàng' },
          { href: '/store/wallet', label: 'Ví Coin', active: true },
          { href: '/store/orders', label: 'Đơn hàng & Kho đồ' },
          { href: '/store/seller', label: 'Kênh người bán' },
        ]}
      />
      <section className="panel">
        <p className="eyebrow">东川 · VÍ ĐÔNG XUYÊN</p>
        <h1>Ví Đông Xuyên</h1>
        <div className="wallet-balance">
          <small>Số dư hiện tại</small>
          {wallet.error ? (
            <p role="alert" className="dx-status-banner is-error">Không tải được số dư ví Coin. Vui lòng thử lại sau.</p>
          ) : (
            <strong>{coins !== null ? `${coins.toLocaleString('vi-VN')} Coin` : '0 Coin'}</strong>
          )}
          <span>Coin là điểm thưởng nội bộ, không có giá trị quy đổi thành tiền thật.</span>
        </div>
        {status && notices[status] && (
          <p role="status" className={`dx-status-banner ${status === 'sent' ? 'is-ok' : 'is-error'}`}>
            {notices[status]}
          </p>
        )}
      </section>
      <div className="store-layout">
        <section className="panel">
          <h2>Sổ cái giao dịch</h2>
          {ledger.error ? (
            <p className="dx-status-banner is-error">Không tải được lịch sử.</p>
          ) : ledgerRows.length === 0 ? (
            <p className="muted">Chưa có giao dịch nào được ghi nhận.</p>
          ) : (
            <div className="ledger-list">
              {ledgerRows.map((row: any) => (
                <div className="ledger-row" key={row.id}>
                  <div>
                    <strong>{ENTRY_TYPE_LABELS[row.entry_type] ?? row.entry_type}</strong>
                    <small>
                      {new Date(row.created_at).toLocaleString('vi-VN')} · {SOURCE_TYPE_LABELS[row.source_type] ?? row.source_type}
                    </small>
                  </div>
                  <strong className={Number(row.delta_coins) >= 0 ? 'amount-positive' : 'amount-negative'}>
                    {Number(row.delta_coins) > 0 ? '+' : ''}
                    {Number(row.delta_coins).toLocaleString('vi-VN')} Coin
                  </strong>
                  <small>Số dư: {Number(row.balance_after_coins).toLocaleString('vi-VN')} Coin</small>
                </div>
              ))}
            </div>
          )}
        </section>
        <aside className="panel">
          <h2>Tặng Coin cho bạn bè</h2>
          <p className="muted">Chỉ chuyển cho bạn bè đã chấp nhận kết bạn. Tối đa 100 Coin/lần, 300 Coin/ngày.</p>
          {friendsRes.error && (
            <p role="status" className="dx-status-banner is-error">Không tải được danh sách bạn bè để chọn nhanh.</p>
          )}
          <CoinTransferForm friends={friends} initialRecipient={initialRecipient} />
          <h3>Giao dịch gần đây</h3>
          {transfers.error ? (
            <p role="alert" className="dx-status-banner is-error">Không tải được giao dịch chuyển Coin gần đây.</p>
          ) : transferRows.length === 0 ? (
            <p className="muted">Chưa có giao dịch tặng hoặc nhận Coin gần đây.</p>
          ) : (
            transferRows.map((t: any) => (
              <div className="ledger-row" key={t.transfer_id}>
                <div>
                  <strong>{t.direction === 'sent' ? 'Đã gửi' : 'Đã nhận'}</strong>
                  <small>
                    {t.other_user_id ? <Link href={`/members/${t.other_user_id}`}>
                      {t.other_display_name || friendNames.get(t.other_user_id) || 'Thành viên Đông Xuyên'}
                    </Link> : 'Giao dịch đã ẩn danh'}
                  </small>
                </div>
                <strong>{Number(t.amount_coins).toLocaleString('vi-VN')} Coin</strong>
              </div>
            ))
          )}
        </aside>
      </div>
    </main>
  );
}
