import {
  AppealDoc,
  AppealStatus,
  EventDoc,
  ParticipationDoc,
  SemesterDoc,
  UserDoc,
} from '../types/models';
import { isValidStudentCodeFormat, normalizeStudentCode } from './logic';

export const STUDENT_PROFILE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 phút
export const SEMESTERS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 phút
export const FINALIZED_EVENTS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 phút

const PROFILE_CACHE_PREFIX = 'actvn_quota_profile_v1_';
const SEMESTERS_CACHE_KEY = 'actvn_quota_semesters_v1';
const FINALIZED_EVENTS_CACHE_PREFIX = 'actvn_quota_finalized_events_v1_';

interface CacheEnvelope<T> {
  cachedAt: number;
  expiresAt: number;
  data: T;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}

function getDefaultSessionStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Trình duyệt chặn sessionStorage trong iframe/private mode
  }
  return null;
}

function serializeTimestampLike(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString();
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    const d = (val as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function reviveDate(val: unknown): Date | null {
  if (!val || typeof val !== 'string') return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function safeReadEnvelope<T>(
  key: string,
  nowMs: number,
  storage: StorageLike | null
): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= nowMs) {
      storage.removeItem(key);
      return null;
    }
    return parsed.data;
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      // ignore
    }
    return null;
  }
}

function safeWriteEnvelope<T>(
  key: string,
  data: T,
  ttlMs: number,
  nowMs: number,
  storage: StorageLike | null
): void {
  if (!storage) return;
  try {
    const envelope: CacheEnvelope<T> = {
      cachedAt: nowMs,
      expiresAt: nowMs + ttlMs,
      data,
    };
    storage.setItem(key, JSON.stringify(envelope));
  } catch {
    // Bỏ qua lỗi QuotaExceeded của sessionStorage
  }
}

/**
 * Lưu đệm hồ sơ cá nhân users/{studentCode} vào sessionStorage (TTL mặc định 10 phút)
 * để khi sinh viên nhấn F5 không gọi lặp lại getDoc(users/{studentCode}).
 */
export function writeCachedStudentProfile(
  user: UserDoc,
  nowMs: number = Date.now(),
  storage: StorageLike | null = getDefaultSessionStorage(),
  ttlMs: number = STUDENT_PROFILE_CACHE_TTL_MS
): void {
  const code = normalizeStudentCode(user.studentCode);
  if (!code) return;
  const serializable = {
    studentCode: code,
    uid: user.uid,
    email: user.email,
    fullName: user.fullName,
    className: user.className,
    role: user.role,
    promotedBy: user.promotedBy,
    updatedAt: serializeTimestampLike(user.updatedAt),
  };
  safeWriteEnvelope(`${PROFILE_CACHE_PREFIX}${code}`, serializable, ttlMs, nowMs, storage);
}

export function readCachedStudentProfile(
  studentCode: string,
  expectedUid: string,
  nowMs: number = Date.now(),
  storage: StorageLike | null = getDefaultSessionStorage()
): UserDoc | null {
  const code = normalizeStudentCode(studentCode);
  if (!code || !expectedUid) return null;
  const cached = safeReadEnvelope<{
    studentCode: string;
    uid: string | null;
    email: string;
    fullName: string;
    className: string;
    role: 'student' | 'admin';
    promotedBy: string | null;
    updatedAt: string | null;
  }>(`${PROFILE_CACHE_PREFIX}${code}`, nowMs, storage);
  if (!cached) return null;
  if (cached.studentCode !== code || cached.uid !== expectedUid) {
    return null;
  }
  return {
    ...cached,
    updatedAt: reviveDate(cached.updatedAt),
  };
}

export function clearCachedStudentProfile(
  studentCode?: string,
  storage: StorageLike | null = getDefaultSessionStorage()
): void {
  if (!storage) return;
  try {
    if (studentCode) {
      const code = normalizeStudentCode(studentCode);
      if (code) {
        storage.removeItem(`${PROFILE_CACHE_PREFIX}${code}`);
      }
      return;
    }
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(PROFILE_CACHE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => storage.removeItem(k));
    }
  } catch {
    // ignore
  }
}

/**
 * Lưu đệm danh sách Học kỳ (semesters) vào sessionStorage (TTL 5 phút)
 */
export function writeCachedSemesters(
  semesters: SemesterDoc[],
  nowMs: number = Date.now(),
  storage: StorageLike | null = getDefaultSessionStorage(),
  ttlMs: number = SEMESTERS_CACHE_TTL_MS
): void {
  const serializable = semesters.map((s) => ({
    id: s.id,
    name: s.name,
    isCurrent: Boolean(s.isCurrent),
    createdAt: serializeTimestampLike(s.createdAt),
  }));
  safeWriteEnvelope(SEMESTERS_CACHE_KEY, serializable, ttlMs, nowMs, storage);
}

