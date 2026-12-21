import { authClient } from '../../lib/auth';
import { authFetch } from '../../lib/session-access';
import { cartSnapshot, type CartLine } from '../../lib/store-integrity';
import { SubNav } from '../../components/sub-nav';
import { SubmitButton } from '../../components/submit-button';
import { cosmeticTypeLabel } from '../../components/cosmetic-helpers';
import { StoreCheckoutForm } from '../../components/store-checkout-form';
import { removeStoreItem } from './actions';
import { Market, CollectionGallery, type Product } from '../../components/shop/market';
import { Artwork, type Viewer } from '../../components/shop/art';
import { artwork } from '../../lib/cosmetics';

export const dynamic = 'force-dynamic';

export default async function StorePage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string }> }) {
  let products:Product[]=[];
  let catalogError=true;
  let cart:CartLine[]|null=null;
  let owned:Record<string,boolean>|null=null;
  let userId:string|null=null;
  let viewer:Viewer|undefined;
  let coins:number|null=null;
  let friends:{user_id:string;display_name:string}[]=[];
  let friendError=false;
  let sessionError=false;
  try {
    const client=await authClient(false,authFetch(AbortSignal.timeout(10000)));
    const [catalog,auth]=await Promise.all([client.rpc('dx_store_catalog_list',{p_category:null}),client.auth.getUser()]);
    if(!catalog.error && Array.isArray(catalog.data)){
      products=catalog.data;
      catalogError=false;
    }
    if(auth.error && auth.error.name!=='AuthSessionMissingError')sessionError=true;
    if(auth.data.user?.email_confirmed_at){
      const active=await client.rpc('dx_session_active');
      if(!active.error && active.data===true){
        userId=auth.data.user.id;
        const [wallet,basket,relationships,items,profile]=await Promise.all([
          client.rpc('dx_game_wallet_get'),client.rpc('dx_store_cart_get'),client.rpc('dx_list_friends'),
          client.rpc('dx_store_my_items'),
          client.from('dx_profiles').select('display_name,avatar_path').eq('user_id',userId).maybeSingle(),
        ]);
        const balance=wallet.data?.[0]?.coins;
        if(!wallet.error && balance!=null && Number.isSafeInteger(Number(balance)))coins=Number(balance);
        if(!basket.error && Array.isArray(basket.data))cart=basket.data;
        if(!items.error && Array.isArray(items.data))owned=Object.fromEntries(items.data.map((item:{product_id:string;is_equipped:boolean})=>[item.product_id,item.is_equipped]));
        friendError=!!relationships.error || !Array.isArray(relationships.data);
        if(!friendError)friends=relationships.data.map(({user_id,display_name}:{user_id:string;display_name:string})=>({user_id,display_name}));
        viewer={name:profile.data?.display_name||'Bạn',avatar:profile.data?.avatar_path?
          client.storage.from('dx-member-media').getPublicUrl(profile.data.avatar_path).data.publicUrl:null};
      } else sessionError=true;
    }
  }catch{sessionError=true}

  const {status,type}=await searchParams;
  const total=cart?.reduce((sum,p)=>sum+p.price_coins,0)??0;
  const display=products.map(product=>({...product,seller_id:product.seller_id && product.seller_id === userId?userId:null}));
  const ready=cart?.every(row=>display.some(p=>p.product_id===row.product_id && p.price_coins===row.price_coins &&
    (!['sticker_pack','gift'].includes(p.product_type)||artwork(p)))) && !!owned;
  const notices:Record<string,string>={
    added:'Đã thêm vào giỏ hàng.',removed:'Đã xóa khỏi giỏ hàng.',invalid:'Thông tin chưa hợp lệ.',
    add_failed:'Chưa thể thêm. Kiểm tra kho đồ, tình trạng mở bán và giới hạn 20 vật phẩm trong giỏ.',
    remove_failed:'Chưa thể xóa. Hãy tải lại giỏ hàng.',
  };
  return <main className="shop-page">
    <SubNav label="Điều hướng cửa hàng" items={[
      {href:'/store',label:'Cửa hàng',active:true},{href:'/store/wallet',label:'Ví Coin'},
      {href:'/store/orders',label:'Kho đồ'},{href:'/store/orders#don-hang',label:'Đơn hàng'},
      {href:'/store/seller',label:'Kênh người bán'},
    ]}/>
    <section className="shop-banner">
      <picture>
        <source media="(max-width:700px)" type="image/avif" srcSet="/shop/pho-720.avif"/>
        <source type="image/avif" srcSet="/shop/pho-1560.avif"/>
        <source media="(max-width:700px)" srcSet="/shop/pho-720.webp"/>
        <img alt="" src="/shop/pho-1560.webp" fetchPriority="high" width={1560} height={520}/>
      </picture>
      <div>
        <a href="/map">← Sơn Hà Đồ</a>
        <h1>Thương Phố <span lang="zh-Hans">商街</span></h1>
        <p>Ghé bến sông, chọn một món cho mình hoặc gửi tặng bạn bè.</p>
        <div className="shop-actions">
          <a href={userId?'/store/wallet':'/login'}>{userId?(coins===null?'Chưa rõ số dư':'Ví · '+coins.toLocaleString('vi-VN')+' Coin'):'Đăng nhập để xem ví'}</a>
          <a href="#bo-suu-tap">Bộ sưu tập ↓</a>
        </div>
      </div>
    </section>
    {status && Object.hasOwn(notices,status) && <p role="status" className="shop-state">{notices[status]} {status==='added' && <a href="#gio-hang">Xem giỏ hàng ↓</a>}</p>}
    {!catalogError && sessionError && <p role="alert">Chưa xác nhận được phiên. <a href="/login">Đăng nhập lại</a></p>}
    {userId && (!owned||coins===null) && <p role="alert">Chưa tải đủ thông tin kho hoặc ví. <a href="/store">Thử lại</a></p>}
    {userId && <nav className="shop-quick"><a href="/store/orders">Tàng Bảo Các ↗</a><a href="#gio-hang">Giỏ hàng {cart && '('+cart.length+')'} ↓</a></nav>}
    <div className={'shop-layout'+(userId?' with-cart':'')}>
      <Market products={display} viewer={viewer} initial={type} userId={userId} owned={owned} cart={cart?.map(p=>p.product_id)??null} coins={coins} error={catalogError}/>
      {userId && <aside className="shop-basket" id="gio-hang">
        <h2>Giỏ hàng</h2>
        {!cart?<p role="alert">Chưa tải được giỏ hàng. <a href="/store">Thử lại</a></p>:!cart.length?
          <p>Chưa có vật phẩm trong giỏ. <a href="#gian-hang">Chọn vật phẩm</a></p>:<>
          {cart.map(p=>{
            const full=display.find(item=>item.product_id===p.product_id);
            return <div className="shop-line" key={p.product_id}>
              {full && <Artwork item={full}/>}
              <div><strong>{p.title}</strong><small>{cosmeticTypeLabel(p.product_type)} · {p.price_coins.toLocaleString('vi-VN')} Coin</small></div>
              <form action={removeStoreItem}><input type="hidden" name="product_id" value={p.product_id}/>
                <SubmitButton className="button-subtle" aria-label={'Xóa '+p.title}>Xóa</SubmitButton></form>
            </div>;
          })}
          <div className="shop-row"><strong>Tạm tính</strong><b>{total.toLocaleString('vi-VN')} Coin</b></div>
          {friendError && <p role="alert">Chưa tải được bạn bè. <a href="/store">Tải lại để tặng</a></p>}
          {!ready?<p role="alert">Giỏ có vật phẩm chưa xác minh được. Tải lại hoặc xóa vật phẩm trước khi mua.</p>:
            <StoreCheckoutForm key={cartSnapshot(cart)+userId} userId={userId} quote={cartSnapshot(cart)} total={total}
              coins={coins} giftable={cart.every(p=>p.giftable)} friends={friends} listId="dx-store-friends"/>}
          </>}
        <a href="/store/orders#don-hang">Kiểm tra đơn đã thanh toán</a>
      </aside>}
    </div>
    <CollectionGallery viewer={viewer}/>
    <section className="shop-guide"><h2>Lần đầu đến Thương Phố?</h2>
      <p>Coin dùng trong Đông Xuyên, không nạp hoặc rút tiền thật. Xem <a href="/games#thanh-tuu">thành tựu và phần thưởng trò chơi</a> hoặc <a href="/store/wallet">lịch sử ví</a>.</p>
      <p>Mua xong, vào <a href="/store/orders">Tàng Bảo Các</a> để trang bị. Mỗi loại khung, chủ đề và huy hiệu có một vị trí trên <a href="/account">hồ sơ</a>. Quà đến từ <a href="/community">bạn bè</a> có thể xem ở <a href="/notifications">Thông báo</a>.</p>
    </section>
  </main>;
}
