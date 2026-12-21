// Coordinates are pixels of the original illustration, with origin at its top left.
export const world = { width: 1536, height: 1024 };
export const placesUrl = '/map?view=places';
export const eventUrl = placesUrl + '#su-kien';
export type Audience = 'guest' | 'member' | 'admin' | 'unknown';
type Access = 'public' | 'member' | 'admin';
type Gate = { title: string; href: string; access: Access };
const open = (title: string, href: string, access: Access = 'public'): Gate => ({ title, href, access });

export const landmarks = {
  city:    { x:773,  y:408, w:420, h:218, label:565, icon:'gate' },
  tea:     { x:261,  y:455, w:202, h:158, label:555, icon:'tea' },
  games:   { x:437,  y:196, w:184, h:146, label:301, icon:'board' },
  arts:    { x:1084, y:167, w:244, h:184, label:282, icon:'brush' },
  market:  { x:430,  y:719, w:310, h:187, label:857, icon:'shop' },
  events:  { x:1300, y:454, w:293, h:181, label:573, icon:'drum' },
  garden:  { x:1093, y:717, w:303, h:170, label:849, icon:'house' },
  beyond:  { x:1385, y:149, w:187, h:155, label:244, icon:'cloud' },
} as const;
export type RegionId = keyof typeof landmarks;

export type Region = {
  id: RegionId; name: string; han: string; description: string;
  activity: string; availability: 'open' | 'planned'; gates: Gate[];
};
export const regions: Region[] = [
  { id:'city', name:'Đông Xuyên Thành', han:'东川城', activity:'Quảng trường', availability:'open',
    description:'Bốn cây cầu nối đôi bờ sông với cổng thành. Từ đây, về trang chủ hoặc ghé cộng đồng để xem tin mới.',
    gates:[open('Trang chủ','/'), open('Cộng đồng','/community','member'), open('Thông báo','/notifications','member')] },
  { id:'tea', name:'Trà Quán', han:'茶馆', activity:'Trò chuyện', availability:'open',
    description:'Dưới tán đào bên bến nước, ngồi lại bên ấm trà và tiếp tục câu chuyện cùng bạn bè.',
    gates:[open('Trò chuyện','/community','member')] },
  { id:'games', name:'Kỳ Viện', han:'棋院', activity:'Trò chơi', availability:'open',
    description:'Men theo bậc đá giữa rừng trúc đến đình cờ. Chọn một ván Caro hoặc thử sức với ô số.',
    gates:[open('Trung tâm trò chơi','/games'),open('Caro 15×15','/games#gomoku-board'),open('Sudoku','/games#sudoku-board'),open('XO và Ghép cặp','/games#xo-board')] },
  { id:'arts', name:'Văn Uyển', han:'文苑', activity:'Studio', availability:'open',
    description:'Sau thác bạc là thư viện trên núi. Quản trị viên biên tập nội dung và quản lý kho hình ảnh tại đây.',
    gates:[open('Studio','/studio','admin'),open('Thư viện media','/studio/media','admin')] },
  { id:'market', name:'Thương Phố', han:'商街', activity:'Cửa hàng', availability:'open',
    description:'Thuyền vừa cập bến. Dạo qua các gian hàng để xem vật phẩm và mở kho của bạn.',
    gates:[open('Cửa hàng','/store'),open('Đơn hàng','/store/orders','member'),open('Ví Coin','/store/wallet','member')] },
  { id:'events', name:'Hội Đài', han:'会台', activity:'Sự kiện', availability:'open',
    description:'Theo tiếng trống đến sân hội bên sông. Xem lịch gặp gỡ và địa điểm tổ chức ngoài đời.',
    gates:[open('Sự kiện sắp tới',eventUrl),open('Địa điểm',placesUrl)] },
  { id:'garden', name:'Tư Viện', han:'私院', activity:'Tài khoản', availability:'open',
    description:'Qua cổng trăng là khoảng sân riêng bên hồ sen. Chỉnh hồ sơ, thay ảnh đại diện hoặc xem thành tựu.',
    gates:[open('Tài khoản','/account','member'),open('Ảnh đại diện','/account#anh-dai-dien','member'),open('Thành tựu','/games#thanh-tuu','member')] },
  { id:'beyond', name:'Vân Ngoại', han:'云外', activity:'Vùng đất mới', availability:'planned',
    description:'Trên tầng mây phía đông bắc còn dấu tích một cổ môn. Đường đến đảo chưa mở.', gates:[] },
];

