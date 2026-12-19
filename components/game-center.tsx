'use client';

import {MemoryArt,motifName} from './memory-art';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { applyTicTacToeMove, chooseComputerMove, createMemoryPairsDeck, getTicTacToeWinner, type GameMark } from '../lib/game-engine';
import { createTicTacToeRoom, joinTicTacToeRoom, loadTicTacToeRoom, submitTicTacToeMove } from '../app/games/actions';

type GameMove = { move_no: number; mark: 'X' | 'O'; cell: number; player_id: string; created_at: string };
type Room = {
  id: string; room_code: string; game_key: string; mode: 'solo' | 'multiplayer'; status: 'waiting' | 'active' | 'finished' | 'abandoned';
  player_x: string; player_o: string | null; board: GameMark[]; current_turn: 'X' | 'O'; winner: 'X' | 'O' | 'draw' | null; version: number;
  moves?: GameMove[];
};
type ConnectionState = 'connected' | 'reconnecting' | 'auth_expired' | 'not_found';
type Leader = { rank_position: number; user_id: string; display_name: string; xp: number; coins: number; games_played: number; wins: number; draws: number; losses: number; win_rate: number };
type Leaderboards = { overall: Leader[]; ticTacToe: Leader[]; gomoku: Leader[] };
type OpenRoom = { id: string; room_code: string; game_key: string; created_at: string };
type History = { room_id: string; game_key: string; mode: string; status: string; winner: string | null; outcome?: 'win' | 'loss' | 'draw' | null; created_at: string };
type GameCatalogItem = { game_key: string; title: string; description: string; solo_enabled: boolean; multiplayer_enabled: boolean; ranked: boolean; sort_order: number };

const TIC_WIN_LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function getTicTacToeWinningCells(board: readonly GameMark[] | null): Set<number> {
  if (!board || board.length !== 9) return new Set();
  for (const [a, b, c] of TIC_WIN_LINES) {
    const mark = board[a];
    if ((mark === 'X' || mark === 'O') && mark === board[b] && mark === board[c]) {
      return new Set([a, b, c]);
    }
  }
  return new Set();
}

