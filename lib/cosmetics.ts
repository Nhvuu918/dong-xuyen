// Asset identifiers are application-owned. Never interpolate arbitrary seller data into a path.
export const collections = [
  ['dawn','Đông Xuyên Khai Nguyên','#b74a2c','Nhật luân','Vân Thành','Bình Minh','Bảo rương Khai Nguyên'],
  ['pear','Hoa Lê','#597255','Hoa Lê','Vườn lê tĩnh lặng','Bạch Lê','Sticker Hoa Lê'],
  ['peach','Đào Hoa','#b64259','Đào duyên','Cầu Hồng','Đào xuân','Hồ ly nhỏ'],
  ['moon','Nguyệt Hạ','#5d4b93','Trăng non','Thủy nguyệt','Tử nguyệt','Mộng trăng'],
  ['jade','Sơn Thủy','#16665c','Bích thủy','Thanh Ngọc','Thác mây','Ấm trà Sơn Thủy'],
  ['dragon','Long Phượng','#963126','Lửa thiêng','Long Phượng vũ','Kim Long','Ngọc bội song linh'],
  ['tet','Tết Đông Xuyên','#bc3e26','Đèn xuân','Phố đón giao thừa','Phúc lộc','Lân chúc Tết'],
  ['harvest','Trung Thu','#975626','Thỏ ngọc','Trăng rằm','Vọng nguyệt','Đèn cá chép'],
] as const;
export type Collection = typeof collections[number];
export type ArtItem = { title:string; product_type:string; metadata?:Record<string,unknown> | null };
export const slots = ['profile_frame','profile_theme','badge'] as const;
export const packs = ['pear','peach','moon','tet'];
export const categoryFor = (type:string) => type === 'sticker_pack' ? 'sticker-pack' :
  type === 'badge' || type === 'gift' ? type : 'profile-style';

export function supportsArt(type:string, id:string) {
  return collections.some(c => c[0] === id) && (slots.some(s => s === type) ||
    (type === 'sticker_pack' && packs.includes(id)) || (type === 'gift' && !packs.includes(id)));
}
export function artwork(item:ArtItem) {
  const {metadata:m,product_type:t}=item;
  const id = typeof m?.design === 'string' ? m.design :
    m?.icon === 'flower-2' ? 'pear' : m?.icon === 'waves' ? 'jade' : m?.icon === 'sunrise' ? 'dawn' : '';
  return supportsArt(t,id) ? collections.find(c=>c[0]===id) : undefined;
}
export function artUrl(type:string,c:Collection,n=1) {
  const id=c[0];
  if (!supportsArt(type,id)) return null;
  if (type==='sticker_pack') return [1,2,3].includes(n) ? '/shop/sticker-'+id+'-'+n+'.webp' : null;
  if (type==='gift') return '/shop/gift-'+id+'.webp';
  if (type==='profile_frame') return '/shop/frame-'+id+'.svg';
  return '/shop/'+(type==='badge'?'seal':'theme')+'-'+id+'.webp';
}
export const designs = collections.flatMap(c => [...slots, packs.includes(c[0])?'sticker_pack':'gift'].map((type,i) => ({
  title:String(c[i+3]), product_type:type, slug:'dx-'+c[0]+'-'+type.replace('_','-'),
  metadata:{design:c[0],accent:c[2]}, collection:c[1],
})));
export function fold(text:string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replaceAll('đ','d').trim();
}
export function matching(item:ArtItem, query:string) {
  return fold(item.title+' '+(artwork(item)?.[1]??'')).includes(fold(query));
}
