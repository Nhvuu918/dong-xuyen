import { Artwork } from '../../../components/shop/art';
import { artUrl, artwork } from '../../../lib/cosmetics';
import Link from 'next/link';
import ProfileWall, { type WallQuery } from '../../../components/profile-wall';
import ProfileCover from '../../../components/profile-cover';
import { AvatarImage } from '../../../components/avatar-image';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import {
  cosmeticAccentStyle,
  cosmeticGlyph,
  cosmeticTypeLabel,
  type CosmeticMetadata,
} from '../../../components/cosmetic-helpers';
import { authClient } from '../../../lib/auth';
import { redirect, notFound } from 'next/navigation';
import {
  startDirect,
  sendFriendRequest,
  respondFriendRequest,
  removeFriend,
  blockMember,
  unblockMember,
  reportCommunityItem,
} from '../../community/actions';
import PresenceHeartbeat from '../../../components/presence-heartbeat';
import { isCommunityUuid } from '../../../lib/community-security';

type Params = Promise<{ id: string }>;
type OwnedItem = {
  product_id: string;
  product_type: string;
  title: string;
  metadata?: CosmeticMetadata;
  is_equipped: boolean;
};

const profileNotices: Record<string, { text: string; tone: 'ok' | 'error' }> = {
  friend_sent: { text: 'Đã gửi lời mời kết bạn.', tone: 'ok' },
  friend_accepted: { text: 'Hai bạn đã trở thành bạn bè.', tone: 'ok' },
  friend_rejected: { text: 'Đã từ chối lời mời kết bạn.', tone: 'ok' },
  friend_failed: { text: 'Không thể cập nhật trạng thái kết bạn.', tone: 'error' },
  unfriended: { text: 'Đã cập nhật kết nối bạn bè.', tone: 'ok' },
  unfriend_failed: { text: 'Không thể hủy kết nối bạn bè.', tone: 'error' },
  reported: { text: 'Đã gửi báo cáo tới quản trị viên.', tone: 'ok' },
  report_failed: { text: 'Không thể gửi báo cáo.', tone: 'error' },
};

