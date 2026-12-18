export const papers = {
  plain: 'Mặc định', blossom: 'Hoa lê', jade: 'Ngọc bích', dusk: 'Ráng chiều', ink: 'Thủy mặc',
} as const;
export type Paper = keyof typeof papers;
export function safePaper(value: unknown): Paper {
  return typeof value === 'string' && Object.hasOwn(papers,value) ? value as Paper : 'plain';
}
export function paperKey(user: string, room: string) {
  return 'dx.chat.paper.v1.' + user + '.' + room;
}
export type ChatMessage = {
  id: string; sender_id: string; sender_name: string; body: string; created_at: string;
  edited_at: string | null; deleted_at: string | null; reply_to: string | null;
};
export function excerpt(message?: ChatMessage) {
  if (!message) return 'Tin nhắn gốc nằm ngoài phần đang xem';
  if (message.deleted_at) return 'Tin nhắn đã được thu hồi';
  const chars = [...message.body.trim().replace(/\s+/gu,' ')];
  return chars.slice(0,96).join('') + (chars.length > 96 ? '…' : '');
}

export function historyPage(rows: ChatMessage[]) {
  const items = rows.slice(0,30).map(row=>row.deleted_at
    ? {...row,body:'Tin nhắn đã được thu hồi',reply_to:null}
    : row);
  return { items, next: rows.length>30 ? items[29].id : null };
}
export function matchParts(text:string,query:string) {
  if(!query) return [text];
  const literal=Array.from(query,ch=>'\\^$.*+?()[]{}|'.includes(ch)?'\\'+ch:ch).join('');
  return text.split(new RegExp('('+literal+')','giu'));
}
