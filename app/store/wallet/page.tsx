import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import CoinTransferForm from '../../../components/coin-transfer-form';
import { isCommunityUuid } from '../../../lib/community-security';
export const dynamic='force-dynamic';
type FriendOption = { user_id: string; display_name: string };
export default async function StoreWalletPage({searchParams}:{searchParams:Promise<{status?:string;to?:string}>}){
 const client=await authClient(); const {data:{user},error}=await client.auth.getUser(); if(error||!user?.email_confirmed_at) redirect('/login');
 const active=await client.rpc('dx_session_active'); if(active.error||active.data!==true) redirect('/login?status=session');
 const [wallet,ledger,transfers,friendsRes]=await Promise.all([
   client.rpc('dx_game_wallet_get'),
   client.rpc('dx_store_coin_ledger_get',{p_limit:40}),
   client.rpc('dx_store_coin_transfer_history',{p_limit:20}),
   client.rpc('dx_list_friends'),
 ]);
 const friends:FriendOption[]=(Array.isArray(friendsRes.data)?friendsRes.data:[]).map((f:any)=>({user_id:f.user_id,display_name:f.display_name}));
 const friendNames=new Map(friends.map(f=>[f.user_id,f.display_name]));
 const coins=wallet.data?.[0]?.coins ?? 0; const {status,to}=await searchParams;
 const initialRecipient=isCommunityUuid(to)?to:'';
 const notices:Record<string,string>={key_conflict:'Mã chuyển Coin đã được dùng với thông tin khác. Hãy kiểm tra lịch sử ví.',sent:'Đã gửi Coin thành công.',insufficient:'Số dư không đủ.',transfer_failed:'Không thể gửi Coin. Chỉ gửi cho bạn bè, tối đa 100 Coin/lần và 300 Coin/ngày.',invalid:'Thông tin chuyển Coin không hợp lệ.'};
 return <main><nav className="studio-nav"><a href="/store">← Cửa hàng</a><a href="/map">Bản đồ</a><a href="/store/orders">Đơn hàng</a><a href="/store/seller">Gian hàng</a><a href="/notifications">Thông báo</a></nav><section className="panel"><p className="eyebrow">东川 · COIN WALLET</p><h1>Ví Đông Xuyên</h1><div className="wallet-balance"><small>Số dư hiện tại</small><strong>{Number(coins).toLocaleString('vi-VN')} Coin</strong><span>Coin là điểm thưởng nội bộ, không có giá trị quy đổi thành tiền thật.</span></div>{status&&notices[status]&&<p role="status">{notices[status]}</p>}</section>
 <div className="store-layout"><section className="panel"><h2>Sổ cái giao dịch</h2>{ledger.error?<p>Không tải được lịch sử.</p>:<div className="ledger-list">{(ledger.data??[]).map((row:any)=><div className="ledger-row" key={row.id}><div><strong>{row.entry_type}</strong><small>{new Date(row.created_at).toLocaleString('vi-VN')} · {row.source_type}</small></div><strong className={Number(row.delta_coins)>=0?'amount-positive':'amount-negative'}>{Number(row.delta_coins)>0?'+':''}{row.delta_coins} Coin</strong><small>Số dư: {row.balance_after_coins}</small></div>)}</div>}</section>
 <aside className="panel"><h2>Tặng Coin cho bạn bè</h2><p className="muted">Chỉ chuyển cho bạn bè đã chấp nhận kết bạn. Tối đa 100 Coin/lần, 300 Coin/ngày.</p><CoinTransferForm result={status ?? ''} friends={friends} initialRecipient={initialRecipient}/><h3>Giao dịch gần đây</h3>{(transfers.data??[]).map((t:any)=><div className="ledger-row" key={t.transfer_id}><div><strong>{t.direction==='sent'?'Đã gửi':'Đã nhận'}</strong><small><a href={'/members/'+t.other_user_id}>{friendNames.get(t.other_user_id)??t.other_user_id}</a></small></div><strong>{t.amount_coins} Coin</strong></div>)}</aside></div></main>;
}