export default async function MemberProfile({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<WallQuery>;
}) {
  const { id } = await params;
  if (!isCommunityUuid(id)) notFound();
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const own = user.id === id;
  let profile: any = null;
  let profileError: any = null;
  let friendState = 'none';

  if (own) {
    const [{ data, error: ownErr }, { data: items }] = await Promise.all([
      client
        .from('dx_profiles')
        .select(
          'user_id,display_name,quote,bio,avatar_path,cover_path,equipped_frame_product_id,equipped_theme_product_id,equipped_badge_product_id',
        )
        .eq('user_id', id)
        .maybeSingle(),
      client.rpc('dx_store_my_items'),
    ]);
    profileError = ownErr;
    if (data) {
      const owned = (Array.isArray(items) ? items : []) as OwnedItem[];
      const findEquipped = (productId: string | null, type: string) =>
        owned.find((i) => i.product_id === productId && i.product_type === type && i.is_equipped);
      const frameItem = findEquipped(data.equipped_frame_product_id, 'profile_frame');
      const themeItem = findEquipped(data.equipped_theme_product_id, 'profile_theme');
      const badgeItem = findEquipped(data.equipped_badge_product_id, 'badge');
      profile = {
        ...data,
        equipped_frame_title: frameItem?.title ?? null,
        equipped_frame_metadata: frameItem?.metadata ?? null,
        equipped_theme_title: themeItem?.title ?? null,
        equipped_theme_metadata: themeItem?.metadata ?? null,
        equipped_badge_title: badgeItem?.title ?? null,
        equipped_badge_metadata: badgeItem?.metadata ?? null,
      };
    }
  } else {
    const [res, stateRes] = await Promise.all([
      client.rpc('dx_get_member_profile', { p_user_id: id }),
      client.rpc('dx_get_friendship_state', { p_other_user: id }),
    ]);
    profileError = res.error;
    profile = Array.isArray(res.data) ? res.data[0] : null;
    friendState = typeof stateRes.data === 'string' ? stateRes.data : (profile?.friend_status ?? 'none');
  }

  if (!own && friendState === 'blocked') {
    const blockedRes = await client.rpc('dx_list_blocked_users');
    const blockedRows = Array.isArray(blockedRes.data) ? blockedRes.data : [];
    const blockedByMe = blockedRows.find((b: any) => b.user_id === id);

    return (
      <main>
        <PresenceHeartbeat />
        <SubNav
          label="Điều hướng hồ sơ"
          breadcrumbs={[{ href: '/community', label: 'Cộng đồng' }, { label: 'Hồ sơ bị giới hạn' }]}
          items={[
            { href: '/community', label: '← Cộng đồng' },
            { href: '/notifications', label: 'Thông báo' },
            { href: '/account', label: 'Tài khoản' },
          ]}
        />
        <section className="panel member-profile" style={{ padding: 24, display: 'grid', gap: 14 }}>
          <p className="eyebrow">东川 · RIÊNG TƯ</p>
          <h1>{blockedByMe ? blockedByMe.display_name : 'Hồ sơ không khả dụng'}</h1>
          <p role="status" className="dx-status-banner is-info">
            {blockedByMe
              ? 'Bạn đang chặn thành viên này. Bỏ chặn nếu muốn xem lại hồ sơ và tương tác.'
              : 'Hồ sơ này hiện không khả dụng do trạng thái chặn giữa hai tài khoản.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <Link className="button-subtle" href="/community">
              ← Quay lại Cộng đồng
            </Link>
            <Link className="button-subtle" href="/notifications">
              Thông báo
            </Link>
            {blockedByMe && (
              <details className="dx-inline-confirm">
                <summary className="button-subtle">Bỏ chặn</summary>
                <form action={unblockMember}>
                  <input type="hidden" name="user_id" value={id} />
                  <SubmitButton className="button-subtle" pendingText="Đang xử lý…">
                    Xác nhận bỏ chặn
                  </SubmitButton>
                </form>
              </details>
            )}
          </div>
        </section>
      </main>
    );
  }

  if (profileError) {
    return (
      <main>
        <PresenceHeartbeat />
        <SubNav
          label="Điều hướng hồ sơ"
          breadcrumbs={[{ href: '/community', label: 'Cộng đồng' }, { label: 'Hồ sơ thành viên' }]}
          items={[
            { href: '/community', label: '← Cộng đồng' },
            { href: '/notifications', label: 'Thông báo' },
            { href: '/account', label: 'Tài khoản' },
          ]}
        />
        <section className="panel member-profile" style={{ padding: 24, display: 'grid', gap: 14 }}>
          <p className="eyebrow">东川 · HỒ SƠ</p>
          <h1>Không thể tải hồ sơ</h1>
          <p role="alert" className="dx-status-banner is-error">
            Đã xảy ra lỗi khi tải hồ sơ thành viên. Vui lòng thử lại.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link className="button-subtle" href={`/members/${id}`}>
              Thử lại
            </Link>
            <Link className="button-subtle" href="/community">
              ← Quay lại Cộng đồng
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (!profile) notFound();

  const query = await searchParams;
  const avatar = profile.avatar_path
    ? client.storage.from('dx-member-media').getPublicUrl(profile.avatar_path).data.publicUrl
    : null;
  const cover = profile.cover_path
    ? client.storage.from('dx-member-media').getPublicUrl(profile.cover_path).data.publicUrl
    : null;
  const online =
    own || (profile.last_seen_at && Date.now() - new Date(profile.last_seen_at).getTime() < 120000);
  const returnTo = '/members/' + id;
  const notice =
    query.status && Object.hasOwn(profileNotices, query.status)
      ? profileNotices[query.status]
      : null;

  const frameMeta = (profile.equipped_frame_metadata ?? null) as CosmeticMetadata;
  const themeMeta = (profile.equipped_theme_metadata ?? null) as CosmeticMetadata;
  const badgeMeta = (profile.equipped_badge_metadata ?? null) as CosmeticMetadata;
  const themeArt = artwork({title:'',product_type:'profile_theme',metadata:themeMeta});
  const frameStyle = cosmeticAccentStyle(frameMeta);
  const themeStyle = cosmeticAccentStyle(themeMeta);
  const badgeStyle = cosmeticAccentStyle(badgeMeta);
  const avatarFallback = [...(profile.display_name?.trim() || '梨')][0]?.toLocaleUpperCase('vi') || '梨';

  return (
    <main>
      <PresenceHeartbeat />
      <SubNav
        label="Điều hướng hồ sơ"
        breadcrumbs={[{ href: '/community', label: 'Cộng đồng' }, { label: profile.display_name }]}
        items={[
          { href: '/community', label: '← Cộng đồng' },
          { href: '/notifications', label: 'Thông báo' },
          { href: '/account', label: 'Tài khoản' },
        ]}
      />
      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`dx-status-banner ${notice.tone === 'error' ? 'is-error' : 'is-ok'}`}
        >
          {notice.text}
        </p>
      )}
      <section
        className={`member-profile panel dx-profile-editorial${profile.equipped_theme_title ? ' profile-theme-card' : ''}`}
        style={themeStyle}
      >
        <ProfileCover coverUrl={cover} />
        {profile.equipped_theme_title && themeArt &&
          <img className="worn-landscape" alt="" width={800} height={200} src={artUrl('profile_theme',themeArt)!}/>}
        <div className="member-profile-head"  style={frameStyle}>
          {profile.equipped_frame_title ?
            <Artwork item={{title:profile.equipped_frame_title,product_type:'profile_frame',metadata:frameMeta}}
              viewer={{name:profile.display_name,avatar}}/> :
          <AvatarImage
            src={avatar}
            alt={profile.display_name}
            fallbackText={avatarFallback}
            className={`member-profile-avatar${profile.equipped_frame_title ? ' profile-frame-ring' : ''}`}
            fallbackClassName={`member-profile-avatar fallback-avatar${profile.equipped_frame_title ? ' profile-frame-ring' : ''}`}
            width={92}
            height={92}
            eager
          />}
          <div>
            <h1>{profile.display_name}</h1>
            <p>{online ? 'Đang hoạt động' : 'Thành viên Đông Xuyên'}</p>
          </div>
          <Link className="button-subtle" href="/notifications" style={{ marginLeft: 'auto' }}>
            Thông báo
          </Link>
        </div>
        {(profile.equipped_frame_title || profile.equipped_theme_title || profile.equipped_badge_title) && (
          <div className="profile-cosmetics">
            {profile.equipped_frame_title && (
              <span className="profile-cosmetic" style={frameStyle}>
                {cosmeticGlyph(frameMeta, 'profile_frame')} {cosmeticTypeLabel('profile_frame')} ·{' '}
                {profile.equipped_frame_title}
              </span>
            )}
            {profile.equipped_theme_title && (
              <span className="profile-cosmetic" style={themeStyle}>
                {cosmeticGlyph(themeMeta, 'profile_theme')} Chủ đề · {profile.equipped_theme_title}
              </span>
            )}
            {profile.equipped_badge_title && (
              <span
                className="profile-cosmetic"
                aria-label="Huy hiệu đang trang bị"
                style={badgeStyle}
              >
                <Artwork item={{title:profile.equipped_badge_title,product_type:'badge',metadata:badgeMeta}}/> {cosmeticTypeLabel('badge')} ·{' '}
                {profile.equipped_badge_title}
              </span>
            )}
          </div>
        )}
        <div className="dx-profile-story">
          {profile.quote && <blockquote>{profile.quote}</blockquote>}
          {profile.bio && <p className="member-bio">{profile.bio}</p>}
        </div>
        {own ? (
          <Link className="dx-profile-edit" href="/account">
            Chỉnh sửa hồ sơ →
          </Link>
        ) : (
          <>
            <div className="member-profile-actions">
              <form action={startDirect}>
                <input type="hidden" name="user_id" value={profile.user_id} />
                <SubmitButton pendingText="Đang mở…">Nhắn tin</SubmitButton>
              </form>
              {(friendState === 'none' || friendState === 'rejected') && (
                <form action={sendFriendRequest}>
                  <input type="hidden" name="user_id" value={profile.user_id} />
                  <input type="hidden" name="return_to" value={returnTo} />
                  <SubmitButton className="button-subtle" pendingText="Đang gửi…">
                    Kết bạn
                  </SubmitButton>
                </form>
              )}
              {friendState === 'outgoing' && (
                <>
                  <span className="revision-tag">Đã gửi lời mời</span>
                  <form action={removeFriend}>
                    <input type="hidden" name="user_id" value={profile.user_id} />
                    <input type="hidden" name="return_to" value={returnTo} />
                    <SubmitButton className="button-subtle" pendingText="Đang hủy…">
                      Hủy lời mời
                    </SubmitButton>
                  </form>
                </>
              )}
              {friendState === 'incoming' && (
                <>
                  <form action={respondFriendRequest}>
                    <input type="hidden" name="user_id" value={profile.user_id} />
                    <input type="hidden" name="accept" value="true" />
                    <input type="hidden" name="return_to" value={returnTo} />
                    <SubmitButton pendingText="Đang xử lý…">Chấp nhận</SubmitButton>
                  </form>
                  <form action={respondFriendRequest}>
                    <input type="hidden" name="user_id" value={profile.user_id} />
                    <input type="hidden" name="accept" value="false" />
                    <input type="hidden" name="return_to" value={returnTo} />
                    <SubmitButton className="button-subtle" pendingText="Đang xử lý…">
                      Từ chối
                    </SubmitButton>
                  </form>
                </>
              )}
              {friendState === 'accepted' && (
                <>
                  <span className="revision-tag">Đã là bạn bè</span>
                  <Link className="button-subtle" href={'/store/wallet?to=' + profile.user_id}>
                    Tặng Coin
                  </Link>
                  <details className="dx-inline-confirm">
                    <summary className="button-subtle">Hủy kết bạn</summary>
                    <form action={removeFriend}>
                      <input type="hidden" name="user_id" value={profile.user_id} />
                      <input type="hidden" name="return_to" value={returnTo} />
                      <SubmitButton className="button-subtle" pendingText="Đang hủy…">
                        Xác nhận hủy kết bạn
                      </SubmitButton>
                    </form>
                  </details>
                </>
              )}
              <details className="dx-inline-confirm">
                <summary className="button-subtle">Chặn</summary>
                <form action={blockMember}>
                  <input type="hidden" name="user_id" value={profile.user_id} />
                  <SubmitButton className="button-subtle" pendingText="Đang chặn…">
                    Xác nhận chặn thành viên
                  </SubmitButton>
                </form>
              </details>
            </div>
            <details className="profile-report">
              <summary>Báo cáo thành viên</summary>
              <form action={reportCommunityItem} className="community-form">
                <input type="hidden" name="target_type" value="user" />
                <input type="hidden" name="target_id" value={profile.user_id} />
                <input type="hidden" name="return_to" value={returnTo} />
                <label>
                  Lý do
                  <select name="reason">
                    <option>Spam</option>
                    <option>Quấy rối</option>
                    <option>Giả mạo</option>
                    <option>Nội dung không phù hợp</option>
                    <option>Khác</option>
                  </select>
                </label>
                <label>
                  Chi tiết
                  <textarea name="details" maxLength={1000} />
                </label>
                <SubmitButton pendingText="Đang gửi…">Gửi báo cáo</SubmitButton>
              </form>
            </details>
          </>
        )}
      </section>
      <ProfileWall owner={id} viewer={user.id} name={profile.display_name} query={query} />
    </main>
  );
}
