'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import type { KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { loadGomokuRoom, createGomokuRoom, joinGomokuRoom, submitGomokuMove } from '../app/games/gomoku-actions';

type ConnectionState = 'connected' | 'reconnecting' | 'auth_expired' | 'not_found';

type Mark = 'X' | 'O' | null;
type GomokuMove = { move_no: number; mark: 'X' | 'O'; cell: number; player_id: string; created_at: string };
type Room = { id: string; room_code: string; visibility: 'private' | 'public'; status: 'waiting' | 'active' | 'finished' | 'abandoned'; player_x: string; player_o: string | null; board: Mark[]; current_turn: 'X' | 'O'; winner: 'X' | 'O' | 'draw' | null; version: number; moves?: GomokuMove[] };
type OpenRoom = { id: string; room_code: string; created_at: string };
type GomokuHistory = { id: string; status: string; winner: string | null; outcome?: 'win' | 'loss' | 'draw' | null; created_at: string; finished_at: string | null };
type Quest = { quest_key: string; title: string; description: string; period: 'daily' | 'weekly'; target: number; current_progress: number; completed_at: string | null; reward_xp: number; reward_coins: number };
type Achievement = { achievement_key: string; title: string; description: string; target: number; reward_xp: number; reward_coins: number; unlocked_at: string | null };

const GOMOKU_SIZE = 15;
const GOMOKU_AXES: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

function getGomokuWinningCells(board: readonly Mark[] | undefined, winner: 'X' | 'O' | 'draw' | null | undefined): Set<number> {
  const winning = new Set<number>();
  if (!board || board.length !== GOMOKU_SIZE * GOMOKU_SIZE || (winner !== 'X' && winner !== 'O')) return winning;
  for (let row = 0; row < GOMOKU_SIZE; row += 1) {
    for (let col = 0; col < GOMOKU_SIZE; col += 1) {
      if (board[row * GOMOKU_SIZE + col] !== winner) continue;
      for (const [dr, dc] of GOMOKU_AXES) {
        const prevRow = row - dr;
        const prevCol = col - dc;
        if (prevRow >= 0 && prevRow < GOMOKU_SIZE && prevCol >= 0 && prevCol < GOMOKU_SIZE && board[prevRow * GOMOKU_SIZE + prevCol] === winner) {
          continue;
        }
        const run: number[] = [];
        let r = row;
        let c = col;
        while (r >= 0 && r < GOMOKU_SIZE && c >= 0 && c < GOMOKU_SIZE && board[r * GOMOKU_SIZE + c] === winner) {
          run.push(r * GOMOKU_SIZE + c);
          r += dr;
          c += dc;
        }
        if (run.length >= 5) {
          for (const idx of run) winning.add(idx);
        }
      }
    }
  }
  return winning;
}

function formatGomokuHistoryStatus(item: GomokuHistory): string {
  if (item.status === 'finished') {
    if (item.outcome === 'win') return 'Thắng';
    if (item.outcome === 'loss') return 'Thua';
    if (item.outcome === 'draw' || item.winner === 'draw') return 'Hòa';
    return 'Đã kết thúc';
  }
  if (item.status === 'waiting') return 'Đang chờ';
  if (item.status === 'active') return 'Đang đấu';
  if (item.status === 'abandoned') return 'Đã hủy / Bỏ dở';
  return 'Đã kết thúc';
}

function GameProgressPanels({ quests, achievements }: { quests: Quest[]; achievements: Achievement[] }) {
  return <div className="game-progress-grid">
    <section><h3>Nhiệm vụ</h3>{quests.length ? quests.map((quest) => <article className="game-progress-item" key={quest.quest_key}><div><strong>{quest.title}</strong><small>{quest.description}</small></div><div className="game-progress-track"><span style={{ width: `${Math.min(100, quest.current_progress / quest.target * 100)}%` }}/></div><small>{quest.current_progress}/{quest.target} · +{quest.reward_xp.toLocaleString('vi-VN')} XP · +{quest.reward_coins.toLocaleString('vi-VN')} Coin {quest.completed_at ? '· Hoàn thành' : ''}</small></article>) : <p className="muted">Chưa có nhiệm vụ khả dụng.</p>}</section>
    <section><h3>Thành tựu</h3>{achievements.length ? achievements.map((item) => <article className={`game-progress-item ${item.unlocked_at ? 'unlocked' : ''}`} key={item.achievement_key}><div><strong>{item.unlocked_at ? '✿ ' : '◇ '}{item.title}</strong><small>{item.description}</small></div><small>{item.unlocked_at ? 'Đã mở khóa' : `Mốc ${item.target}`} · +{item.reward_xp.toLocaleString('vi-VN')} XP · +{item.reward_coins.toLocaleString('vi-VN')} Coin</small></article>) : <p className="muted">Chưa có thành tựu khả dụng.</p>}</section>
  </div>;
}