function formatGameHistoryStatus(item: History): string {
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

export default function GameCenter({ userId, wallet, leaderboards, openRooms, history, catalog }: {
  userId: string | null; wallet: { xp: number; coins: number } | null; leaderboards: Leaderboards; openRooms: OpenRoom[]; history: History[]; catalog: GameCatalogItem[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const submittingRef = useRef(false);
  const copyTimeoutRef = useRef<number | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [localBoard, setLocalBoard] = useState<GameMark[] | null>(null);
  const [localResult, setLocalResult] = useState<string>('');
  const [localLastMove, setLocalLastMove] = useState<number | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [notice, setNotice] = useState('');
  const [pollError, setPollError] = useState('');
  const [connectionState, setConnectionState] = useState<ConnectionState>('connected');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [memoryDeck, setMemoryDeck] = useState<string[]>([]);
  const [memoryOpen, setMemoryOpen] = useState<number[]>([]);
  const [memoryMatched, setMemoryMatched] = useState<number[]>([]);
  const [memoryMoves, setMemoryMoves] = useState(0);
  const [memoryStarted, setMemoryStarted] = useState(false);
  const [memoryLocked, setMemoryLocked] = useState(false);
  const [activeGame, setActiveGame] = useState<'tic-tac-toe' | 'memory-pairs'>('tic-tac-toe');
  const [leaderboardTab, setLeaderboardTab] = useState<'overall' | 'ticTacToe' | 'gomoku'>('overall');

  const memoryComplete = memoryDeck.length > 0 && memoryMatched.length === memoryDeck.length;
  const ticTacToeConfig = catalog.find((game) => game.game_key === 'tic-tac-toe');
  const memoryPairsConfig = catalog.find((game) => game.game_key === 'memory-pairs');
  const hasTicTacToe = !!ticTacToeConfig;
  const hasMemoryPairs = !!memoryPairsConfig;
  const hasGomoku = catalog.some((game) => game.game_key === 'gomoku');
  const canTicTacToeSolo = ticTacToeConfig?.solo_enabled === true;
  const canTicTacToeMultiplayer = ticTacToeConfig?.multiplayer_enabled === true;
  const canMemoryPairsSolo = memoryPairsConfig?.solo_enabled === true;
  const roomBoard = room?.board ?? [];
  const myRoomSide = room ? (room.mode === 'solo' || room.player_x === userId ? 'X' : 'O') : null;
  const roomResult = !room
    ? ''
    : room.status === 'abandoned'
      ? 'Phòng đã kết thúc hoặc bị hủy.'
      : room.winner === 'draw'
        ? 'Ván đấu hòa.'
        : room.winner
          ? room.winner === myRoomSide
            ? 'Bạn đã thắng!'
            : room.mode === 'solo'
              ? 'Máy đã chiến thắng.'
              : 'Đối thủ đã chiến thắng.'
          : '';

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (activeGame === 'tic-tac-toe' && !hasTicTacToe && canMemoryPairsSolo) {
      setActiveGame('memory-pairs');
      setMemoryDeck(createMemoryPairsDeck()); setMemoryOpen([]); setMemoryMatched([]); setMemoryMoves(0); setMemoryStarted(true);
    } else if (activeGame === 'memory-pairs' && !canMemoryPairsSolo && hasTicTacToe) {
      setActiveGame('tic-tac-toe');
    }
  }, [activeGame, hasTicTacToe, canMemoryPairsSolo]);

  useEffect(() => {
    if (memoryOpen.length !== 2) return;
    setMemoryLocked(true);
    const [a, b] = memoryOpen;
    const timer = window.setTimeout(() => {
      if (memoryDeck[a] === memoryDeck[b]) setMemoryMatched((old: number[]) => [...old, a, b]);
      setMemoryOpen([]);
      setMemoryLocked(false);
    }, memoryDeck[a] === memoryDeck[b] ? 450 : 850);
    return () => window.clearTimeout(timer);
  }, [memoryOpen, memoryDeck]);

  useEffect(() => {
    if (room?.status === 'finished') router.refresh();
  }, [room?.status, router]);

  useEffect(() => {
    if (!room || room.mode === 'solo' || room.status === 'finished' || room.status === 'abandoned') return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      void loadTicTacToeRoom(room.id)
        .then((result) => {
          if (cancelled) return;
          if (result.ok) {
            setConnectionState('connected');
            setPollError('');
            setRoom((current: Room | null) =>
              !current || result.room.version >= current.version ? (result.room as Room) : current,
            );
          } else if (result.error === 'auth') {
            window.clearInterval(timer);
            setConnectionState('auth_expired');
            setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
          } else if (result.error === 'invalid_room' || result.error === 'load_failed') {
            setConnectionState('not_found');
            setPollError('Không thể tải phòng đấu. Hãy bấm Làm mới ván đấu hoặc kiểm tra lại phòng.');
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
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [room?.id, room?.mode, room?.status]);

  function startGuestGame() {
    if (!canTicTacToeSolo) { setNotice('Chế độ chơi đơn hiện đang tạm đóng.'); return; }
    setActiveGame('tic-tac-toe');
    setRoom(null); setLocalBoard(Array(9).fill(null)); setLocalResult(''); setLocalLastMove(null);
    setConnectionState('connected'); setPollError('');
    setNotice('Bạn đang chơi chế độ khách. Kết quả không được tính XP hoặc Đông Xuyên Coin.');
  }

  function startSolo() {
    if (!canTicTacToeSolo) { setNotice('Chế độ chơi đơn hiện đang tạm đóng.'); return; }
    setActiveGame('tic-tac-toe');
    if (!userId) { startGuestGame(); return; }
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setNotice('');
    setConnectionState('connected');
    setPollError('');
    startTransition(async () => {
      try {
        const result = await createTicTacToeRoom('solo');
        if (!result.ok) { setNotice('Không thể tạo ván chơi. Hãy đăng nhập lại hoặc thử sau.'); return; }
        setRoom(result.room as Room); setLocalBoard(null); setLocalResult(''); setLocalLastMove(null);
        router.refresh();
      } finally {
        submittingRef.current = false;
      }
    });
  }

  function createMultiplayer(visibility: 'private' | 'public') {
    if (!canTicTacToeMultiplayer) { setNotice('Chế độ nhiều người hiện đang tạm đóng.'); return; }
    setActiveGame('tic-tac-toe');
    if (!userId) { setNotice('Đăng nhập và xác thực email để tạo phòng nhiều người.'); return; }
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setNotice('');
    setConnectionState('connected');
    setPollError('');
    startTransition(async () => {
      try {
        const result = await createTicTacToeRoom('multiplayer', visibility);
        if (!result.ok) { setNotice('Không thể tạo phòng. Vui lòng thử lại.'); return; }
        setRoom(result.room as Room); setLocalBoard(null); setLocalResult(''); setLocalLastMove(null);
        router.refresh();
      } finally {
        submittingRef.current = false;
      }
    });
  }

  function joinByCode(code = roomCode) {
    if (!userId) { setNotice('Bạn cần đăng nhập để tham gia phòng.'); return; }
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setNotice('');
    setConnectionState('connected');
    setPollError('');
    startTransition(async () => {
      try {
        const result = await joinTicTacToeRoom(code);
        if (!result.ok) { setNotice(result.error === 'invalid_code' ? 'Mã phòng phải gồm 12 ký tự A–F hoặc 0–9.' : 'Không thể tham gia phòng. Mã có thể sai, phòng đã đầy hoặc đã bắt đầu.'); return; }
        setActiveGame('tic-tac-toe');
        setRoom(result.room as Room); setLocalBoard(null); setLocalResult(''); setLocalLastMove(null); setRoomCode('');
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
        const result = await loadTicTacToeRoom(roomId);
        if (!result.ok) {
          setNotice('Không thể mở lại phòng này.');
          if (result.error === 'auth') setConnectionState('auth_expired');
          return;
        }
        setActiveGame('tic-tac-toe');
        setRoom(result.room as Room); setLocalBoard(null); setLocalResult(''); setLocalLastMove(null);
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
        const result = await loadTicTacToeRoom(roomId);
        if (result.ok) {
          setConnectionState('connected');
          setPollError('');
          setRoom(result.room as Room);
        } else if (result.error === 'auth') {
          setConnectionState('auth_expired');
          setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        } else if (result.error === 'invalid_room' || result.error === 'load_failed') {
          setConnectionState('not_found');
          setPollError('Không tìm thấy phòng hoặc không thể làm mới lúc này.');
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

  async function copyInvite() {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(`Mời bạn chơi Cờ XO Đông Xuyên! Mã phòng: ${room.room_code}`);
      if (copyTimeoutRef.current !== null) window.clearTimeout(copyTimeoutRef.current);
      setCopiedInvite(true);
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedInvite(false);
        copyTimeoutRef.current = null;
      }, 1800);
    } catch {
      setNotice('Trình duyệt không cho phép sao chép tự động. Hãy chọn và sao chép mã phòng.');
    }
  }

  function makeMove(cell: number) {
    if (room) {
      if (
        pending ||
        submittingRef.current ||
        room.status !== 'active' ||
        room.current_turn !== (room.player_x === userId ? 'X' : 'O') ||
        room.board[cell] !== null
      ) {
        return;
      }
      submittingRef.current = true;
      startTransition(async () => {
        try {
          const result = await submitTicTacToeMove(room.id, cell, room.version);
          if (!result.ok) {
            if (result.error === 'auth') {
              setConnectionState('auth_expired');
              setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
              return;
            }
            const messages: Record<string, string> = {
              stale: 'Trạng thái ván đã thay đổi. Đang tải lại dữ liệu.',
              finished: 'Ván đấu đã kết thúc.',
              inactive: 'Phòng chơi chưa sẵn sàng hoặc đã bị hủy.',
              permission_denied: 'Bạn không có quyền thực hiện nước đi này.',
              invalid_move: 'Nước đi không hợp lệ hoặc chưa đến lượt bạn.',
            };
            setNotice(messages[result.error] ?? 'Không thể gửi nước đi. Đang đồng bộ lại.');
            const refreshed = await loadTicTacToeRoom(room.id);
            if (refreshed.ok) {
              setRoom(refreshed.room as Room);
              setConnectionState('connected');
              setPollError('');
            } else if (refreshed.error === 'auth') {
              setConnectionState('auth_expired');
              setPollError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
            }
            return;
          }
          setRoom(result.room as Room);
          setNotice('');
          setConnectionState('connected');
          setPollError('');
        } finally {
          submittingRef.current = false;
        }
      });
      return;
    }
    if (pending || submittingRef.current || !localBoard || localResult || localBoard[cell] !== null) return;
    try {
      const afterHuman = applyTicTacToeMove(localBoard, cell, 'X');
      const humanWinner = getTicTacToeWinner(afterHuman);
      if (humanWinner) {
        setLocalBoard(afterHuman);
        setLocalLastMove(cell);
        setLocalResult(humanWinner === 'X' ? 'Bạn đã thắng!' : 'Ván đấu hòa.');
        return;
      }
      const aiCell = chooseComputerMove(afterHuman);
      if (aiCell === null) {
        setLocalBoard(afterHuman);
        setLocalLastMove(cell);
        setLocalResult('Ván đấu hòa.');
        return;
      }
      const afterComputer = applyTicTacToeMove(afterHuman, aiCell, 'O');
      const winner = getTicTacToeWinner(afterComputer);
      setLocalBoard(afterComputer);
      setLocalLastMove(aiCell);
      if (winner) setLocalResult(winner === 'O' ? 'Máy đã chiến thắng.' : 'Ván đấu hòa.');
    } catch { setNotice('Không thể thực hiện nước đi này.'); }
  }

  function startMemory() {
    if (!canMemoryPairsSolo) { setNotice('Trò chơi luyện trí nhớ hiện đang tạm đóng.'); return; }
    setActiveGame('memory-pairs'); setMemoryDeck(createMemoryPairsDeck()); setMemoryOpen([]); setMemoryMatched([]); setMemoryMoves(0); setMemoryStarted(true); setMemoryLocked(false);
    setRoom(null); setLocalBoard(null); setLocalResult(''); setLocalLastMove(null); setConnectionState('connected'); setPollError('');
    setNotice('Trò chơi luyện trí nhớ không sử dụng XP hoặc tiền ảo.');
  }

  function flipMemory(index: number) {
    if (!memoryStarted || memoryLocked || memoryMatched.includes(index) || memoryOpen.includes(index) || memoryOpen.length >= 2) return;
    setMemoryMoves((n: number) => n + 1);
    setMemoryOpen((old: number[]) => [...old, index]);
  }

  const boardForDisplay = room ? roomBoard : localBoard;
  const winningCells = getTicTacToeWinningCells(boardForDisplay);
  const lastMoveCell = room
    ? (room.moves && room.moves.length > 0 ? room.moves[room.moves.length - 1].cell : null)
    : localLastMove;
  const myMark = room ? (room.player_x === userId ? '×' : '○') : localBoard ? '×' : null;
  const turnText = room
    ? room.status === 'waiting'
      ? 'Đang chờ người chơi thứ hai.'
      : room.status === 'abandoned'
        ? 'Phòng đã kết thúc hoặc bị hủy.'
        : room.status === 'finished'
          ? roomResult
          : room.current_turn === (room.player_x === userId ? 'X' : 'O')
            ? 'Đến lượt bạn.'
            : 'Đang chờ đối thủ.'
    : localResult || (localBoard ? 'Bạn đi trước (×). Máy là ○.' : 'Chọn cách chơi để bắt đầu.');

  const turnTone = room
    ? room.status === 'abandoned'
      ? 'is-error'
      : room.status === 'finished'
        ? room.winner === 'draw'
          ? 'is-info'
          : room.winner === myRoomSide
            ? 'is-ok'
            : 'is-error'
        : room.status === 'active' && room.current_turn === (room.player_x === userId ? 'X' : 'O')
          ? 'is-ok'
          : 'is-info'
    : localResult
      ? localResult === 'Bạn đã thắng!'
        ? 'is-ok'
        : localResult === 'Ván đấu hòa.'
          ? 'is-info'
          : 'is-error'
      : 'is-info';

  return <>
    <section className="game-heading">
      <p className="eyebrow">东川 · TRUNG TÂM TRÒ CHƠI</p>
      <h1>Trung tâm trò chơi</h1>
      <p>Chơi cùng bạn bè, thử thách trí nhớ và tích lũy thành tích trong Đông Xuyên.</p>
      {!userId && <p className="game-guest-note">Khách vãng lai có thể xem trò chơi và chơi các chế độ đơn đang được mở. Đăng nhập để lưu thành tích và tham gia phòng nhiều người.</p>}
    </section>

    <section className="game-stats">
      <article><span className="game-stat-icon">✿</span><small>Kinh nghiệm XP</small><strong>{wallet ? wallet.xp.toLocaleString('vi-VN') : (userId ? '—' : 'Khách')}</strong></article>
      <article><span className="game-stat-icon">◈</span><small>Đông Xuyên Coin</small><strong>{wallet ? wallet.coins.toLocaleString('vi-VN') : (userId ? '—' : 'Khách')}</strong></article>
      <article><span className="game-stat-icon">♟</span><small>Trò chơi</small><strong>{catalog.length.toString().padStart(2, '0')}</strong></article>
    </section>

    <div className="game-layout" id="xo-board">
      <section className="game-main-column">
        <section className="panel game-library">
          <div className="section-heading"><div><h2>Thư viện trò chơi</h2><p>Chọn một trải nghiệm để bắt đầu.</p></div></div>
          <div className="game-cards">
            {hasTicTacToe && <article className={`game-card ${activeGame === 'tic-tac-toe' ? 'selected' : ''}`}>
              <div className="game-art game-art-board"><span>×</span><span>○</span><span>梨</span><span>×</span></div>
              <div><p className="eyebrow">ĐỐI KHÁNG · 1–2 NGƯỜI</p><h3>Cờ XO 3×3</h3><p>Đấu với máy hoặc tạo phòng thách đấu bạn bè. Thành viên được tích lũy XP và Coin theo kết quả.</p></div>
              <div className="game-card-actions"><button type="button" onClick={() => { setActiveGame('tic-tac-toe'); setRoom(null); setLocalBoard(null); setLocalResult(''); }}>Chọn trò chơi</button>{canTicTacToeSolo && <button type="button" className="button-subtle" onClick={startSolo} disabled={pending}>Chơi ngay</button>}</div>
            </article>}
            {hasMemoryPairs && canMemoryPairsSolo && <article className={`game-card ${activeGame === 'memory-pairs' ? 'selected' : ''}`}>
              <div className="game-art game-art-memory">{['梨','花','月','山'].map(key=><span key={key}><MemoryArt face={key}/></span>)}</div>
              <div><p className="eyebrow">Luyện trí nhớ · 1 NGƯỜI</p><h3>Ghép cặp hoa lê</h3><p>Lật thẻ, tìm đủ tám cặp biểu tượng Á Đông trong số lượt ít nhất.</p></div>
              <div className="game-card-actions"><button type="button" onClick={startMemory}>Bắt đầu chơi</button></div>
            </article>}
            {!hasTicTacToe && !canMemoryPairsSolo && <p className="muted">Hiện chưa có trò chơi nào được mở.</p>}
          </div>
        </section>

        {hasTicTacToe && activeGame === 'tic-tac-toe' && <section className="panel game-board-panel">
          <div className="section-heading">
            <div>
              <h2>Bàn cờ Đông Xuyên</h2>
              <p className={`dx-status-banner ${turnTone}`} role="status" style={{ margin: '8px 0 0' }}>
                <span>{turnText}{myMark ? ` · Bạn cầm ${myMark}` : ''}</span>
              </p>
            </div>
            {room && <div className="game-room-meta">
              <span className="game-room-code">Mã phòng: {room.room_code}</span>
              {room.mode === 'multiplayer' && <button type="button" className="button-subtle" onClick={copyInvite}>{copiedInvite ? 'Đã sao chép lời mời' : 'Sao chép lời mời'}</button>}
            </div>}
          </div>
          {pollError && (
            <p
              className={`dx-status-banner ${connectionState === 'auth_expired' || connectionState === 'not_found' ? 'is-error' : 'is-info'}`}
              role="status"
            >
              {pollError}
            </p>
          )}
          {notice && <p className="game-notice dx-status-banner is-info" role="status">{notice}</p>}
          {!room && !localBoard && <div className="game-start-options">
            {canTicTacToeSolo && <button type="button" onClick={startSolo} disabled={pending}>Chơi với máy</button>}
            {canTicTacToeMultiplayer && <button type="button" className="button-subtle" onClick={() => createMultiplayer('private')} disabled={pending || !userId}>Tạo phòng riêng</button>}
            {canTicTacToeMultiplayer && <button type="button" className="button-subtle" onClick={() => createMultiplayer('public')} disabled={pending || !userId}>Tạo phòng công khai</button>}
          </div>}
          {!room && !localBoard && !userId && canTicTacToeSolo && <p className="muted">Bạn có thể chơi ngay với máy mà không cần đăng nhập.</p>}
          {room?.status === 'waiting' && <div className="game-waiting">
            <h3>Phòng đã sẵn sàng</h3>
            <p>Gửi mã phòng này cho người bạn muốn thách đấu. Bạn cầm {myMark}.</p>
            <strong>{room.room_code}</strong>
            <div className="game-board-actions">
              <button type="button" className="button-subtle" onClick={copyInvite}>{copiedInvite ? 'Đã sao chép lời mời' : 'Sao chép lời mời'}</button>
              <button type="button" className="button-subtle" onClick={() => refreshRoom(room.id)} disabled={pending}>Kiểm tra người chơi</button>
            </div>
          </div>}
          {boardForDisplay && <div className="game-board-wrap">
            <div className="tic-board" role="group" aria-label="Bàn cờ XO 3 nhân 3">
              {boardForDisplay.map((mark: GameMark, index: number) => <button key={index} type="button" className={`tic-cell ${mark ? `mark-${mark.toLowerCase()}` : ''} ${lastMoveCell === index ? 'is-last-move' : ''} ${winningCells.has(index) ? 'is-winning-cell' : ''}`.trim()} aria-label={`Ô ${index + 1}${mark ? `, ${mark}` : ', trống'}`} disabled={!!mark || !!room && (room.status !== 'active' || room.current_turn !== (room.player_x === userId ? 'X' : 'O')) || !!localResult || pending} onClick={() => makeMove(index)}>{mark === 'X' ? '×' : mark === 'O' ? '○' : ''}</button>)}
            </div>
            <div className="game-board-actions">
              {room && <button type="button" className="button-subtle" onClick={() => refreshRoom(room.id)} disabled={pending}>Làm mới ván đấu</button>}
              <button type="button" className="button-subtle" onClick={() => { setRoom(null); setLocalBoard(null); setLocalResult(''); setLocalLastMove(null); setNotice(''); setConnectionState('connected'); setPollError(''); }}>Đóng bàn cờ</button>
              {canTicTacToeSolo && <button type="button" onClick={startSolo} disabled={pending}>Ván mới</button>}
            </div>
          </div>}
          {userId && canTicTacToeMultiplayer && <form className="game-join-form" onSubmit={(e) => { e.preventDefault(); joinByCode(); }}><label htmlFor="game-room-code">Tham gia bằng mã phòng</label><div><input id="game-room-code" value={roomCode} onChange={(e: ChangeEvent<HTMLInputElement>) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12))} placeholder="12 ký tự" maxLength={12}/><button type="submit" disabled={pending || roomCode.length !== 12}>Tham gia</button></div></form>}
        </section>}

        {hasMemoryPairs && canMemoryPairsSolo && activeGame === 'memory-pairs' && <section className="panel memory-panel">
          <div className="memory-title"><h2>Ghép cặp hoa lê</h2>
            <p role="status">{memoryMatched.length / 2}/8 cặp · {memoryMoves} lần lật</p>
          </div>
          <p>{memoryComplete ? 'Bạn đã hoàn thành ván chơi.' : 'Lật hai thẻ mỗi lượt để tìm các hình giống nhau.'}</p>
          <div className="memory-grid">{memoryDeck.map((symbol, index) => {
            const matched = memoryMatched.includes(index);
            const visible = memoryOpen.includes(index) || matched;
            return <button type="button" key={index}
              className={`memory-card ${visible ? 'revealed' : ''} ${matched ? 'matched' : ''}`}
              aria-label={visible ? `Thẻ ${index + 1}, ${motifName(symbol)}${matched ? ', đã ghép' : ''}` : `Lật thẻ ${index + 1}`}
              disabled={!memoryStarted}
              aria-disabled={visible || memoryLocked || undefined}
              onClick={() => flipMemory(index)}>
              <MemoryArt face={visible ? symbol : undefined}/>
              {visible && <small>{motifName(symbol)}</small>}
            </button>
          })}</div>
          <div className="game-board-actions"><button type="button" onClick={startMemory}>Chơi lại</button>{memoryComplete && <strong className="memory-success">Tuyệt vời! Bạn đã tìm đủ các cặp.</strong>}</div>
          <p className="muted">Trò chơi luyện tập dành cho cả khách vãng lai và thành viên; chưa tính điểm thưởng hoặc Coin.</p>
        </section>}
      </section>

      <aside className="game-side-column">
        {userId && canTicTacToeMultiplayer && <section className="panel"><h2>Phòng đang chờ</h2>{openRooms.length ? openRooms.map((r) => <div className="game-room-row" key={r.id}><div><strong>Cờ XO 3×3</strong><small>Mã {r.room_code}</small></div><button type="button" onClick={() => joinByCode(r.room_code)} disabled={pending}>Tham gia</button></div>) : <p className="muted">Chưa có phòng công khai.</p>}</section>}
        <section className="panel game-leaderboard-panel" id="leaderboard">
          <h2>Bảng xếp hạng</h2>
          {!userId ? <p className="muted">Đăng nhập để xem bảng xếp hạng thành viên.</p> : <>
            <div className="game-leaderboard-tabs" aria-label="Chọn bảng xếp hạng">
              <button type="button" className={leaderboardTab === 'overall' ? 'is-active' : 'button-subtle'} aria-pressed={leaderboardTab === 'overall'} onClick={() => setLeaderboardTab('overall')}>Toàn hệ thống</button>
              <button type="button" className={leaderboardTab === 'ticTacToe' ? 'is-active' : 'button-subtle'} aria-pressed={leaderboardTab === 'ticTacToe'} onClick={() => setLeaderboardTab('ticTacToe')}>Cờ XO</button>
              {hasGomoku && <button type="button" className={leaderboardTab === 'gomoku' ? 'is-active' : 'button-subtle'} aria-pressed={leaderboardTab === 'gomoku'} onClick={() => setLeaderboardTab('gomoku')}>Cờ Caro</button>}
            </div>
            {(() => {
              const rows = leaderboards[leaderboardTab];
              if (!rows.length) return <p className="muted">Bảng xếp hạng chưa có dữ liệu.</p>;
              return <ol className="game-leaderboard">{rows.map((person) => <li key={person.user_id} className={`${person.user_id === userId ? 'is-self' : ''} ${person.rank_position <= 3 ? `is-top-${person.rank_position}` : ''}`.trim()}>
                <span className={`rank-number ${person.rank_position <= 3 ? `is-top is-top-${person.rank_position}` : ''}`.trim()}>{person.rank_position}</span>
                <span className="leader-name">
                  <strong><a href={`/members/${person.user_id}`}>{person.display_name}</a>{person.user_id === userId ? ' (Bạn)' : ''}</strong>
                  <small>{person.wins} thắng · {person.draws} hòa · {person.losses} thua</small>
                </span>
                <strong>{leaderboardTab === 'overall' ? `${person.xp.toLocaleString('vi-VN')} XP` : `${person.wins} thắng`}<small>{leaderboardTab === 'overall' ? `${person.games_played} ván` : `${person.games_played} ván · ${Number(person.win_rate).toFixed(1)}%`}</small></strong>
              </li>)}</ol>;
            })()}
          </>}
        </section>
        {userId && <section className="panel"><h2>Lịch sử gần đây</h2>{history.length ? <div className="game-history">{history.map((item) => {
          const canResume = item.status === 'waiting' || item.status === 'active';
          const statusLabel = formatGameHistoryStatus(item);
          return canResume ? <button type="button" className="game-room-row game-history-resume" key={item.room_id} onClick={() => resumeRoom(item.room_id)} disabled={pending}>
            <div><strong>Cờ XO 3×3</strong><small>{statusLabel} · Tiếp tục</small></div>
            <span>Mở lại ↗</span>
          </button> : <div key={item.room_id}><strong>Cờ XO 3×3</strong><small>{statusLabel}</small></div>;
        })}</div> : <p className="muted">Bạn chưa có ván chơi nào.</p>}</section>}
        {hasTicTacToe && <section className="panel game-rules"><h2>Điểm thưởng</h2><p>Ván chơi được máy chủ xác nhận mới có thể nhận thưởng.</p><ul><li>Thắng, hòa và thua có mức thưởng theo cấu hình Admin.</li><li>Chơi với máy có hệ số thưởng riêng.</li><li>Giới hạn tối đa 10 ván có thưởng mỗi ngày, 250 XP và 80 Coin.</li></ul><small>Coin hiện là tiền ảo trong hệ thống, không có giá trị quy đổi tiền thật.</small></section>}
      </aside>
    </div>
  </>;
}
