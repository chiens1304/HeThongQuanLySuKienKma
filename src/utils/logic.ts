import { EventDoc, ExcelParsedRow, ExcelParseResult, ParticipationDoc } from '../types/models';

export const STUDENT_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;
export const ACTVN_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@actvn\.edu\.vn$/i;

/**
 * Kiểm tra email phải kết thúc bằng @actvn.edu.vn và tách phần trước dấu @ chuyển thành IN HOA làm studentCode
 */
export function validateAndExtractActvnEmail(email: string | null | undefined): {
  isValid: boolean;
  studentCode: string | null;
  normalizedEmail: string | null;
  errorMessage: string | null;
} {
  if (!email || typeof email !== 'string' || !email.trim()) {
    return {
      isValid: false,
      studentCode: null,
      normalizedEmail: null,
      errorMessage: 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)',
    };
  }

  const trimmed = email.trim();
  if (!ACTVN_EMAIL_REGEX.test(trimmed)) {
    return {
      isValid: false,
      studentCode: null,
      normalizedEmail: null,
      errorMessage: 'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)',
    };
  }

  const localPart = trimmed.split('@')[0]?.trim().toUpperCase() || '';
  if (!STUDENT_CODE_REGEX.test(localPart)) {
    return {
      isValid: false,
      studentCode: null,
      normalizedEmail: null,
      errorMessage: `Mã định danh "${localPart}" từ email không đúng định dạng quy định.`,
    };
  }

  return {
    isValid: true,
    studentCode: localPart,
    normalizedEmail: trimmed.toLowerCase(),
    errorMessage: null,
  };
}

/**
 * Dịch toàn bộ mã lỗi phổ biến của Firebase Auth sang thông báo tiếng Việt dễ hiểu
 */
export function translateFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const combined = `${code} ${rawMessage}`.toLowerCase();

  if (
    combined.includes('auth/invalid-credential') ||
    combined.includes('auth/wrong-password') ||
    combined.includes('auth/invalid-login-credentials')
  ) {
    return 'Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.';
  }
  if (combined.includes('auth/user-not-found')) {
    return 'Tài khoản email này chưa được đăng ký trên hệ thống. Vui lòng chuyển sang mục Đăng ký tài khoản mới.';
  }
  if (combined.includes('auth/email-already-in-use')) {
    return 'Email này đã được đăng ký trước đó. Nếu bạn chưa từng tạo tài khoản, hãy bấm "Quên mật khẩu?" để lấy lại tài khoản qua hộp thư trường.';
  }
  if (combined.includes('auth/weak-password')) {
    return 'Mật khẩu quá yếu. Vui lòng đặt mật khẩu có ít nhất 6 ký tự.';
  }
  if (combined.includes('auth/invalid-email')) {
    return 'Địa chỉ email không đúng định dạng. Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn).';
  }
  if (combined.includes('auth/too-many-requests')) {
    return 'Bạn đã gửi quá nhiều yêu cầu liên tiếp. Vui lòng đợi vài phút rồi thử lại.';
  }
  if (combined.includes('auth/user-disabled')) {
    return 'Tài khoản này đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên hệ thống.';
  }
  if (combined.includes('auth/requires-recent-login')) {
    return 'Phiên đăng nhập đã cũ. Vui lòng nhập lại mật khẩu hiện tại để xác thực trước khi đổi mật khẩu.';
  }
  if (combined.includes('auth/network-request-failed')) {
    return 'Lỗi kết nối mạng. Vui lòng kiểm tra đường truyền Internet và thử lại.';
  }
  if (combined.includes('auth/operation-not-allowed')) {
    return 'Phương thức đăng nhập Email/Mật khẩu chưa được bật trong mục Authentication trên Firebase Console.';
  }

  return rawMessage || 'Đã xảy ra lỗi xác thực. Vui lòng thử lại.';
}

/**
 * Lưu và đọc tạm thông tin đăng ký { fullName, className } trong localStorage theo khóa gắn với email
 */
export function getPendingRegistrationKey(email: string): string {
  return `actvn_pending_reg_${email.trim().toLowerCase()}`;
}

