import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAndExtractActvnEmail,
  translateFirebaseAuthError,
  getPendingRegistrationKey,
  normalizeStudentCode,
  computeImagesExpireAt,
  canAdminToggleRole,
  calculateApprovedPointsForSemester,
  parseAttendanceSheetRows,
} from './logic';
import { EventDoc, ParticipationDoc } from '../types/models';

test('validateAndExtractActvnEmail enforces @actvn.edu.vn with exact Vietnamese message and uppercases studentCode', () => {
  const valid = validateAndExtractActvnEmail('ct110159@actvn.edu.vn');
  assert.equal(valid.isValid, true);
  assert.equal(valid.studentCode, 'CT110159');
  assert.equal(valid.normalizedEmail, 'ct110159@actvn.edu.vn');

  const invalidDomain = validateAndExtractActvnEmail('ct110159@gmail.com');
  assert.equal(invalidDomain.isValid, false);
  assert.equal(invalidDomain.studentCode, null);
  assert.equal(
    invalidDomain.errorMessage,
    'Vui lòng sử dụng email do Học viện cấp (@actvn.edu.vn)'
  );
});

test('translateFirebaseAuthError translates common Firebase Auth error codes to Vietnamese', () => {
  assert.ok(
    translateFirebaseAuthError({ code: 'auth/wrong-password' }).includes('mật khẩu không chính xác')
  );
  assert.ok(
    translateFirebaseAuthError({ code: 'auth/email-already-in-use' }).includes('Quên mật khẩu')
  );
  assert.ok(
    translateFirebaseAuthError({ code: 'auth/weak-password' }).includes('ít nhất 6 ký tự')
  );
  assert.ok(
    translateFirebaseAuthError({ code: 'auth/too-many-requests' }).includes('quá nhiều yêu cầu')
  );
  assert.equal(
    getPendingRegistrationKey('CT110159@actvn.edu.vn'),
    'actvn_pending_reg_ct110159@actvn.edu.vn'
  );
});

test('normalizeStudentCode trims whitespace and converts to UPPERCASE', () => {
  assert.equal(normalizeStudentCode('  ct 110 159 '), 'CT110159');
  assert.equal(normalizeStudentCode('at190201'), 'AT190201');
});

test('computeImagesExpireAt adds exactly 7 days to finalizedAt', () => {
  const finalized = new Date('2026-11-01T10:00:00.000Z');
  const expireAt = computeImagesExpireAt(finalized);
  assert.equal(expireAt.toISOString(), '2026-11-08T10:00:00.000Z');
});

test('canAdminToggleRole blocks self-demotion and allows promoting other accounts', () => {
  const selfCheck = canAdminToggleRole('CT110001', 'ct110001');
  assert.equal(selfCheck.allowed, false);
  assert.ok(selfCheck.reason?.includes('chính mình'));

  const otherCheck = canAdminToggleRole('CT110001', 'CT110159');
  assert.equal(otherCheck.allowed, true);
  assert.equal(otherCheck.reason, null);
});

test('calculateApprovedPointsForSemester sums points only for status == approved in selected semester', () => {
  const eventsById: Record<string, EventDoc> = {
    evt1: {
      id: 'evt1',
      title: 'Hội thảo An toàn thông tin',
      semesterId: 'sem1',
      eventDate: new Date(),
      points: 10,
      description: '',
      status: 'finalized',
      isCheckInOpen: false,
      isCheckOutOpen: false,
      finalizedAt: null,
      imagesExpireAt: null,
      imagesPurgedAt: null,
      createdAt: null,
    },
    evt2: {
      id: 'evt2',
      title: 'Ngày hội Hiến máu',
      semesterId: 'sem1',
      eventDate: new Date(),
      points: 15,
      description: '',
      status: 'finalized',
      isCheckInOpen: false,
      isCheckOutOpen: false,
      finalizedAt: null,
      imagesExpireAt: null,
      imagesPurgedAt: null,
      createdAt: null,
    },
  };

  const participations: ParticipationDoc[] = [
    {
      id: 'evt1_CT110159',
      eventId: 'evt1',
      semesterId: 'sem1',
      studentCode: 'CT110159',
      fullName: 'Nguyễn Văn A',
      className: 'CT7A',
      note: '',
      source: 'excel_import',
      status: 'approved',
      checkInPhotoPath: null,
      checkInAt: null,
      checkOutPhotoPath: null,
      checkOutAt: null,
      reviewedBy: 'CT110001',
      reviewedAt: null,
    },
    {
      id: 'evt2_CT110159',
      eventId: 'evt2',
      semesterId: 'sem1',
      studentCode: 'CT110159',
      fullName: 'Nguyễn Văn A',
      className: 'CT7A',
      note: '',
      source: 'web_checkin',
      status: 'pending_review',
      checkInPhotoPath: null,
      checkInAt: null,
      checkOutPhotoPath: null,
      checkOutAt: null,
      reviewedBy: null,
      reviewedAt: null,
    },
  ];

  assert.equal(calculateApprovedPointsForSemester(participations, eventsById, 'sem1'), 10);
});

test('parseAttendanceSheetRows skips top title/blank rows and parses 6 required columns accurately', () => {
  const sampleSheet: unknown[][] = [
    ['DANH SÁCH SINH VIÊN THAM GIA HỘI THẢO AN TOÀN THÔNG TIN 2026'],
    [],
    ['Ngày tổ chức: 15/10/2026'],
    [],
    ['STT', 'Mã sinh viên', 'Họ và tên', 'Lớp', 'Có mặt', 'Ghi chú'],
    [1, ' ct110159 ', 'Nguyễn Văn An', 'ct7a', 'x', 'Ban tổ chức'],
    [2, 'AT190202', 'Trần Thị Bình', 'AT19B', 'X', ''],
    [3, 'DT060111', 'Lê Hoàng Nam', 'DT6A', '', 'Vắng có phép'],
    [4, '', 'Phạm Văn Lỗi', 'CT7B', 'X', 'Thiếu mã SV'],
    [5, 'CT110159', 'Nguyễn Văn An (Trùng)', 'CT7A', 'X', 'Dòng trùng'],
  ];

  const result = parseAttendanceSheetRows(sampleSheet);
  assert.equal(result.fatalError, null);
  assert.equal(result.headerRowIndex, 5);
  assert.equal(
    result.detectedEventTitle,
    'DANH SÁCH SINH VIÊN THAM GIA HỘI THẢO AN TOÀN THÔNG TIN 2026'
  );
  assert.equal(result.rows.length, 5);
  assert.equal(result.validAttendedCount, 2);
  assert.equal(result.skippedAbsentCount, 1);
  assert.equal(result.errorCount, 2);
  assert.equal(result.duplicateCount, 1);
});