export default function GomokuCenter({ enabled, userId, openRooms, history, quests, achievements }: {
  enabled: boolean; userId: string | null; openRooms: OpenRoom[]; history: GomokuHistory[]; quests: Quest[]; achievements: Achievement[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const submittingRef = useRef(false);
  const copyTimeoutRef = useRef<number | null>(null);
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [room, setRoom] = useState<Room | null>(null);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const [pollError, setPollError] = useState('');
  const [connectionState, setConnectionState] = useState<ConnectionState>('connected');
  const [copied, setCopied] = useState(false);
  const [largeBoard, setLargeBoard] = useState(false);
  const [focusedCell, setFocusedCell] = useState(0);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!room || room.status === 'finished' || room.status === 'abandoned') return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      void loadGomokuRoom(room.id)
        .then((result) => {
          if (cancelled) return;
          if (result.ok) {
            setConnectionState('connected');
            setPollError('');
            setRoom((current) => (!current || result.room.version >= current.version ? (result.room as Room) : current));
          } else if (result.error === 'auth') {
            window.clearInterval(timer);
            setConnectionState('auth_expired');
            setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
          } else if (result.error === 'invalid_room' || result.error === 'load_failed') {
            setConnectionState('not_found');
            setPollError('Không tìm thấy phòng Caro. Hãy bấm Đồng bộ ván đấu hoặc mở lại phòng.');
          } else {
            setConnectionState('reconnecting');
            setPollError('Đang thử kết nối lại với máy chủ…');
          }
        })
        .catch(() => {
          if (cancelled) return;
          setConnectionState('reconnecting');
          setPollError('Mất kết nối tạm thời. Đang thử đồng bộ lại…');
        });
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [room?.id, room?.status]);

  useEffect(() => { if (room?.status === 'finished') router.refresh(); }, [room?.status, router]);

  function create(visibility: 'private' | 'public') {
    if (!userId) { setNotice('Đăng nhập và xác thực email để tạo phòng Caro.'); return; }
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setNotice('');
    setConnectionState('connected');
    setPollError('');
    startTransition(async () => {
      try {
        const result = await createGomokuRoom(visibility);
        if (!result.ok) { setNotice('Không thể tạo phòng. Hãy thử lại sau.'); return; }
        setRoom(result.room as Room);
        setFocusedCell(Math.floor((GOMOKU_SIZE * GOMOKU_SIZE) / 2));
        router.refresh();
      } finally {
        submittingRef.current = false;
      }
    });
  }

  function join(roomCode = code) {
    if (!userId) { setNotice('Đăng nhập để tham gia phòng nhiều người.'); return; }
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setNotice('');
    setConnectionState('connected');
    setPollError('');
    startTransition(async () => {
      try {
        const result = await joinGomokuRoom(roomCode);
        if (!result.ok) { setNotice(result.error === 'invalid_code' ? 'Mã phòng phải gồm 12 ký tự A–F hoặc 0–9.' : 'Không thể tham gia. Phòng có thể đã đầy, hết hạn hoặc không khả dụng.'); return; }
        setRoom(result.room as Room); setCode('');
        setFocusedCell(Math.floor((GOMOKU_SIZE * GOMOKU_SIZE) / 2));
        router.refresh();
      } finally {
        submittingRef.current = false;
      }
    });
  }

  function resumeRoom(roomId: string) {
    if (!userId || submittingRef.current || pending) return;
    submittingRef.current = true;
    setNotice('');
    setConnectionState('connected');
    setPollError('');
    startTransition(async () => {
      try {
        const result = await loadGomokuRoom(roomId);
        if (!result.ok) {
          setNotice('Không thể tải lại phòng Caro.');
          if (result.error === 'auth') setConnectionState('auth_expired');
          return;
        }
        setRoom(result.room as Room);
      } finally {
        submittingRef.current = false;
      }
    });
  }

  function refreshRoom(roomId: string) {
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    startTransition(async () => {
      try {
        const result = await loadGomokuRoom(roomId);
        if (result.ok) {
          setConnectionState('connected');
          setPollError('');
          setRoom(result.room as Room);
        } else if (result.error === 'auth') {
          setConnectionState('auth_expired');
          setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        } else if (result.error === 'invalid_room' || result.error === 'load_failed') {
          setConnectionState('not_found');
          setPollError('Không tìm thấy phòng hoặc không thể đồng bộ lúc này.');
        } else {
          setConnectionState('reconnecting');
          setPollError('Đang thử kết nối lại với máy chủ…');
        }
      } catch {
        setConnectionState('reconnecting');
        setPollError('Không thể kết nối đến máy chủ. Vui lòng thử lại.');
      } finally {
        submittingRef.current = false;
      }
    });
  }

  function move(cell: number) {
    if (!room || room.status !== 'active' || room.current_turn !== (room.player_x === userId ? 'X' : 'O') || room.board[cell] !== null || pending || submittingRef.current) return;
    submittingRef.current = true;
    startTransition(async () => {
      try {
        const result = await submitGomokuMove(room.id, cell, room.version);
        if (!result.ok) {
          if (result.error === 'auth') {
            setConnectionState('auth_expired');
            setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
            return;
          }
          const messages: Record<string, string> = {
            stale: 'Ván đấu vừa được cập nhật. Đang đồng bộ lại.',
            finished: 'Ván đấu đã kết thúc.',
            inactive: 'Phòng chơi chưa sẵn sàng hoặc đã bị hủy.',
            permission_denied: 'Bạn không có quyền thực hiện nước đi này.',
            invalid_move: 'Nước đi không hợp lệ hoặc chưa đến lượt bạn.',
          };
          setNotice(messages[result.error] ?? 'Không thể gửi nước đi. Đang đồng bộ lại.');
          const fresh = await loadGomokuRoom(room.id);
          if (fresh.ok) {
            setRoom(fresh.room as Room);
            setConnectionState('connected');
            setPollError('');
          } else if (fresh.error === 'auth') {
            setConnectionState('auth_expired');
            setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
          }
          return;
        }
        setRoom(result.room as Room); setNotice(''); setConnectionState('connected'); setPollError('');
      } finally {
        submittingRef.current = false;
      }
    });
  }

  async function copyInvite() {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(`Mời bạn chơi Cờ Caro Đông Xuyên! Mã phòng: ${room.room_code}`);
      if (copyTimeoutRef.current !== null) window.clearTimeout(copyTimeoutRef.current);
      setCopied(true);
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimeoutRef.current = null;
      }, 1800);
    } catch {
      setNotice('Trình duyệt không cho phép sao chép tự động. Hãy chọn và sao chép mã phòng.');
    }
  }

  function handleCellKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const row = Math.floor(index / GOMOKU_SIZE);
    const col = index % GOMOKU_SIZE;
    let next = index;
    if (event.key === 'ArrowRight') next = col < GOMOKU_SIZE - 1 ? index + 1 : index;
    else if (event.key === 'ArrowLeft') next = col > 0 ? index - 1 : index;
    else if (event.key === 'ArrowDown') next = row < GOMOKU_SIZE - 1 ? index + GOMOKU_SIZE : index;
    else if (event.key === 'ArrowUp') next = row > 0 ? index - GOMOKU_SIZE : index;
    else if (event.key === 'Home') next = row * GOMOKU_SIZE;
    else if (event.key === 'End') next = row * GOMOKU_SIZE + (GOMOKU_SIZE - 1);
    else return;
    event.preventDefault();
    if (next !== index) {
      setFocusedCell(next);
      cellRefs.current[next]?.focus();
    }
  }

  const mySide = room ? (room.player_x === userId ? 'X' : 'O') : null;
  const turnText = !room
    ? 'Tạo phòng hoặc nhập mã mời để bắt đầu.'
    : room.status === 'waiting'
      ? 'Đang chờ đối thủ tham gia.'
      : room.status === 'abandoned'
        ? 'Phòng đã kết thúc hoặc bị hủy.'
        : room.status === 'finished'
          ? room.winner === 'draw'
            ? 'Ván đấu hòa.'
            : room.winner === mySide
              ? 'Bạn đã thắng!'
              : 'Bạn đã thua.'
          : room.current_turn === mySide
            ? 'Đến lượt bạn.'
            : 'Đang chờ đối thủ đi.';

  const turnTone = !room
    ? 'is-info'
    : room.status === 'abandoned'
      ? 'is-error'
      : room.status === 'finished'
        ? room.winner === 'draw'
          ? 'is-info'
          : room.winner === mySide
            ? 'is-ok'
            : 'is-error'
        : room.status === 'active' && room.current_turn === mySide
          ? 'is-ok'
          : 'is-info';

  const lastMoveCell = room?.moves && room.moves.length > 0 ? room.moves[room.moves.length - 1].cell : null;
  const winningCells = getGomokuWinningCells(room?.board, room?.winner);

  if (!enabled) return userId ? <section className="panel gomoku-section" id="gomoku-board"><h2>Tiến trình trò chơi</h2><p className="muted">Cờ Caro hiện đang tạm đóng theo cấu hình quản trị. Các nhiệm vụ và thành tựu khác vẫn được lưu.</p><GameProgressPanels quests={quests} achievements={achievements}/></section> : null;
  return <section className="panel gomoku-section" id="gomoku-board">
    <div className="section-heading"><div><p className="eyebrow">东川 · CỜ CHIẾN THUẬT</p><h2>Cờ Caro 15×15</h2><p>Đặt năm quân liên tiếp theo hàng ngang, dọc hoặc chéo để chiến thắng.</p></div><span className="revision-tag">2 người chơi</span></div>
    {!userId && <p className="game-guest-note">Caro nhiều người yêu cầu tài khoản đã xác thực. Bạn vẫn có thể chơi Cờ XO và Ghép cặp hoa lê khi chưa đăng nhập.</p>}
    {pollError && (
      <p
        className={`dx-status-banner ${connectionState === 'auth_expired' || connectionState === 'not_found' ? 'is-error' : 'is-info'}`}
        role="status"
      >
        {pollError}
      </p>
    )}
    {notice && <p className="game-notice dx-status-banner is-info" role="status">{notice}</p>}
    {!room && userId && <div className="game-start-options"><button type="button" onClick={() => create('private')} disabled={pending}>Tạo phòng riêng</button><button type="button" className="button-subtle" onClick={() => create('public')} disabled={pending}>Tạo phòng công khai</button></div>}
    {room && <div className="gomoku-match-info">
      <div className={`dx-status-banner ${turnTone}`} role="status" style={{ margin: 0 }}>
        <div>
          <strong>{turnText}</strong>
          <small style={{ display: 'block' }}>Phiên bản ván đấu: {room.version} · Bạn cầm {room.player_x === userId ? '×' : '○'}</small>
        </div>
      </div>
      <div className="game-room-code">{room.room_code}</div>
      <button type="button" className="button-subtle" onClick={copyInvite}>{copied ? 'Đã sao chép lời mời' : 'Sao chép lời mời'}</button>
      <button type="button" className="button-subtle" aria-pressed={largeBoard} onClick={() => setLargeBoard((v) => !v)}>{largeBoard ? 'Cỡ gọn' : 'Cỡ lớn'}</button>
      <a href="/community" className="button-subtle gomoku-chat-link">Mở cộng đồng để gửi lời mời</a>
    </div>}
    {room?.status === 'waiting' && <div className="game-waiting"><h3>Phòng đang chờ</h3><p>Chia sẻ mã phòng với bạn bè. Hệ thống tự đồng bộ khi đối thủ tham gia.</p></div>}
    {room && (
      <>
        <p className="muted" style={{ margin: '0 0 8px', fontSize: '.84rem' }}>
          Mẹo: Vuốt ngang hoặc dọc để di chuyển trên bàn cờ 15×15, hoặc dùng phím mũi tên để di chuyển giữa các ô.
        </p>
        <div className="gomoku-board-scroll" aria-label="Bàn cờ Caro 15 nhân 15">
          <div className={`gomoku-board${largeBoard ? ' is-large' : ''}`} role="grid" aria-label="Bàn cờ Caro 15 nhân 15">
            {room.board.map((mark, index) => {
              const isLastMove = lastMoveCell === index;
              const isWinningCell = winningCells.has(index);
              const isCellBlocked = !!mark || room.status !== 'active' || room.current_turn !== mySide || pending;
              return (
                <button
                  key={index}
                  ref={(el) => {
                    cellRefs.current[index] = el;
                  }}
                  type="button"
                  role="gridcell"
                  tabIndex={focusedCell === index ? 0 : -1}
                  className={`gomoku-cell ${mark ? `gomoku-${mark.toLowerCase()}` : ''} ${isLastMove ? 'is-last-move' : ''} ${isWinningCell ? 'is-winning-cell' : ''}`.trim()}
                  aria-label={`Hàng ${Math.floor(index / 15) + 1}, cột ${index % 15 + 1}${mark ? `, quân ${mark}` : ', trống'}`}
                  aria-disabled={isCellBlocked || undefined}
                  onFocus={() => setFocusedCell(index)}
                  onKeyDown={(event) => handleCellKeyDown(event, index)}
                  onClick={() => {
                    if (!isCellBlocked) move(index);
                  }}
                >
                  {mark === 'X' ? '×' : mark === 'O' ? '○' : ''}
                </button>
              );
            })}
          </div>
        </div>
      </>
    )}
    {room && <div className="game-board-actions"><button type="button" className="button-subtle" onClick={() => refreshRoom(room.id)} disabled={pending}>Đồng bộ ván đấu</button><button type="button" className="button-subtle" onClick={() => { setRoom(null); setNotice(''); setConnectionState('connected'); setPollError(''); }}>Đóng bàn cờ</button></div>}
    {userId && !room && <form className="game-join-form" onSubmit={(event) => { event.preventDefault(); join(); }}><label htmlFor="gomoku-code">Tham gia bằng mã phòng</label><div><input id="gomoku-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12))} maxLength={12} placeholder="12 ký tự A–F hoặc 0–9"/><button type="submit" disabled={pending || code.length !== 12}>Tham gia</button></div></form>}
    {userId && !room && <div className="gomoku-open-rooms"><h3>Phòng công khai đang chờ</h3>{openRooms.length ? openRooms.map((item) => <div className="game-room-row" key={item.id}><div><strong>Caro 15×15</strong><small>Mã {item.room_code}</small></div><button type="button" onClick={() => join(item.room_code)} disabled={pending}>Tham gia</button></div>) : <p className="muted">Hiện chưa có phòng công khai.</p>}</div>}
    {userId && history.length > 0 && <div className="gomoku-open-rooms"><h3>Lịch sử Caro gần đây</h3>{history.map((item) => {
      const canResume = item.status === 'waiting' || item.status === 'active';
      const statusLabel = formatGomokuHistoryStatus(item);
      return canResume ? <button type="button" className="game-room-row" key={item.id} onClick={() => resumeRoom(item.id)} disabled={pending}>
        <div>
          <strong>{statusLabel}</strong>
          <small>{new Date(item.created_at).toLocaleString('vi-VN')}</small>
        </div>
        <span>Tiếp tục ↗</span>
      </button> : <div className="game-room-row" key={item.id}>
        <div>
          <strong>{statusLabel}</strong>
          <small>{new Date(item.created_at).toLocaleString('vi-VN')}</small>
        </div>
        <span className="muted">{statusLabel}</span>
      </div>;
    })}</div>}
    {userId && <GameProgressPanels quests={quests} achievements={achievements}/>} 
    <p className="muted gomoku-footnote">Nước đi và kết quả được xác nhận tại máy chủ. Nhiệm vụ và thành tựu chỉ tính ván có lưu kết quả trên máy chủ; Ghép cặp hoa lê vẫn là luyện tập cục bộ. Điểm thưởng dùng chung giới hạn ngày; Đông Xuyên Coin không quy đổi thành tiền thật.</p>
  </section>;
}
