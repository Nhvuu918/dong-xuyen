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
