export const audiences={self:'Chỉ mình tôi',friends:'Bạn bè',members:'Mọi thành viên'};
export const feelings={heart:'♥ Yêu thích',flower:'❀ Tặng hoa',clap:'👏 Vỗ tay'};
export function wallId(value:unknown) {
  return typeof value==='string' && /^[1-9]\d{0,18}$/.test(value) &&
    (value.length<19 || value<='9223372036854775807') ? value : null;
}
export function wallUrl(owner:string,before:string|null,thread:string|null=null,older:string|null=null,status='',anchor:string|null=null) {
  const params=new URLSearchParams();
  if(before) params.set('before',before);
  if(thread) params.set('thread',thread);
  if(thread && older) params.set('older',older);
  if(status) params.set('status',status);
  const hash=anchor?'post-'+anchor:(thread?'post-'+thread:'wall');
  return '/members/'+owner+(params.size?'?'+params.toString():'')+'#'+hash;
}
