'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { camera, frameLandmark, overview, zoomAround, type Camera, type Point, type RegionId } from '../../lib/world';

const center = { x:.5, y:.5 };
function gesture(points: Map<number, Point>, rect: DOMRect) {
  const [a,b] = [...points.values()];
  const x = b ? (a.x+b.x)/2 : a.x;
  const y = b ? (a.y+b.y)/2 : a.y;
  return {
    anchor:{ x:(x-rect.left)/rect.width, y:(y-rect.top)/rect.height },
    distance:b ? Math.hypot(a.x-b.x,a.y-b.y) : 0,
  };
}

export function useCamera() {
  const viewport = useRef<HTMLDivElement>(null);
  const current = useRef(overview);
  const [view,setView] = useState(overview);
  const pointers = useRef(new Map<number,Point>());
  const origin = useRef<Point>(center);
  const moved = useRef(false);
  const raf = useRef<number | null>(null);

  const draw = useCallback((next: Camera) => {
    current.current = next;
    if (raf.current !== null) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      setView(current.current);
    });
  }, []);
  const zoom = useCallback((factor: number, anchor = center) => {
    draw(zoomAround(current.current,anchor,anchor,factor));
  }, [draw]);

  useEffect(() => {
    const node = viewport.current!;
    const active = pointers.current;
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || !e.deltaY) return; // Preserve browser magnification.
      const rect = node.getBoundingClientRect();
      // Do not trap scrolling at the limits.
      if (e.deltaY > 0 && current.current.zoom === 1) return;
      e.preventDefault();
      zoom(Math.exp(Math.max(-.35,Math.min(.35,-e.deltaY*(e.deltaMode ? .06 : .002)))),
        { x:(e.clientX-rect.left)/rect.width, y:(e.clientY-rect.top)/rect.height });
    }
    node.addEventListener('wheel',wheel,{ passive:false });
    const clear = () => active.clear();
    window.addEventListener('blur',clear);
    return () => {
      node.removeEventListener('wheel',wheel);
      window.removeEventListener('blur',clear);
      active.clear();
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
    };
  }, [zoom]);

  function down(e: PointerEvent<HTMLDivElement>) {
    const active = pointers.current;
    if (e.button !== 0 || active.size >= 2) return;
    if (!active.size) {
      moved.current = false;
      origin.current = { x:e.clientX, y:e.clientY };
    } else moved.current = true;
    active.set(e.pointerId,{ x:e.clientX, y:e.clientY });
    const target = (e.target as Element).closest('button') ?? e.currentTarget;
    target.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const active = pointers.current;
    if (!active.has(e.pointerId)) return;
    if (!moved.current && Math.hypot(e.clientX-origin.current.x,e.clientY-origin.current.y) < 5) return;
    moved.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const from = gesture(active,rect);
    active.set(e.pointerId,{ x:e.clientX, y:e.clientY });
    const to = gesture(active,rect);
    draw(zoomAround(current.current,from.anchor,to.anchor,from.distance > 1 ? to.distance/from.distance : 1));
  }
  function release(e: PointerEvent<HTMLDivElement>) { pointers.current.delete(e.pointerId); }
  function preventDragClick(e: MouseEvent) {
    if (moved.current && e.detail) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function keys(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const { x,y,zoom:z } = current.current;
    switch (e.key) {
      case 'ArrowRight': draw(camera(x-.12,y,z)); break;
      case 'ArrowLeft': draw(camera(x+.12,y,z)); break;
      case 'ArrowDown': draw(camera(x,y-.12,z)); break;
      case 'ArrowUp': draw(camera(x,y+.12,z)); break;
      case '+': case '=': zoom(1.4); break;
      case '-': zoom(1/1.4); break;
      case 'Home': case '0': draw(overview); break;
      default: return;
    }
    e.preventDefault();
  }
  function focusRegion(id: RegionId, explore = true) {
    const minZoom = explore ? (viewport.current!.clientWidth < 620 ? 2.15 : 1.55) : 1;
    draw(frameLandmark(id, Math.max(current.current.zoom,minZoom)));
  }
  return { view, zoom, focusRegion, fit:() => draw(overview), viewport,
    controls:{ onPointerDown:down, onPointerMove:move, onPointerUp:release, onLostPointerCapture:release,
      onPointerCancel:release, onClickCapture:preventDragClick, onKeyDown:keys } };
}
