'use client';

import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { decorations, world, type Decoration } from '../../lib/world';

const point = (x:number,y:number) => ({ left:x/world.width*100+'%', top:y/world.height*100+'%' });
const lights = [[174,434],[311,432],[1297,431],[1193,468],[1413,471],[775,376],[770,491],
  [631,409],[864,403],[1104,188],[427,202],[350,751],[509,731],[1050,737],[1219,722]];
const waters = [[697,642],[913,668],[426,557],[974,915],[561,899],[1115,840],[290,588],[927,592]];

export const WorldArt = memo(function WorldArt({ decoration, detail, onFailure }: { decoration:Decoration; detail:boolean; onFailure:(failed:boolean) => void }) {
  const [webp,setWebp] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // An SSR image can fail before hydration attaches React's error handler.
    const img = image.current;
    if (img?.complete && !img.naturalWidth) {
      if (img.currentSrc.endsWith('.avif')) setWebp(true);
      else onFailure(true);
    }
  }, [onFailure]);
  const style = decorations[decoration];
  return <div className="world-art" aria-hidden="true">
    <picture key={webp ? 'fallback' : 'preferred'}>
      {!webp && !detail && <source type="image/avif" media="(max-width: 900px)" srcSet="/world/song-nui-880.avif" />}
      {!webp && <source type="image/avif" srcSet="/world/song-nui-1536.avif" />}
      {!detail && <source media="(max-width: 900px)" srcSet="/world/song-nui-880.webp" />}
      <img ref={image} src="/world/song-nui-1536.webp" alt="" width={1536} height={1024} fetchPriority="high"
        draggable={false} onError={event => event.currentTarget.currentSrc.endsWith('.avif') ? setWebp(true) : onFailure(true)} onLoad={() => onFailure(false)} />
    </picture>
    <div className="world-light" />
    <div className="world-mist far" />
    <div className="world-mist near" />
    {waters.map(([x,y],i) => <i key={'r'+i} className="world-ripple"
      style={{ ...point(x,y),animationDelay:-i*.7+'s' }}/>)}
    {lights.map(([x,y],i) => <i key={'l'+i} className="world-glow"
      style={{ ...point(x,y),animationDelay:-i*.43+'s' }}/>)}
    {style.shape !== 'none' && <div className={'world-season '+style.shape} style={{ '--tint':style.color } as CSSProperties}>
      {Array.from({ length:style.shape === 'lantern' ? 8 : 18 },(_,i) => (
        <i key={i} style={{ left:(i*37+6)%94+2+'%',top:(i*31+9)%85+4+'%',animationDelay:-(i*1.7)+'s',animationDuration:(8+i%5)+'s' }} />
      ))}
    </div>}
    <div className="world-mist bank" />
  </div>;
});
