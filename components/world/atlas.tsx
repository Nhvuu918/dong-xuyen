'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { decorations, eventUrl, landmarks, legacyAnchor, lights, localLight, maxZoom,
  navigation, placesUrl, regions, world, type Audience, type Decoration, type Light, type Region } from '../../lib/world';
import { SymbolIcon } from './symbol';
import { useCamera } from './use-camera';
import { WorldArt } from './world-art';
import './atlas.css';

const motionKey = 'dx.world.motion';
const lightKey = 'dx.world.light';

function useAtmosphere() {
  const [light,setLight] = useState<Light>('auto');
  const [phase,setPhase] = useState<Light>('day');
  const [motion,setMotion] = useState(false);
  const [hidden,setHidden] = useState(true);
  const [reduced,setReduced] = useState(false);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const preference = () => setReduced(query.matches);
    preference();
    let animate = true;
    try {
      animate = localStorage.getItem(motionKey) !== 'off';
      const saved = localStorage.getItem(lightKey);
      if (saved && Object.hasOwn(lights,saved)) setLight(saved as Light);
    } catch { /* Preferences can remain in memory. */ }
    setMotion(animate);
    let timer:number | undefined;
    function tick() { setPhase(localLight(new Date().getHours())); }
    function visibility() {
      window.clearInterval(timer);
      setHidden(document.hidden);
      if (!document.hidden) {
        tick();
        timer = window.setInterval(tick,60000);
      }
    }
    visibility();
    query.addEventListener('change',preference);
    document.addEventListener('visibilitychange',visibility);
    return () => {
      window.clearInterval(timer);
      query.removeEventListener('change',preference);
      document.removeEventListener('visibilitychange',visibility);
    };
  }, []);
  return { light, phase:light === 'auto' ? phase : light, reduced, motion, paused:hidden || !motion || reduced,
    choose:(value:Light) => {
      setLight(value);
      try { localStorage.setItem(lightKey,value); } catch { /* Optional. */ }
    },
    toggle:() => {
      setMotion(!motion);
      try { localStorage.setItem(motionKey,motion ? 'off':'on'); } catch { /* Optional. */ }
    },
  };
}

function Entrance({ region, audience }: { region:Region; audience:Audience }) {
  const { state,links } = navigation(region,audience);
  if (state === 'closed') return <strong className="world-status">Chưa mở</strong>;
  if (state === 'denied') return <p role="status">Bạn không có quyền vào Studio. Khu vực dành cho quản trị viên.</p>;
  if (state === 'unknown') return <p role="status">Chưa xác minh được quyền. <a href="/map">Tải lại Sơn Hà Đồ</a></p>;
  if (state === 'login') return <>
    <small>{region.gates[0].access === 'admin' ? 'Cần tài khoản quản trị viên.' : 'Cần đăng nhập để vào khu vực này.'}</small>
    <a className="world-enter" href="/login">Đăng nhập <SymbolIcon name="arrow"/></a>
  </>;
  return <>
    <a className="world-enter" href={links[0].href}>Vào {links[0].title} <SymbolIcon name="arrow"/></a>
    {links.length > 1 && <div className="world-links">
      {links.slice(1).map(gate => <a key={gate.href} href={gate.href}>{gate.title}</a>)}
    </div>}
  </>;
}

