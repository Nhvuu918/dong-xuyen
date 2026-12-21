import { Artwork } from '../../components/shop/art';
import Link from 'next/link';
import { authClient } from '../../lib/auth';
import { redirect } from 'next/navigation';
import { logout } from '../login/actions';
import { saveProfile } from './actions';
import ProfileMediaPicker from '../../components/profile-media-picker';
import { ClearPrivateStateOnMount, SignOutAllControl } from '../../components/sign-out-all-button';
import { SubNav } from '../../components/sub-nav';
import { SubmitButton } from '../../components/submit-button';
import {
  cosmeticAccentStyle,
  cosmeticGlyph,
  type CosmeticMetadata,
} from '../../components/cosmetic-helpers';

type OwnedItem = {
  product_id: string;
  product_type: string;
  title: string;
  metadata?: CosmeticMetadata;
  is_equipped: boolean;
};

const messages: Record<string, { text: string; tone: 'ok' | 'error' }> = {
  invalid_media: { text: 'Ảnh không thuộc tài khoản của bạn. Vui lòng chọn lại.', tone: 'error' },
  saved: { text: 'Đã lưu hồ sơ.', tone: 'ok' },
  invalid: { text: 'Thông tin chưa hợp lệ.', tone: 'error' },
  save_failed: { text: 'Không thể lưu hồ sơ.', tone: 'error' },
  logout_failed: { text: 'Không thể đăng xuất.', tone: 'error' },
};