export function savePendingRegistrationProfile(
  email: string,
  fullName: string,
  className: string
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const key = getPendingRegistrationKey(email);
    window.localStorage.setItem(
      key,
      JSON.stringify({
        fullName: fullName.trim().replace(/\s+/g, ' '),
        className: className.trim().toUpperCase(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingRegistrationProfile(
  email: string
): { fullName: string; className: string } | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const key = getPendingRegistrationKey(email);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { fullName?: string; className?: string };
    if (parsed && parsed.fullName && parsed.className) {
      return {
        fullName: String(parsed.fullName).trim(),
        className: String(parsed.className).trim().toUpperCase(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearPendingRegistrationProfile(email: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(getPendingRegistrationKey(email));
  } catch {
    // Ignore errors
  }
}

/**
 * Chuẩn hóa Mã sinh viên: cắt khoảng trắng thừa, viết IN HOA
 */
export function normalizeStudentCode(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

/**
 * Kiểm tra định dạng Mã sinh viên hợp lệ
 */
export function isValidStudentCodeFormat(code: string): boolean {
  return STUDENT_CODE_REGEX.test(code);
}

/**
 * Tính mốc thời gian hết hạn ảnh minh chứng = finalizedAt + 7 ngày cố định
 */
export function computeImagesExpireAt(finalizedAtDate: Date): Date {
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  return new Date(finalizedAtDate.getTime() + SEVEN_DAYS_MS);
}

/**
 * Kiểm tra quyền thay đổi vai trò Admin (chặn tuyệt đối Admin tự gỡ quyền của chính mình)
 */
export function canAdminToggleRole(
  actorStudentCode: string,
  targetStudentCode: string
): { allowed: boolean; reason: string | null } {
  const actor = normalizeStudentCode(actorStudentCode);
  const target = normalizeStudentCode(targetStudentCode);
  if (!actor || !target) {
    return { allowed: false, reason: 'Thiếu mã định danh tài khoản.' };
  }
  if (actor === target) {
    return {
      allowed: false,
      reason:
        'Bạn không thể tự thu hồi hoặc thay đổi quyền Admin của chính mình để tránh mất quyền quản trị hệ thống.',
    };
  }
  return { allowed: true, reason: null };
}

/**
 * Tính tổng điểm rèn luyện trong học kỳ đang chọn (chỉ cộng các bản ghi status == 'approved')
 */
export function calculateApprovedPointsForSemester(
  participations: ParticipationDoc[],
  eventsById: Record<string, EventDoc>,
  semesterId: string
): number {
  return participations.reduce((sum, p) => {
    if (p.semesterId !== semesterId || p.status !== 'approved') {
      return sum;
    }
    const evt = eventsById[p.eventId];
    const pts = evt ? Number(evt.points) || 0 : 0;
    return sum + pts;
  }, 0);
}

/**
 * Chuyển đổi Timestamp của Firestore hoặc Date hoặc chuỗi sang đối tượng Date
 */
export function toDateObject(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate();
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'seconds' in val &&
    typeof (val as { seconds: number }).seconds === 'number'
  ) {
    return new Date((val as { seconds: number }).seconds * 1000);
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const parsed = new Date(val);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/**
 * Định dạng ngày giờ tiếng Việt (DD/MM/YYYY HH:mm hoặc DD/MM/YYYY)
 */
export function formatDateVN(val: unknown, includeTime = false): string {
  const d = toDateObject(val);
  if (!d) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  if (!includeTime) {
    return `${day}/${month}/${year}`;
  }
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

/**
 * Chuẩn hóa chuỗi tiêu đề cột để so khớp linh hoạt
 */
function normalizeHeaderCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  return String(cell)
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Phân tích mảng 2 chiều đọc từ sheet Excel theo đúng quy tắc thực tế:
 * - Tự động quét qua dòng tiêu đề tên sự kiện phía trên và các dòng trống, định vị đúng dòng tiêu đề cột có chứa "Mã sinh viên".
 * - Đọc chính xác 6 cột: STT, Mã sinh viên, Họ và tên, Lớp, Có mặt, Ghi chú.
 * - Chuẩn hóa Mã sinh viên (cắt khoảng trắng thừa, viết IN HOA).
 * - Chỉ lấy trạng thái approved cho các dòng có cột Có mặt là "X" (không phân biệt hoa/thường); lưu kèm nội dung cột Ghi chú.
 * - Phát hiện dòng lỗi (thiếu mã SV, sai định dạng, thiếu họ tên/lớp) và dòng trùng lặp trong file.
 */
export function parseAttendanceSheetRows(sheetRows: unknown[][]): ExcelParseResult {
  if (!Array.isArray(sheetRows) || sheetRows.length === 0) {
    return {
      headerRowIndex: null,
      detectedEventTitle: null,
      rows: [],
      validAttendedCount: 0,
      skippedAbsentCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      fatalError: 'File Excel trống hoặc không có dữ liệu.',
    };
  }

  let headerRowIdx = -1;
  let detectedTitle: string | null = null;

  for (let r = 0; r < sheetRows.length; r++) {
    const row = sheetRows[r];
    if (!Array.isArray(row)) continue;

    const normalizedCells = row.map(normalizeHeaderCell);
    const hasStudentCodeCol = normalizedCells.some(
      (c) => c === 'mã sinh viên' || c.includes('mã sinh viên') || c === 'masv' || c === 'mã sv'
    );

    if (hasStudentCodeCol) {
      headerRowIdx = r;
      break;
    }

    if (!detectedTitle) {
      const nonEmptyCell = row
        .map((c) => (c !== null && c !== undefined ? String(c).trim() : ''))
        .find((c) => c.length > 0);
      if (nonEmptyCell) {
        detectedTitle = nonEmptyCell;
      }
    }
  }

  if (headerRowIdx === -1) {
    return {
      headerRowIndex: null,
      detectedEventTitle: detectedTitle,
      rows: [],
      validAttendedCount: 0,
      skippedAbsentCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      fatalError:
        'Không tìm thấy dòng tiêu đề cột chứa "Mã sinh viên". Vui lòng kiểm tra file Excel có đủ 6 cột: STT, Mã sinh viên, Họ và tên, Lớp, Có mặt, Ghi chú.',
    };
  }

  const headerRow = sheetRows[headerRowIdx].map(normalizeHeaderCell);

  const findColIdx = (predicates: ((h: string) => boolean)[], fallbackIdx: number): number => {
    for (const pred of predicates) {
      const idx = headerRow.findIndex(pred);
      if (idx !== -1) return idx;
    }
    return fallbackIdx;
  };

  const colStt = findColIdx([(h) => h === 'stt' || h.includes('số thứ tự')], 0);
  const colStudentCode = findColIdx(
    [(h) => h === 'mã sinh viên' || h.includes('mã sinh viên') || h === 'mã sv'],
    1
  );
  const colFullName = findColIdx(
    [(h) => h === 'họ và tên' || h.includes('họ và tên') || h === 'họ tên'],
    2
  );
  const colClassName = findColIdx([(h) => h === 'lớp' || h.includes('lớp')], 3);
  const colAttended = findColIdx([(h) => h === 'có mặt' || h.includes('có mặt')], 4);
  const colNote = findColIdx([(h) => h === 'ghi chú' || h.includes('ghi chú')], 5);

  const parsedRows: ExcelParsedRow[] = [];
  const seenCodes = new Set<string>();

  let validAttendedCount = 0;
  let skippedAbsentCount = 0;
  let errorCount = 0;
  let duplicateCount = 0;

  for (let r = headerRowIdx + 1; r < sheetRows.length; r++) {
    const row = sheetRows[r];
    if (!Array.isArray(row)) continue;

    const rawStt = row[colStt] !== undefined && row[colStt] !== null ? String(row[colStt]).trim() : '';
    const rawCode =
      row[colStudentCode] !== undefined && row[colStudentCode] !== null
        ? String(row[colStudentCode]).trim()
        : '';
    const fullName =
      row[colFullName] !== undefined && row[colFullName] !== null
        ? String(row[colFullName]).trim().replace(/\s+/g, ' ')
        : '';
    const className =
      row[colClassName] !== undefined && row[colClassName] !== null
        ? String(row[colClassName]).trim().toUpperCase()
        : '';
    const rawAttended =
      row[colAttended] !== undefined && row[colAttended] !== null
        ? String(row[colAttended]).trim()
        : '';
    const note =
      row[colNote] !== undefined && row[colNote] !== null ? String(row[colNote]).trim() : '';

    if (!rawStt && !rawCode && !fullName && !className && !rawAttended && !note) {
      continue;
    }

    const normalizedCode = normalizeStudentCode(rawCode);
    const isAttended = rawAttended.toUpperCase() === 'X';

    const errors: string[] = [];
    let isDuplicate = false;

    if (!normalizedCode) {
      errors.push('Thiếu Mã sinh viên');
    } else if (!isValidStudentCodeFormat(normalizedCode)) {
      errors.push('Mã sinh viên sai định dạng (chỉ gồm chữ cái, số, dấu gạch ngang)');
    } else if (seenCodes.has(normalizedCode)) {
      isDuplicate = true;
      errors.push(`Trùng lặp Mã sinh viên "${normalizedCode}" trong cùng file`);
    } else {
      seenCodes.add(normalizedCode);
    }

    if (!fullName) {
      errors.push('Thiếu Họ và tên');
    }

    if (!className) {
      errors.push('Thiếu Lớp');
    }

    if (rawAttended && !isAttended) {
      errors.push(`Cột "Có mặt" có giá trị lạ "${rawAttended}" (chỉ chấp nhận "X" hoặc để trống)`);
    }

    const isValid = errors.length === 0;
    if (isDuplicate) {
      duplicateCount++;
    }
    if (!isValid) {
      errorCount++;
    } else if (isAttended) {
      validAttendedCount++;
    } else {
      skippedAbsentCount++;
    }

    parsedRows.push({
      rowIndex: r + 1,
      stt: rawStt || String(parsedRows.length + 1),
      rawStudentCode: rawCode,
      studentCode: normalizedCode,
      fullName,
      className,
      rawAttended,
      isAttended,
      note,
      isValid,
      isDuplicate,
      errorReason: errors.length > 0 ? errors.join('; ') : null,
    });
  }

  return {
    headerRowIndex: headerRowIdx + 1,
    detectedEventTitle: detectedTitle,
    rows: parsedRows,
    validAttendedCount,
    skippedAbsentCount,
    errorCount,
    duplicateCount,
    fatalError: null,
  };
}
