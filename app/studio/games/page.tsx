import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import { updateGameConfig, updateQuestConfig, updateAchievementConfig } from './actions';

type Params = Promise<{ status?: string }>;
export default async function StudioGamesPage({ searchParams }: { searchParams: Params }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, { data: admin, error: adminError }] = await Promise.all([
    client.rpc('dx_session_active'),
    client.rpc('dx_is_admin'),
  ]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (adminError || admin !== true) redirect('/account');
  const { data, error: listError } = await client.rpc('dx_game_admin_catalog_list');
  const { data: quests, error: questsError } = await client.rpc('dx_game_admin_quests_list');
  const { data: achievements, error: achievementsError } = await client.rpc('dx_game_admin_achievements_list');
  const { status } = await searchParams;
  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Quản lý trò chơi' }]}
        items={[
          { href: '/studio', label: 'Nội dung' },
          { href: '/studio/media', label: 'Thư viện ảnh' },
          { href: '/studio/map', label: 'Bản đồ & sự kiện' },
          { href: '/studio/community', label: 'Kiểm duyệt' },
          { href: '/studio/members', label: 'Thành viên' },
          { href: '/studio/games', label: 'Trò chơi', active: true },
          { href: '/studio/store', label: 'Cửa hàng' },
          { href: '/studio/notifications', label: 'Thông báo' },
          { href: '/studio/audit', label: 'Nhật ký' },
        ]}
      />
      <section className="panel">
        <p className="eyebrow"><span lang="zh-Hans">东川</span> · QUẢN LÝ TRÒ CHƠI</p>
        <h1>Quản lý trò chơi</h1>
        <p>Hai Admin có quyền ngang nhau để bật/tắt trò chơi, chế độ và cấu hình phần thưởng. Giới hạn chống lạm dụng vẫn được áp dụng ở cấp máy chủ.</p>
        {status === 'saved' && (
          <p role="status" className="dx-status-banner is-ok">Đã lưu cấu hình trò chơi.</p>
        )}
        {status === 'failed' && (
          <p role="alert" className="dx-status-banner is-error">Không thể lưu. Kiểm tra giới hạn cấu hình và thử lại.</p>
        )}
        {status === 'invalid' && (
          <p role="alert" className="dx-status-banner is-error">Dữ liệu cấu hình không hợp lệ.</p>
        )}
        {listError ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được danh mục trò chơi.</p>
        ) : (
          <div className="game-admin-list">
            {(data ?? []).map((game: any) => (
              <form action={updateGameConfig} className="game-admin-card" key={game.game_key}>
                <input type="hidden" name="game_key" value={game.game_key} />
                <div>
                  <h2>{game.title}</h2>
                  <p>{game.description}</p>
                </div>
                <div className="game-admin-fields">
                  <label>
                    Trạng thái
                    <select name="enabled" defaultValue={String(game.enabled)}>
                      <option value="true">Đang bật</option>
                      <option value="false">Tạm tắt</option>
                    </select>
                  </label>
                  {game.game_key === 'gomoku' ? (
                    <>
                      <input type="hidden" name="solo_enabled" value="false" />
                      <label>
                        Chế độ đơn
                        <select defaultValue="false" disabled>
                          <option value="false">Không hỗ trợ</option>
                        </select>
                      </label>
                    </>
                  ) : (
                    <label>
                      Chế độ đơn
                      <select name="solo_enabled" defaultValue={String(game.solo_enabled)}>
                        <option value="true">Cho phép</option>
                        <option value="false">Tắt</option>
                      </select>
                    </label>
                  )}
                  {game.game_key === 'gomoku' ? (
                    <>
                      <input type="hidden" name="multiplayer_enabled" value="true" />
                      <label>
                        Chế độ nhiều người
                        <select defaultValue="true" disabled>
                          <option value="true">Bắt buộc</option>
                        </select>
                      </label>
                    </>
                  ) : (
                    <label>
                      Chế độ nhiều người
                      <select name="multiplayer_enabled" defaultValue={String(game.multiplayer_enabled)}>
                        <option value="true">Cho phép</option>
                        <option value="false">Tắt</option>
                      </select>
                    </label>
                  )}
                  <label>
                    XP cơ bản
                    <input type="number" name="reward_xp" min="0" max="100" defaultValue={game.reward_xp} />
                  </label>
                  <label>
                    Coin cơ bản
                    <input type="number" name="reward_coins" min="0" max="50" defaultValue={game.reward_coins} />
                  </label>
                </div>
                {!game.ranked && <small>Trò chơi luyện tập: máy chủ không cấp XP hoặc Coin.</small>}
                <SubmitButton pendingText="Đang lưu…">Lưu cấu hình</SubmitButton>
              </form>
            ))}
          </div>
        )}
        <h2>Nhiệm vụ ngày / tuần</h2>
        {questsError ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được nhiệm vụ.</p>
        ) : (
          <div className="game-admin-list">
            {(quests ?? []).map((quest: any) => (
              <form action={updateQuestConfig} className="game-admin-card" key={quest.quest_key}>
                <input type="hidden" name="quest_key" value={quest.quest_key} />
                <div>
                  <h3>{quest.title}</h3>
                  <p>{quest.description} · {quest.period === 'daily' ? 'Hằng ngày' : 'Hằng tuần'}</p>
                </div>
                <div className="game-admin-fields">
                  <label>
                    Trạng thái
                    <select name="enabled" defaultValue={String(quest.enabled)}>
                      <option value="true">Đang bật</option>
                      <option value="false">Tạm tắt</option>
                    </select>
                  </label>
                  <label>
                    Mục tiêu
                    <input type="number" name="target" min="1" max="100" defaultValue={quest.target} />
                  </label>
                  <label>
                    XP
                    <input type="number" name="reward_xp" min="0" max="100" defaultValue={quest.reward_xp} />
                  </label>
                  <label>
                    Coin
                    <input type="number" name="reward_coins" min="0" max="50" defaultValue={quest.reward_coins} />
                  </label>
                </div>
                <SubmitButton pendingText="Đang lưu…">Lưu nhiệm vụ</SubmitButton>
              </form>
            ))}
          </div>
        )}
        <h2>Thành tựu</h2>
        {achievementsError ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được thành tựu.</p>
        ) : (
          <div className="game-admin-list">
            {(achievements ?? []).map((item: any) => (
              <form action={updateAchievementConfig} className="game-admin-card" key={item.achievement_key}>
                <input type="hidden" name="achievement_key" value={item.achievement_key} />
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
                <div className="game-admin-fields">
                  <label>
                    Trạng thái
                    <select name="enabled" defaultValue={String(item.enabled)}>
                      <option value="true">Đang bật</option>
                      <option value="false">Tạm tắt</option>
                    </select>
                  </label>
                  <label>
                    Mục tiêu
                    <input type="number" name="target" min="1" max="100000" defaultValue={item.target} />
                  </label>
                  <label>
                    XP
                    <input type="number" name="reward_xp" min="0" max="100" defaultValue={item.reward_xp} />
                  </label>
                  <label>
                    Coin
                    <input type="number" name="reward_coins" min="0" max="50" defaultValue={item.reward_coins} />
                  </label>
                </div>
                <SubmitButton pendingText="Đang lưu…">Lưu thành tựu</SubmitButton>
              </form>
            ))}
          </div>
        )}
        <p className="muted">Giới hạn toàn hệ thống: tối đa 10 ván có thưởng/ngày, 250 XP và 80 Coin mỗi thành viên. Mức thưởng theo kết quả và phần thưởng meta đều chịu giới hạn chung ở máy chủ.</p>
      </section>
    </main>
  );
}
