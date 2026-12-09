/**
 * Các helper thuần cho vòng đời ảnh Cloudinary (tách public_id từ URL, gom danh sách cần xóa, chia batch).
 */

export function isValidActvnPublicId(publicId: unknown): publicId is string {
  if (typeof publicId !== 'string') return false;
  const trimmed = publicId.trim();
  if (!trimmed.startsWith('actvn_events/')) return false;
  if (trimmed.length < 15 || trimmed.length > 500) return false;
  if (trimmed.includes('..') || trimmed.includes('//') || trimmed.includes('\\')) return false;
  return /^actvn_events\/[a-zA-Z0-9_\-/]+$/.test(trimmed);
}

/**
 * Tách Cloudinary public_id (thuộc thư mục actvn_events/...) từ secure_url chuẩn Cloudinary.
 * Hỗ trợ URL có hoặc không có transformation, có hoặc không có version (v123456), có phần mở rộng file (.jpg/.png/.webp).
 */
export function extractCloudinaryPublicIdFromUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname.toLowerCase().endsWith('cloudinary.com')) return null;

    const uploadMarker = '/image/upload/';
    const markerIdx = parsed.pathname.indexOf(uploadMarker);
    if (markerIdx === -1) return null;

    const afterUpload = parsed.pathname.slice(markerIdx + uploadMarker.length);
    const decoded = decodeURIComponent(afterUpload);
    const actvnIdx = decoded.indexOf('actvn_events/');
    if (actvnIdx === -1) return null;

    const relativeWithExt = decoded.slice(actvnIdx).replace(/^\/+/, '');
    const withoutExt = relativeWithExt.replace(/\.[a-zA-Z0-9]{2,5}$/, '');

    return isValidActvnPublicId(withoutExt) ? withoutExt : null;
  } catch {
    return null;
  }
}

/**
 * Gom toàn bộ public_id hợp lệ của đơn phúc khảo từ evidencePhotoPublicIds, evidencePhotoPaths,
 * và tách dự phòng từ evidencePhotoUrls (lọc trùng & lọc giá trị không hợp lệ).
 */
export function collectAppealEvidencePublicIds(appeal: {
  evidencePhotoPublicIds?: string[];
  evidencePhotoPaths?: string[];
  evidencePhotoUrls?: string[];
}): string[] {
  const unique = new Set<string>();

  const candidates = [
    ...(Array.isArray(appeal.evidencePhotoPublicIds) ? appeal.evidencePhotoPublicIds : []),
    ...(Array.isArray(appeal.evidencePhotoPaths) ? appeal.evidencePhotoPaths : []),
  ];

  for (const rawId of candidates) {
    if (isValidActvnPublicId(rawId)) {
      unique.add(rawId.trim());
    }
  }

  if (Array.isArray(appeal.evidencePhotoUrls)) {
    for (const url of appeal.evidencePhotoUrls) {
      const extracted = extractCloudinaryPublicIdFromUrl(url);
      if (extracted) {
        unique.add(extracted);
      }
    }
  }

  return Array.from(unique);
}