export default function Atlas({ audience }: { audience:Audience }) {
  const cam = useCamera();
  const sky = useAtmosphere();
  const [decoration,setDecoration] = useState<Decoration>('spring');
  const [selection,setSelection] = useState<Region | null>(null);
  const [detail,setDetail] = useState(false);
  const [failed,setFailed] = useState(false);
  const previous = useRef<HTMLButtonElement | null>(null);
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    function refer() {
      const url = legacyAnchor(location.hash);
      if (url) location.replace(url);
    }
    refer();
    window.addEventListener('hashchange',refer);
    return () => window.removeEventListener('hashchange',refer);
  }, []);
  useEffect(() => {
    if (cam.view.zoom > 1.35) setDetail(true);
  }, [cam.view.zoom]);

  function choose(region: Region, opener: HTMLButtonElement) {
    previous.current = opener;
    setSelection(region);
    cam.focusRegion(region.id);
    requestAnimationFrame(() => {
      card.current?.focus({ preventScroll:true });
      card.current?.scrollIntoView({ block:'nearest', behavior:'instant' });
    });
  }
  function clear(restore: boolean) {
    setSelection(null);
    cam.fit();
    if (restore) {
      previous.current?.focus({ preventScroll:true });
      previous.current?.scrollIntoView({ block:'nearest', behavior:'instant' });
    }
  }
  const zoom = cam.view.zoom;
  const percent = Math.round(zoom*100);
  const p = selection && landmarks[selection.id];
  const css = { transform:'translate3d('+cam.view.x*100+'%,'+cam.view.y*100+'%,0) scale('+zoom+')',
    '--inverse':1/zoom } as CSSProperties;

  return <main className="world-page" data-phase={sky.phase} data-paused={sky.paused}
    onKeyDown={event => { if (event.key === 'Escape' && selection) { event.preventDefault(); clear(true); } }}>
    <header className="world-heading">
      <div><h1>Sơn Hà Đồ</h1><span lang="zh-Hans">山河图</span></div>
      <nav aria-label="Khám phá Đông Xuyên">
        <a href={placesUrl}><SymbolIcon name="pin"/>Địa điểm</a>
        <a href={eventUrl}>Sự kiện</a>
        <a href="#vung-dat"><SymbolIcon name="list"/>Vùng đất</a>
      </nav>
    </header>
    <section className="world-stage" aria-label="Thế giới Đông Xuyên">
      <div className="world-view" ref={cam.viewport} {...cam.controls} role="group" tabIndex={0}
        aria-label="Bản đồ kỳ ảo Đông Xuyên" aria-describedby="world-help">
        <div className="world-scene" style={css}>
          <WorldArt decoration={decoration} detail={detail} onFailure={setFailed}/>
          {regions.map(region => {
            const site = landmarks[region.id];
            const hit = { left:site.x/world.width*100+'%',top:site.y/world.height*100+'%',
              width:site.w/world.width*100+'%',height:site.h/world.height*100+'%',
              '--offset':(site.label-site.y)/site.h*100+'%' } as CSSProperties;
            return <button type="button" key={region.id} data-place={region.id} style={hit}
              className="world-landmark" aria-label={region.name+(region.availability === 'planned' ? ', chưa mở':'')}
              aria-pressed={region.id === selection?.id} aria-controls="world-info"
              onFocus={e => { if (e.currentTarget.matches(':focus-visible')) cam.focusRegion(region.id,false); }}
              onClick={e => choose(region,e.currentTarget)}>
              <span className="world-tag">
                <span className="world-seal"><SymbolIcon name={site.icon}/></span>
                <span className="world-tag-text">{region.name}{region.availability === 'planned' && <small> · Chưa mở</small>}</span>
              </span>
            </button>;
          })}
        </div>
      </div>
      <div className="world-tools" role="group" aria-label="Góc nhìn bản đồ">
        <button type="button" className="world-minus" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => cam.zoom(1/1.4)} disabled={zoom <= 1}><SymbolIcon name="minus"/></button>
        <output aria-label="Độ phóng đại">{percent}%</output>
        <button type="button" className="world-plus" aria-label="Phóng to" title="Phóng to" onClick={() => cam.zoom(1.4)} disabled={zoom >= maxZoom}><SymbolIcon name="plus"/></button>
        <button type="button" aria-label="Xem toàn cảnh" title="Xem toàn cảnh" onClick={cam.fit}><SymbolIcon name="fit"/></button>
        <button type="button" aria-label="Đặt lại góc nhìn" title="Đặt lại góc nhìn" onClick={() => clear(false)}><SymbolIcon name="reset"/></button>
      </div>
      <aside id="world-info" className="world-card" ref={card} tabIndex={-1} hidden={!selection}
        aria-labelledby={selection ? 'world-region' : undefined} data-left={!!p && p.x > world.width/2}>
        {selection && <>
          <div className="world-card-head">
            <span lang="zh-Hans">{selection.han}</span>
            <button type="button" aria-label="Đóng thông tin" onClick={() => clear(true)}><SymbolIcon name="close"/></button>
          </div>
          <h2 id="world-region">{selection.name}</h2>
          <p>{selection.description}</p>
          <Entrance region={selection} audience={audience}/>
        </>}
      </aside>
    </section>
    {failed && <p role="status" className="art-failure">Không tải được tranh. Hãy chọn trong <a href="#vung-dat">danh sách vùng đất</a>.</p>}
    <div className="world-settings">
      <label><SymbolIcon name="sun"/><span>Ánh sáng</span>
        <select title={'Ánh sáng · '+lights[sky.phase]} aria-label="Ánh sáng" value={sky.light} onChange={e => sky.choose(e.target.value as Light)}>
          {Object.entries(lights).map(([key,text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </label>
      <label><span>Trang trí</span>
        <select aria-label="Trang trí" value={decoration} onChange={e => setDecoration(e.target.value as Decoration)}>
          {Object.entries(decorations).map(([key,d]) => <option key={key} value={key}>{d.title}</option>)}
        </select>
      </label>
      <label className="world-motion"><input type="checkbox" checked={sky.motion && !sky.reduced} disabled={sky.reduced} onChange={sky.toggle}/>
        {sky.reduced ? 'Giảm chuyển động theo thiết bị' : 'Chuyển động'}</label>
    </div>
    <p className="muted" id="world-help">Chọn một công trình để khám phá. Dùng hai ngón hoặc phím + / − để thu phóng. Kéo hoặc dùng phím mũi tên để di chuyển. Phím Home mở toàn cảnh, Esc đóng thông tin.</p>
    <section id="vung-dat" className="world-index" aria-labelledby="regions-heading">
      <h2 id="regions-heading">Vùng đất</h2>
      <ul>
        {regions.map(region => {
          const { state } = navigation(region,audience);
          const hint = state === 'closed' ? 'Chưa mở' : state === 'denied' ? 'Chỉ quản trị viên' :
            state === 'login' ? 'Cần đăng nhập' : state === 'unknown' ? 'Chưa xác minh quyền' : region.activity;
          return <li key={region.id}>
            <button type="button" aria-pressed={selection?.id === region.id} aria-controls="world-info"
              onClick={e => choose(region,e.currentTarget)}>
              <SymbolIcon name={landmarks[region.id].icon}/>
              <span><strong>{region.name}</strong><small><span lang="zh-Hans">{region.han}</span> · {hint}</small></span>
            </button>
          </li>;
        })}
      </ul>
    </section>
  </main>;
}