export function readCachedSemesters(
  nowMs: number = Date.now(),
  storage: StorageLike | null = getDefaultSessionStorage()
): SemesterDoc[] | null {
  const cached = safeReadEnvelope<
    Array<{ id: string; name: string; isCurrent: boolean; createdAt: string | null }>
  >(SEMESTERS_CACHE_KEY, nowMs, storage);
  if (!cached) return null;
  return cached.map((s) => ({
    ...s,
    createdAt: reviveDate(s.createdAt),
  }));
}

export function clearCachedSemesters(
  storage: StorageLike | null = getDefaultSessionStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(SEMESTERS_CACHE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Lưu đệm riêng các sự kiện ĐÃ CHỐT (status === 'finalized') của 1 học kỳ trong sessionStorage.
 * Tuyệt đối KHÔNG lưu đệm sự kiện đang hoạt động (upcoming / ongoing / reviewing) vào sessionStorage
 * để đảm bảo sinh viên luôn thấy ngay trạng thái mở/đóng cổng Check-in/Check-out mới nhất.
 */
export function writeCachedFinalizedEvents(
  semesterId: string,
  events: EventDoc[],
  nowMs: number = Date.now(),
  storage: StorageLike | null = getDefaultSessionStorage(),
  ttlMs: number = FINALIZED_EVENTS_CACHE_TTL_MS
): void {
  const cleanSemesterId = semesterId.trim();
  if (!cleanSemesterId) return;
  const finalizedOnly = events
    .filter((e) => e.semesterId === cleanSemesterId && e.status === 'finalized')
    .map((e) => ({
      ...e,
      eventDate: serializeTimestampLike(e.eventDate),
      registrationStartAt: serializeTimestampLike(e.registrationStartAt),
      registrationEndAt: serializeTimestampLike(e.registrationEndAt),
      checkInStartAt: serializeTimestampLike(e.checkInStartAt),
      checkInEndAt: serializeTimestampLike(e.checkInEndAt),
      checkOutStartAt: serializeTimestampLike(e.checkOutStartAt),
      checkOutEndAt: serializeTimestampLike(e.checkOutEndAt),
      finalizedAt: serializeTimestampLike(e.finalizedAt),
      imagesExpireAt: serializeTimestampLike(e.imagesExpireAt),
      imagesPurgedAt: serializeTimestampLike(e.imagesPurgedAt),
      createdAt: serializeTimestampLike(e.createdAt),
    }));
  safeWriteEnvelope(
    `${FINALIZED_EVENTS_CACHE_PREFIX}${cleanSemesterId}`,
    finalizedOnly,
    ttlMs,
    nowMs,
    storage
  );
}

export function readCachedFinalizedEvents(
  semesterId: string,
  nowMs: number = Date.now(),
  storage: StorageLike | null = getDefaultSessionStorage()
): EventDoc[] | null {
  const cleanSemesterId = semesterId.trim();
  if (!cleanSemesterId) return null;
  const cached = safeReadEnvelope<Array<Record<string, unknown>>>(
    `${FINALIZED_EVENTS_CACHE_PREFIX}${cleanSemesterId}`,
    nowMs,
    storage
  );
  if (!cached) return null;
  return cached
    .filter((item) => item.status === 'finalized')
    .map((item) => ({
      ...(item as unknown as EventDoc),
      eventDate: reviveDate(item.eventDate) || new Date(0),
      registrationStartAt: reviveDate(item.registrationStartAt),
      registrationEndAt: reviveDate(item.registrationEndAt),
      checkInStartAt: reviveDate(item.checkInStartAt),
      checkInEndAt: reviveDate(item.checkInEndAt),
      checkOutStartAt: reviveDate(item.checkOutStartAt),
      checkOutEndAt: reviveDate(item.checkOutEndAt),
      finalizedAt: reviveDate(item.finalizedAt),
      imagesExpireAt: reviveDate(item.imagesExpireAt),
      imagesPurgedAt: reviveDate(item.imagesPurgedAt),
      createdAt: reviveDate(item.createdAt),
    }));
}

export function clearCachedFinalizedEvents(
  semesterId?: string,
  storage: StorageLike | null = getDefaultSessionStorage()
): void {
  if (!storage) return;
  try {
    if (semesterId) {
      storage.removeItem(`${FINALIZED_EVENTS_CACHE_PREFIX}${semesterId.trim()}`);
      return;
    }
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(FINALIZED_EVENTS_CACHE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => storage.removeItem(k));
    }
  } catch {
    // ignore
  }
}

/**
 * Hợp nhất danh sách sự kiện của 1 học kỳ vừa tải vào bộ nhớ RAM hiện có
 * mà không làm mất dữ liệu các học kỳ khác đã tải trước đó.
 */
export function mergeEventsForSemester(
  existingEvents: EventDoc[],
  semesterId: string,
  fetchedEvents: EventDoc[]
): EventDoc[] {
  const fetchedIds = new Set(fetchedEvents.map((e) => e.id));
  const preserved = existingEvents.filter(
    (e) => e.semesterId !== semesterId && !fetchedIds.has(e.id)
  );
  return [...fetchedEvents, ...preserved];
}

export function upsertEventInList(existingEvents: EventDoc[], eventDoc: EventDoc): EventDoc[] {
  const exists = existingEvents.some((e) => e.id === eventDoc.id);
  if (!exists) {
    return [eventDoc, ...existingEvents];
  }
  return existingEvents.map((e) => (e.id === eventDoc.id ? eventDoc : e));
}

/**
 * Hợp nhất danh sách participations của đúng 1 eventId vào RAM mà không xóa các sự kiện khác.
 */
export function mergeParticipationsForEvent(
  existingParticipations: ParticipationDoc[],
  eventId: string,
  fetchedForEvent: ParticipationDoc[]
): ParticipationDoc[] {
  const preserved = existingParticipations.filter((p) => p.eventId !== eventId);
  return [...fetchedForEvent, ...preserved];
}

export function upsertParticipationInList(
  existingParticipations: ParticipationDoc[],
  partDoc: ParticipationDoc
): ParticipationDoc[] {
  const exists = existingParticipations.some((p) => p.id === partDoc.id);
  if (!exists) {
    return [partDoc, ...existingParticipations];
  }
  return existingParticipations.map((p) => (p.id === partDoc.id ? partDoc : p));
}

/**
 * Hợp nhất đơn phúc khảo theo trạng thái:
 * - Realtime listener chỉ cập nhật nhóm 'pending'.
 * - Tải lười lịch sử cập nhật nhóm 'approved' hoặc 'rejected' mà không ghi đè lẫn nhau.
 */
export function mergeAppealsByStatus(
  existingAppeals: AppealDoc[],
  status: AppealStatus,
  fetchedForStatus: AppealDoc[],
  mode: 'replace' | 'append' = 'replace'
): AppealDoc[] {
  const fetchedIds = new Set(fetchedForStatus.map((a) => a.id));
  if (mode === 'append') {
    const kept = existingAppeals.filter((a) => !fetchedIds.has(a.id));
    return [...kept, ...fetchedForStatus];
  }
  const otherStatuses = existingAppeals.filter(
    (a) => a.status !== status && !fetchedIds.has(a.id)
  );
  return [...fetchedForStatus, ...otherStatuses];
}

export type UserSearchClassification =
  | { mode: 'empty' }
  | { mode: 'exact_student_code'; studentCode: string }
  | { mode: 'student_code_prefix'; prefix: string }
  | { mode: 'text_query'; query: string };

const EXACT_STUDENT_CODE_REGEX = /^[A-Z]{2,4}\d{5,8}$/;
const STUDENT_CODE_PREFIX_REGEX = /^[A-Z]{2,4}\d{1,4}$/;

/**
 * Phân loại từ khóa tìm kiếm trên trang Sinh viên & Phân quyền:
 * - Khớp đúng định dạng MSSV đầy đủ (VD: DT070123, CT110159) -> đọc đúng 1 document qua getDoc (tốn 1 lượt đọc).
 * - Tiền tố MSSV (VD: DT07, CT11) -> truy vấn range theo documentId() với limit phía server (không cần Composite Index).
 * - Văn bản thường (Họ tên, email...) -> lọc trên tập đang hiển thị hoặc gợi ý nhập MSSV/Lớp.
 */
export function classifyUserSearchInput(rawInput: string): UserSearchClassification {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { mode: 'empty' };
  }
  const normalized = normalizeStudentCode(trimmed);
  if (!/\s/.test(trimmed) && EXACT_STUDENT_CODE_REGEX.test(normalized) && isValidStudentCodeFormat(normalized)) {
    return { mode: 'exact_student_code', studentCode: normalized };
  }
  if (!/\s/.test(trimmed) && STUDENT_CODE_PREFIX_REGEX.test(normalized)) {
    return { mode: 'student_code_prefix', prefix: normalized };
  }
  return { mode: 'text_query', query: trimmed.toLowerCase() };
}
