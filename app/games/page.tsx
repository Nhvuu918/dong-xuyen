import './play.css';
import { authFetch } from '../../lib/session-access';
import { authClient } from '../../lib/auth';
import GameCenter from '../../components/game-center';
import SudokuCenter from '../../components/sudoku-center';
import GomokuCenter from '../../components/gomoku-center';
import { SubNav } from '../../components/sub-nav';

export const dynamic = 'force-dynamic';

export default async function GamesPage() {
  let catalog: Array<{ game_key: string; title: string; description: string; solo_enabled: boolean; multiplayer_enabled: boolean; ranked: boolean; sort_order: number }> = [
    { game_key: 'tic-tac-toe', title: 'Cờ XO 3×3', description: 'Đấu với máy hoặc thành viên khác.', solo_enabled: true, multiplayer_enabled: true, ranked: true, sort_order: 10 },
    { game_key: 'memory-pairs', title: 'Ghép cặp hoa lê', description: 'Trò chơi luyện trí nhớ.', solo_enabled: true, multiplayer_enabled: false, ranked: false, sort_order: 20 },
  ];
  let userId: string | null = null;
  let wallet: { xp: number; coins: number } | null = null;
  type LeaderboardRow = { rank_position: number; user_id: string; display_name: string; xp: number; coins: number; games_played: number; wins: number; draws: number; losses: number; win_rate: number };
  const leaderboards: { overall: LeaderboardRow[]; ticTacToe: LeaderboardRow[]; gomoku: LeaderboardRow[] } = { overall: [], ticTacToe: [], gomoku: [] };
  let rooms: Array<{ id: string; room_code: string; game_key: string; created_at: string }> = [];
  let history: Array<{ room_id: string; game_key: string; mode: string; status: string; winner: string | null; created_at: string }> = [];
  let gomokuRooms: Array<{ id: string; room_code: string; created_at: string }> = [];
  let gomokuHistory: Array<{ id: string; status: string; winner: string | null; created_at: string; finished_at: string | null }> = [];
  let quests: Array<{ quest_key: string; title: string; description: string; period: 'daily' | 'weekly'; target: number; current_progress: number; completed_at: string | null; reward_xp: number; reward_coins: number }> = [];
  let achievements: Array<{ achievement_key: string; title: string; description: string; target: number; reward_xp: number; reward_coins: number; unlocked_at: string | null }> = [];
  let gomokuEnabled = false;
  try {
    const client = await authClient(false, authFetch(AbortSignal.timeout(10000)));
    const [listedGames, { data: { user } }] = await Promise.all([
      client.rpc('dx_game_catalog_list'), client.auth.getUser(),
    ]);
    if (!listedGames.error && Array.isArray(listedGames.data)) catalog = listedGames.data as typeof catalog;
    else catalog = [];
    const gomokuConfig = catalog.find((game) => game.game_key === 'gomoku');
    gomokuEnabled = gomokuConfig?.multiplayer_enabled === true;
    if (user?.email_confirmed_at) {
      const session = await client.rpc('dx_session_active');
      if (!session.error && session.data === true) {
        userId = user.id;
        const [w, overall, ticTacToe, gomoku, r, h, gr, gh, q, a] = await Promise.all([
          client.rpc('dx_game_wallet_get'),
          client.rpc('dx_game_leaderboard_v2', { p_game_key: null, p_metric: 'xp', p_limit: 10 }),
          client.rpc('dx_game_leaderboard_v2', { p_game_key: 'tic-tac-toe', p_metric: 'wins', p_limit: 10 }),
          client.rpc('dx_game_leaderboard_v2', { p_game_key: 'gomoku', p_metric: 'wins', p_limit: 10 }),
          client.rpc('dx_game_room_list'),
          client.rpc('dx_game_history', { p_limit: 10 }),
          client.rpc('dx_gomoku_room_list'),
          client.rpc('dx_gomoku_history', { p_limit: 8 }),
          client.rpc('dx_game_quests_get'),
          client.rpc('dx_game_achievements_get'),
        ]);
        const firstWallet = w.data?.[0];
        if (!w.error && firstWallet) wallet = { xp: Number(firstWallet.xp), coins: Number(firstWallet.coins) };
        if (!overall.error) leaderboards.overall = (overall.data ?? []) as LeaderboardRow[];
        if (!ticTacToe.error) leaderboards.ticTacToe = (ticTacToe.data ?? []) as LeaderboardRow[];
        if (!gomoku.error) leaderboards.gomoku = (gomoku.data ?? []) as LeaderboardRow[];
        if (!r.error) rooms = (r.data ?? []) as typeof rooms;
        if (!h.error) history = (h.data ?? []) as typeof history;
        if (!gr.error) gomokuRooms = (gr.data ?? []) as typeof gomokuRooms;
        if (!gh.error) gomokuHistory = (gh.data ?? []) as typeof gomokuHistory;
        if (!q.error) quests = (q.data ?? []) as typeof quests;
        if (!a.error) achievements = (a.data ?? []) as typeof achievements;
      }
    }
  } catch {
    // Public game catalog and guest practice remain available without Auth configuration.
  }
  return <>
    <main>
      <h1 className="hub-title">Trung tâm trò chơi</h1>
      <SubNav
        label="Điều hướng trò chơi"
        items={[
          { href: '#gomoku-board', label: 'Caro 15×15' },
          { href: '#sudoku-board', label: 'Sudoku' },
          { href: '#xo-board', label: 'Cờ XO & Hoa lê' },
          { href: '#leaderboard', label: 'Bảng xếp hạng' },
          { href: '/store/wallet', label: 'Ví Coin' },
        ]}
      />
      <GomokuCenter enabled={gomokuEnabled} userId={userId} openRooms={gomokuRooms} history={gomokuHistory} quests={quests} achievements={achievements}/>
      <SudokuCenter />
      <GameCenter userId={userId} wallet={wallet} leaderboards={leaderboards} openRooms={rooms} history={history} catalog={catalog}/>
    </main>
    <footer className="muted" style={{ maxWidth: '1240px', paddingInline: 'clamp(20px,3vw,44px)', paddingBottom: '28px' }}>
      <a href="/notifications">Thông báo trò chơi &amp; thành tựu ↗</a>
    </footer>
  </>;
}
