import { artUrl, artwork, type ArtItem } from '../../lib/cosmetics';
import { cosmeticAccentStyle, cosmeticGlyph, cosmeticTypeLabel } from '../cosmetic-helpers';
import { AvatarImage } from '../avatar-image';
import './art.css';

export type Viewer={name:string; avatar:string|null};
export function Artwork({item,viewer,index=1}:{item:ArtItem;viewer?:Viewer;index?:number}) {
  const type=item.product_type;
  const c=artwork(item);
  const url=c && artUrl(type,c,index);
  const avatar=<AvatarImage src={viewer?.avatar} alt="" fallbackText={Array.from(viewer?.name.trim()||'Đ')[0]}
    className="trinket-portrait" fallbackClassName="trinket-portrait" width={96} height={96}/>;
  return <span aria-hidden="true" className={'trinket trinket-'+type} style={cosmeticAccentStyle(item.metadata)}>
    {type==='profile_frame' && avatar}
    {url ? <img src={url} alt="" loading="lazy" decoding="async" className="trinket-art"/> :
      <span className="trinket-plain">{cosmeticGlyph(item.metadata,type)}</span>}
    {type==='profile_theme' && viewer && <span className="trinket-name">{avatar}<b>{viewer.name}</b></span>}
  </span>;
}
export function ArtLabel({item}:{item:ArtItem}) {
  const c=artwork(item);
  return <small>{cosmeticTypeLabel(item.product_type)}{c && ' · '+c[1]}</small>;
}
