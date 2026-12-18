export const fallback = {
  name: 'Đông Xuyên',
  han: '东川',
  slogan: 'Kết nối theo cách của riêng bạn.',
  quote: 'Hoa lê nở bên dòng sông.',
  logo: '/pear-blossom.svg',
  heroImage: '',
  backgroundImage: '',
  brandAvatar: '',
  eyebrow: '梨花',
  discover: 'Khám phá',
  sectionHeading: 'Khám phá Đông Xuyên',
  footer: 'Đông Xuyên · 东川',
  appearance: { defaultPalette: 'pear', defaultFont: 'be', defaultMode: 'system' },
  sections: [
    { title: 'Cộng đồng', description: 'Gặp gỡ và chia sẻ' },
    { title: 'Trò chơi', description: 'Khám phá và thử sức' },
    { title: 'Bản đồ', description: 'Những miền đất mới' },
    { title: 'Cửa hàng', description: 'Khám phá bộ sưu tập' },
  ],
};

export type Content = typeof fallback;
export type MediaPath = string;
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown, n: number): x is string => typeof x === 'string' && x.trim().length > 0 && [...x].length <= n;
const optionalMedia = (x: unknown): x is string => typeof x === 'string' && (x === '' || isMediaPath(x));
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const MEDIA_PATH_RE = new RegExp(`^${uuid}/${uuid}\\.(?:jpg|png|webp)$`, 'i');
export function isMediaPath(value: unknown): value is string {
  return typeof value === 'string' && MEDIA_PATH_RE.test(value);
}

export function parseContent(x: unknown, _origin = ''): Content | null {
  if (!record(x)) return null;
  for (const k of ['name', 'han', 'slogan', 'quote', 'eyebrow', 'discover', 'sectionHeading', 'footer'] as const) {
    if (!str(x[k], k === 'quote' ? 1000 : 200)) return null;
  }
  if (typeof x.logo !== 'string' || !(x.logo === '/pear-blossom.svg' || isMediaPath(x.logo))) return null;
  const heroImage = x.heroImage === undefined ? '' : x.heroImage;
  const backgroundImage = x.backgroundImage === undefined ? '' : x.backgroundImage;
  const brandAvatar = x.brandAvatar === undefined ? '' : x.brandAvatar;
  if (!optionalMedia(heroImage) || !optionalMedia(backgroundImage) || !optionalMedia(brandAvatar)) return null;

  const rawAppearance = x.appearance === undefined ? fallback.appearance : x.appearance;
  if (!record(rawAppearance)) return null;
  const appearance = {
    defaultPalette: rawAppearance.defaultPalette,
    defaultFont: rawAppearance.defaultFont,
    defaultMode: rawAppearance.defaultMode,
  };
  if (!['pear', 'ink', 'rose', 'tea', 'lavender', 'mono'].includes(String(appearance.defaultPalette)) ||
      !['be', 'inter', 'sans', 'serif', 'lora', 'literata'].includes(String(appearance.defaultFont)) ||
      !['light', 'dark', 'system'].includes(String(appearance.defaultMode))) return null;

  if (!Array.isArray(x.sections) || x.sections.length > 12 || !x.sections.every(s =>
    record(s) && str(s.title, 100) && str(s.description, 500))) return null;

  return {
    name: x.name as string,
    han: x.han as string,
    slogan: x.slogan as string,
    quote: x.quote as string,
    logo: x.logo,
    heroImage,
    backgroundImage,
    brandAvatar,
    eyebrow: x.eyebrow as string,
    discover: x.discover as string,
    sectionHeading: x.sectionHeading as string,
    footer: x.footer as string,
    appearance: appearance as Content['appearance'],
    sections: x.sections.map(s => ({ title: (s as {title:string}).title, description: (s as {description:string}).description })),
  };
}

export function resolveContentMedia(content: Content, supabaseOrigin: string): Content {
  const resolve = (path: string) => isMediaPath(path)
    ? `${supabaseOrigin.replace(/\/$/, '')}/storage/v1/object/public/dx-site-media/${path.split('/').map(encodeURIComponent).join('/')}`
    : path;
  return {
    ...content,
    logo: resolve(content.logo),
    heroImage: resolve(content.heroImage),
    backgroundImage: resolve(content.backgroundImage),
    brandAvatar: resolve(content.brandAvatar),
  };
}