export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user || !user.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) {
    return (
      <main>
        {!session.error && session.data === false && <ClearPrivateStateOnMount />}
        <Link href="/">Trang chủ</Link>
        <section className="panel" style={{ maxWidth: 860, marginInline: 'auto' }}>
          <h1>Phiên không khả dụng</h1>
          <p role="alert" className="dx-status-banner is-error">
            Vui lòng đăng xuất và đăng nhập lại.
          </p>
          <form action={logout}>
            <SubmitButton pendingText="Đang đăng xuất…">Đăng xuất</SubmitButton>
          </form>
        </section>
      </main>
    );
  }

  const [{ data: profile, error: profileError }, { data: ownedItems, error: myItemsError }, admin] =
    await Promise.all([
      client
        .from('dx_profiles')
        .select(
          'display_name,quote,bio,avatar_path,cover_path,equipped_frame_product_id,equipped_theme_product_id,equipped_badge_product_id',
        )
        .eq('user_id', user.id)
        .maybeSingle(),
      client.rpc('dx_store_my_items'),
      client.rpc('dx_is_admin'),
    ]);

  const owned = (Array.isArray(ownedItems) ? ownedItems : []) as OwnedItem[];
  const findEquipped = (productId: string | null | undefined, type: string) =>
    owned.find((item) => item.product_id === productId && item.product_type === type && item.is_equipped);

  const equippedFrame = findEquipped(profile?.equipped_frame_product_id, 'profile_frame');
  const equippedTheme = findEquipped(profile?.equipped_theme_product_id, 'profile_theme');
  const equippedBadge = findEquipped(profile?.equipped_badge_product_id, 'badge');

  const avatarUrl = profile?.avatar_path
    ? client.storage.from('dx-member-media').getPublicUrl(profile.avatar_path).data.publicUrl
    : null;
  const coverUrl = profile?.cover_path
    ? client.storage.from('dx-member-media').getPublicUrl(profile.cover_path).data.publicUrl
    : null;
  const { status } = await searchParams;
  const notice = status && Object.hasOwn(messages, status) ? messages[status] : null;

  return (
    <main>
      <SubNav
        label="Điều hướng tài khoản"
        items={[
          { href: '/account', label: 'Tài khoản', active: true },
          { href: `/members/${user.id}`, label: 'Tường nhà' },
          { href: '/community', label: 'Cộng đồng' },
          { href: '/store/orders', label: 'Vật phẩm' },
          { href: '/notifications', label: 'Thông báo' },
        ]}
      />
      <section className="panel" style={{ maxWidth: 860, marginInline: 'auto' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 10,
            alignItems: 'center',
          }}
        >
          <h1>Tài khoản của bạn</h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link className="button-subtle" href={`/members/${user.id}`}>
              Xem hồ sơ
            </Link>
            <Link className="button-subtle" href="/notifications">
              Thông báo
            </Link>
          </div>
        </div>
        <p style={{ overflowWrap: 'anywhere' }}>{user.email}</p>
        {!admin.error && admin.data === true && (
          <p>
            <Link href="/studio">Đông Xuyên Studio</Link>
          </p>
        )}
        {notice && (
          <p
            role={notice.tone === 'error' ? 'alert' : 'status'}
            className={`dx-status-banner ${notice.tone === 'error' ? 'is-error' : 'is-ok'}`}
          >
            {notice.text}
          </p>
        )}
        {profileError ? (
          <p role="alert" className="dx-status-banner is-error">
            Hồ sơ chưa khả dụng.
          </p>
        ) : (
          <>
            <form action={saveProfile} className="auth-form">
              <label>
                Tên hiển thị
                <input name="name" required maxLength={60} defaultValue={profile?.display_name ?? ''} />
              </label>
              <label>
                Quote cá nhân
                <textarea name="quote" maxLength={300} defaultValue={profile?.quote ?? ''} />
              </label>
              <label>
                Giới thiệu
                <textarea name="bio" maxLength={500} defaultValue={profile?.bio ?? ''} />
              </label>
              <ProfileMediaPicker
                userId={user.id}
                initialAvatarPath={profile?.avatar_path ?? null}
                initialCoverPath={profile?.cover_path ?? null}
                initialAvatarUrl={avatarUrl}
                initialCoverUrl={coverUrl}
              />
            </form>
            <section
              aria-label="Vật phẩm hồ sơ"
              className={equippedTheme ? 'profile-theme-card' : undefined}
              style={{
                ...(equippedTheme ? cosmeticAccentStyle(equippedTheme.metadata) : undefined),
                marginTop: 24,
                padding: 16,
                borderRadius: 14,
                border: '1px solid var(--border)',
                display: 'grid',
                gap: 10,
                minWidth: 0,
              }}
            >
              <h2>Trang bị hồ sơ</h2>
              {[equippedTheme,equippedFrame,equippedBadge].map(item=>item &&
                <Artwork key={item.product_id} item={item} viewer={{name:profile?.display_name||'Bạn', avatar:avatarUrl}}/>)}
              {myItemsError ? (
                <p role="alert" className="dx-status-banner is-error">
                  Không tải được danh sách vật phẩm đã trang bị. Vui lòng tải lại trang.
                </p>
              ) : (
                <div className="profile-cosmetics" style={{ margin: 0 }}>
                  <div
                    className="profile-cosmetic"
                    style={equippedFrame ? cosmeticAccentStyle(equippedFrame.metadata) : undefined}
                  >
                    <strong>Khung hồ sơ:</strong>{' '}
                    {equippedFrame ? (
                      <span>
                        {cosmeticGlyph(equippedFrame.metadata, 'profile_frame')} {equippedFrame.title}
                      </span>
                    ) : (
                      <span className="muted">Chưa trang bị</span>
                    )}
                  </div>
                  <div
                    className="profile-cosmetic"
                    style={equippedTheme ? cosmeticAccentStyle(equippedTheme.metadata) : undefined}
                  >
                    <strong>Chủ đề:</strong>{' '}
                    {equippedTheme ? (
                      <span>
                        {cosmeticGlyph(equippedTheme.metadata, 'profile_theme')} {equippedTheme.title}
                      </span>
                    ) : (
                      <span className="muted">Chưa trang bị</span>
                    )}
                  </div>
                  <div
                    className="profile-cosmetic"
                    style={equippedBadge ? cosmeticAccentStyle(equippedBadge.metadata) : undefined}
                  >
                    <strong>Huy hiệu đang dùng:</strong>{' '}
                    {equippedBadge ? (
                      <span>
                        {cosmeticGlyph(equippedBadge.metadata, 'badge')} {equippedBadge.title}
                      </span>
                    ) : (
                      <span className="muted">Bạn chưa trang bị huy hiệu.</span>
                    )}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <Link href="/store/orders">Quản lý kho vật phẩm</Link>
                <Link href={`/members/${user.id}`}>Xem trên hồ sơ công khai →</Link>
              </div>
            </section>
          </>
        )}
        <section
          aria-label="Phiên đăng nhập và bảo mật"
          style={{
            marginTop: 24,
            padding: 16,
            borderRadius: 14,
            border: '1px solid var(--border)',
            display: 'grid',
            gap: 12,
            minWidth: 0,
          }}
        >
          <h2>Phiên đăng nhập</h2>
          <form action={logout}>
            <SubmitButton className="button-subtle" pendingText="Đang đăng xuất…">
              Đăng xuất
            </SubmitButton>
          </form>
          <SignOutAllControl />
        </section>
      </section>
    </main>
  );
}
