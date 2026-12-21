'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { complete, conflicts, digits, enter, hint, levels, newSudoku, peers, restore, serialize,
  sudokuKey, undo, type Game, type Level } from '../lib/sudoku';

const names = { easy:'Dễ', medium:'Vừa', hard:'Khó' };
const pad = (n: number) => n.toString().padStart(2,'0');

export default function SudokuCenter() {
  const [game,setGame] = useState<Game | null>(null);
  const [level,setLevel] = useState<Level>('easy');
  const [cell,setCell] = useState(0);
  const [pencil,setPencil] = useState(false);
  const [paused,setPaused] = useState(true);
  const [seconds,setSeconds] = useState(0);
  const [storageError,setStorageError] = useState(false);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const done = !!game && complete(game);
  const running = !!game && !paused && !done;

  useEffect(() => {
    try {
      const saved = restore(localStorage.getItem(sudokuKey));
      if (saved) {
        setGame(saved.game);
        setLevel(saved.game.level);
        setCell(Math.max(0,saved.game.values.indexOf(0)));
        setSeconds(saved.seconds);
      }
    } catch { setStorageError(true); }
  }, []);

  useEffect(() => {
    if (!running) return;
    const onHide = () => { if (document.hidden) setPaused(true); };
    const timer = window.setInterval(() => setSeconds(s => s+1),1000);
    document.addEventListener('visibilitychange',onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',onHide);
    };
  }, [running]);

  useEffect(() => {
    if (!game || storageError) return;
    const save = () => {
      try { localStorage.setItem(sudokuKey,serialize(game,seconds)); }
      catch { setStorageError(true); }
    };
    save();
    window.addEventListener('pagehide',save);
    return () => window.removeEventListener('pagehide',save);
  }, [game,seconds,storageError]);

  function start(restart = false) {
    if (game && !done && game.history.length + game.hints + seconds > 0 &&
        !window.confirm(restart ? 'Chơi lại từ đầu với đề này?' : 'Thay ván đang chơi bằng đề mới?')) return;
    const next = restart && game ? newSudoku(game.level,game.seed) : newSudoku(level,crypto.getRandomValues(new Uint32Array(1))[0]);
    setGame(next);
    setLevel(next.level);
    setCell(next.values.indexOf(0));
    setSeconds(0);
    setPencil(false);
    setPaused(false);
  }

  function write(value: number) {
    if (running) setGame(g => g && enter(g,cell,value,pencil));
  }
  function key(event: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (event.altKey || event.metaKey || event.ctrlKey || !running) return;
    const delta: Record<string,number> = { ArrowUp:-9, ArrowDown:9, ArrowLeft:i%9 ? -1 : 0, ArrowRight:i%9 < 8 ? 1 : 0 };
    if (/^[0-9]$/.test(event.key)) write(Number(event.key));
    else if (event.key === 'Backspace' || event.key === 'Delete') write(0);
    else if (event.key.toLowerCase() === 'n') setPencil(v => !v);
    else if (event.key in delta) buttons.current[i+delta[event.key]]?.focus();
    else return;
    event.preventDefault();
  }

  const errors = game && conflicts(game.values);
  const clock = pad(Math.floor(seconds/60)) + ':' + pad(seconds%60);
  return <section className="panel sudoku" id="sudoku-board" aria-labelledby="sudoku-name">
    <div className="board-title">
      <h2 id="sudoku-name">Sudoku <small>9×9</small></h2>
      {game && <strong>{names[game.level]} · {clock}</strong>}
      {game && !done && <button type="button" className="button-subtle" onClick={() => setPaused(v => !v)}>{paused ? 'Tiếp tục' : 'Tạm dừng'}</button>}
    </div>
    {done && <p role="status" className="dx-status-banner is-ok">Đã giải xong trong {clock} · {game.hints} gợi ý</p>}
    {storageError && <p role="alert">Trình duyệt không lưu được ván này. Bạn vẫn có thể chơi đến khi đóng trang.</p>}
    <div className={game && (running || done) ? 'play-area sudoku-area' : ''}>
      {game && (running || done) && <div role="grid" className="sudoku-grid" aria-label="Bàn Sudoku">
        {game.values.map((n,i) => {
          const selected = cell === i;
          const same = !!n && game.values[cell] === n;
          const notes = digits.filter(d => game.notes[i] & (1 << d));
          return <button type="button" key={i} role="gridcell" ref={el => { buttons.current[i] = el; }}
            aria-label={['Hàng '+(Math.floor(i/9)+1),'cột '+(i%9+1),n || 'trống',game.givens[i] ? 'đề bài' : '',
              notes.length ? 'ghi chú '+notes.join(' ') : ''].filter(Boolean).join(', ')}
            aria-selected={selected} aria-readonly={!!game.givens[i] || done} aria-invalid={errors?.has(i)}
            className={[game.givens[i] && 'given',peers[cell].includes(i) && 'peer',same && 'same'].filter(Boolean).join(' ')}
            tabIndex={selected ? 0 : -1} onFocus={() => setCell(i)} onClick={() => setCell(i)} onKeyDown={e => key(e,i)}>
            {n || (notes.length ? <span className="pencil">{digits.map(d => <span key={d}>{notes.includes(d) ? d : ''}</span>)}</span> : '')}
          </button>;
        })}
      </div>}
      <div className="play-tools">
        {game && running && <>
          <div className="number-pad">{digits.map(d =>
            <button type="button" key={d} disabled={!!game.givens[cell]} onClick={() => write(d)}>{d}</button>)}</div>
          <div className="sudoku-actions">
            <button type="button" className={pencil ? '' : 'button-subtle'} aria-pressed={pencil} onClick={() => setPencil(v => !v)}>Ghi chú</button>
            <button type="button" className="button-subtle" onClick={() => write(0)} disabled={!!game.givens[cell]}>Xóa</button>
            <button type="button" className="button-subtle" disabled={!game.history.length} onClick={() => setGame(undo(game))}>Hoàn tác</button>
            <button type="button" className="button-subtle" onClick={() => setGame(hint(game,cell))}>Gợi ý</button>
          </div>
          <p role="status">{errors?.size ? errors.size+' ô bị trùng số' : 'Còn '+game.values.filter(n => !n).length+' ô trống'} · {game.hints} gợi ý</p>
        </>}
        {game && paused && !done && <p>Ván đang tạm dừng. Nhấn Tiếp tục để mở bàn cờ.</p>}
        <p>Mỗi hàng, cột và vùng 3×3 cần đủ các số 1–9, mỗi số một lần.</p>
        <div className="play-switch" role="group" aria-label="Độ khó ván mới">
          {levels.map(l => <button type="button" key={l} aria-pressed={l === level} onClick={() => setLevel(l)}>{names[l]}</button>)}
        </div>
        <div className="sudoku-actions">
          <button type="button" onClick={() => start()}>{game ? 'Ván mới' : 'Bắt đầu'}</button>
          {game && <button type="button" className="button-subtle" onClick={() => start(true)}>Chơi lại</button>}
        </div>
        <small className="muted">Dễ, vừa, khó tương ứng 44, 35, 27 ô cho sẵn. Dùng phím mũi tên, số 1–9, N để ghi chú và Delete để xóa. Ván gần nhất lưu trên trình duyệt này.</small>
      </div>
    </div>
  </section>;
}