// This only determines which shortcuts to offer. Destination pages enforce their own access.
export function navigation(region: Region, audience: Audience) {
  if (region.availability !== 'open') return { state:'closed' as const, links:[] };
  const links = region.gates.filter(g => g.access === 'public' || audience === 'admin' ||
    (g.access === 'member' && audience === 'member'));
  if (links.length) return { state:'available' as const, links };
  const state = audience === 'guest' ? 'login' : audience === 'unknown' ? 'unknown' : 'denied';
  return { state, links };
}

export function geographicView(params: Record<string, unknown>) {
  return params.view === 'places' || ['q','category','country','status'].some(k => params[k] !== undefined);
}
export function legacyAnchor(hash: string) {
  return hash === '#su-kien' || hash === '#lich-su-checkin' ? placesUrl + hash : null;
}

export const lights = { auto:'Tự động', dawn:'Bình minh', day:'Ban ngày', dusk:'Hoàng hôn', night:'Ban đêm' };
export type Light = keyof typeof lights;
export function localLight(hour: number): Exclude<Light,'auto'> {
  if (hour < 5 || hour >= 19) return 'night';
  return hour < 7 ? 'dawn' : hour < 17 ? 'day' : 'dusk';
}

// Cosmetic presets only. No business events, rewards or location data.
export const decorations = {
  spring:{ title:'Xuân', shape:'petal', color:'#ffb4cb' },
  summer:{ title:'Hạ', shape:'spark', color:'#e5ffc1' },
  autumn:{ title:'Thu', shape:'leaf', color:'#ec903b' },
  winter:{ title:'Đông', shape:'snow', color:'#fff' },
  tet:{ title:'Tết', shape:'lantern', color:'#d7311f' },
  moon:{ title:'Trung thu', shape:'lantern', color:'#f9b445' },
  christmas:{ title:'Giáng sinh', shape:'star', color:'#fff6d5' },
  festival:{ title:'Hội Đông Xuyên', shape:'star', color:'#ffcb58' },
  none:{ title:'Không trang trí', shape:'none', color:'transparent' },
} as const;
export type Decoration = keyof typeof decorations;

// The camera uses unit coordinates. Its scale is relative to a full view, never to the screen.
export type Point = { x: number; y: number };
export type Camera = Point & { zoom: number };
export const overview: Camera = { x:0, y:0, zoom:1 };
export const maxZoom = 3.5;
const clamp = (v: number, min: number, max: number) => Math.min(max,Math.max(min,v));
export function camera(x: number, y: number, zoom: number): Camera {
  const z = clamp(zoom, 1, maxZoom);
  return { x:clamp(x, 1-z, 0), y:clamp(y, 1-z, 0), zoom:z };
}
export function zoomAround(current: Camera, from: Point, to: Point, factor: number) {
  const zoom = clamp(current.zoom * factor, 1, maxZoom);
  return camera(to.x-(from.x-current.x)*zoom/current.zoom, to.y-(from.y-current.y)*zoom/current.zoom, zoom);
}
export function frameLandmark(id: RegionId, scale: number) {
  const pin = landmarks[id];
  const zoom = clamp(scale,1,maxZoom);
  return camera(.5-pin.x/world.width*zoom, .45-pin.y/world.height*zoom, zoom);
}
