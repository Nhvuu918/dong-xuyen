import { isOwnedMemberMediaPath } from './runtime-config.ts';

export function profileUploadResult(payload: unknown, userId: string) {
  if (!payload || typeof payload !== 'object') return null;
  const { path, publicUrl } = payload as { path?: unknown; publicUrl?: unknown };
  if (!isOwnedMemberMediaPath(path, userId) || typeof publicUrl !== 'string') return null;
  try {
    const url = new URL(publicUrl);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
        !url.pathname.endsWith('/dx-member-media/' + path)) return null;
    return { path, publicUrl };
  } catch {
    return null;
  }
}

export function uploadFeedback(code: unknown) {
  switch (code) {
    case 'invalid_image':
    case 'image_signature_mismatch':
      return 'Không đọc được ảnh. Hãy dùng ảnh tĩnh JPEG, PNG hoặc WebP, tối đa 32 triệu điểm ảnh và 8.192 px mỗi cạnh. Nếu cần, hãy giảm dung lượng.';
    case 'unauthorized':
    case 'inactive_session': return 'Phiên đã hết hạn. Vui lòng đăng nhập lại.';
    case 'forbidden': return 'Bạn không có quyền tải ảnh tại đây.';
    case 'upload_rate_limited': return 'Bạn đã tải quá nhiều ảnh. Vui lòng thử lại sau.';
    case 'request_too_large':
    case 'invalid_file_size':
    case 'file_or_alt_text_limit': return 'Ảnh hoặc mô tả vượt giới hạn cho phép.';
    case 'asset_registration_failed': return 'Chưa lưu được ảnh vào thư viện. Hãy tải lại danh sách trước khi thử lại.';
    default: return 'Không thể tải ảnh. Vui lòng kiểm tra kết nối và thử lại.';
  }
}
