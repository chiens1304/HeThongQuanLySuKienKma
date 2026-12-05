import { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'admin';

export type EventStatus = 'upcoming' | 'ongoing' | 'reviewing' | 'finalized';

export type ParticipationSource = 'excel_import' | 'manual' | 'web_checkin';

export type ParticipationStatus = 'registered' | 'pending_review' | 'approved' | 'rejected';

/**
 * 1. semesters/{semesterId}
 */
export interface SemesterDoc {
  id: string;
  name: string;
  isCurrent: boolean;
  createdAt: Timestamp | Date | null;
}

/**
 * 2. users/{studentCode} (Document ID là studentCode viết hoa)
 */
export interface UserDoc {
  studentCode: string;
  uid: string | null;
  email: string;
  fullName: string;
  className: string;
  role: UserRole;
  promotedBy: string | null;
  updatedAt: Timestamp | Date | null;
}

/**
 * 3. events/{eventId}
 */
export interface EventDoc {
  id: string;
  title: string;
  semesterId: string;
  eventDate: Timestamp | Date;
  points: number;
  description: string;
  status: EventStatus;
  isCheckInOpen: boolean;
  isCheckOutOpen: boolean;
  finalizedAt: Timestamp | Date | null;
  imagesExpireAt: Timestamp | Date | null;
  imagesPurgedAt: Timestamp | Date | null;
  createdAt: Timestamp | Date | null;
}

/**
 * 4. participations/{eventId}_{studentCode}
 */
export interface ParticipationDoc {
  id: string; // `${eventId}_${studentCode}`
  eventId: string;
  semesterId: string;
  studentCode: string;
  fullName: string;
  className: string;
  note: string;
  source: ParticipationSource;
  status: ParticipationStatus;
  checkInPhotoPath: string | null;
  checkInAt: Timestamp | Date | null;
  checkOutPhotoPath: string | null;
  checkOutAt: Timestamp | Date | null;
  reviewedBy: string | null;
  reviewedAt: Timestamp | Date | null;
}

/**
 * Dữ liệu dòng đọc từ file Excel khi Import (Preview trước khi lưu)
 */
export interface ExcelParsedRow {
  rowIndex: number; // Số dòng thực tế trên file Excel (1-indexed)
  stt: string;
  rawStudentCode: string;
  studentCode: string;
  fullName: string;
  className: string;
  rawAttended: string;
  isAttended: boolean; // Có mặt == 'X' (không phân biệt hoa/thường)
  note: string;
  isValid: boolean;
  isDuplicate: boolean;
  errorReason: string | null;
}

export interface ExcelParseResult {
  headerRowIndex: number | null;
  detectedEventTitle: string | null;
  rows: ExcelParsedRow[];
  validAttendedCount: number;
  skippedAbsentCount: number;
  errorCount: number;
  duplicateCount: number;
  fatalError: string | null;
}
