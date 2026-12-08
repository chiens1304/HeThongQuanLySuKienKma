import type { IncomingMessage, ServerResponse } from 'node:http';
import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

export const FIRESTORE_DATABASE_ID =
  'ai-studio-actvnqunlskinimr-4a0743d9-29fa-4f1f-a015-7b79c3c85831';

const STUDENT_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;
const ACTVN_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@actvn\.edu\.vn$/i;
const MAX_BATCH_SIZE = 100;
const MAX_BODY_BYTES = 512 * 1024;

export interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
  method?: string;
  headers: IncomingMessage['headers'];
}

export interface VercelLikeResponse extends ServerResponse {
  status?: (code: number) => VercelLikeResponse;
  json?: (payload: unknown) => void;
}

export interface RawImportStudentInput {
  studentCode?: unknown;
  fullName?: unknown;
  className?: unknown;
}

export interface NormalizedImportStudent {
  studentCodeUpper: string;
  prefixLower: string;
  email: string;
  defaultPassword: string;
  fullName: string;
  className: string;
}

export interface ImportAccountErrorItem {
  studentCode: string;
  reason: string;
}

export function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+([^\s]+)$/);
  if (!match || !match[1] || match[1].trim().length < 10) return null;
  return match[1].trim();
}

export function parseServiceAccountJson(raw: string | undefined): ServiceAccount {
  if (!raw || !raw.trim()) {
    throw new Error('Thiếu biến môi trường FIREBASE_SERVICE_ACCOUNT_KEY.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY không phải JSON hợp lệ.');
  }

  const projectId = typeof parsed.project_id === 'string' ? parsed.project_id.trim() : '';
  const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
  const rawPrivateKey = typeof parsed.private_key === 'string' ? parsed.private_key : '';
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n').trim();

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY thiếu project_id, client_email hoặc private_key.');
  }

  return {
    projectId,
    clientEmail,
    privateKey,
  };
}

export function normalizeAndValidateImportStudent(
  input: RawImportStudentInput
): { ok: true; data: NormalizedImportStudent } | { ok: false; error: ImportAccountErrorItem } {
  const rawCode = typeof input?.studentCode === 'string' ? input.studentCode : String(input?.studentCode ?? '');
  const studentCodeUpper = rawCode.trim().toUpperCase();
  const prefixLower = studentCodeUpper.toLowerCase();
  const fullName = String(input?.fullName ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  const className = String(input?.className ?? '')
    .trim()
    .toUpperCase();

  if (!studentCodeUpper || !STUDENT_CODE_REGEX.test(studentCodeUpper)) {
    return {
      ok: false,
      error: {
        studentCode: studentCodeUpper || '(trống)',
        reason: 'Mã sinh viên không hợp lệ.',
      },
    };
  }

  if (prefixLower.length < 6) {
    return {
      ok: false,
      error: {
        studentCode: studentCodeUpper,
        reason: 'Mã sinh viên dưới 6 ký tự (không đủ độ dài mật khẩu).',
      },
    };
  }

  if (!fullName || fullName.length > 120) {
    return {
      ok: false,
      error: {
        studentCode: studentCodeUpper,
        reason: 'Họ và tên không hợp lệ.',
      },
    };
  }

  if (!className || className.length > 50) {
    return {
      ok: false,
      error: {
        studentCode: studentCodeUpper,
        reason: 'Lớp không hợp lệ.',
      },
    };
  }

  return {
    ok: true,
    data: {
      studentCodeUpper,
      prefixLower,
      email: `${prefixLower}@actvn.edu.vn`,
      defaultPassword: prefixLower,
      fullName,
      className,
    },
  };
}

function getFirebaseAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }
  const serviceAccount = parseServiceAccountJson(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
  return initializeApp({
    credential: cert(serviceAccount),
    projectId: serviceAccount.projectId,
  });
}

function sendJson(res: VercelLikeResponse, statusCode: number, body: Record<string, unknown>) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const statusRes = res.status(statusCode);
    if (typeof statusRes.json === 'function') {
      statusRes.json(body);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function parseJsonBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  return new Promise((resolve) => {
    let raw = '';
    let aborted = false;
    req.on('data', (chunk: Buffer | string) => {
      if (aborted) return;
      raw += chunk.toString();
      if (raw.length > MAX_BODY_BYTES) {
        aborted = true;
        req.destroy();
        resolve({});
      }
    });
    req.on('end', () => {
      if (aborted || !raw.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {}
        );
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Chỉ hỗ trợ POST.' });
    return;
  }

  // 1. Đọc Authorization: Bearer <idToken>
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  const idToken = extractBearerToken(authHeader);
  if (!idToken) {
    sendJson(res, 401, { error: 'Thiếu token xác thực.' });
    return;
  }

  // 2. Khởi tạo Firebase Admin SDK & Firestore đúng Database ID
  let adminApp: App;
  try {
    adminApp = getFirebaseAdminApp();
  } catch (err: unknown) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Lỗi cấu hình Firebase Admin SDK.',
    });
    return;
  }

  const adminAuth = getAuth(adminApp);
  const adminDb = getFirestore(adminApp, FIRESTORE_DATABASE_ID);

  // 3. Xác thực ID Token & kiểm tra quyền Admin trên Firestore
  let callerEmail = '';
  let callerCode = '';
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (
      decoded.email_verified !== true ||
      typeof decoded.email !== 'string' ||
      !ACTVN_EMAIL_REGEX.test(decoded.email.trim())
    ) {
      sendJson(res, 403, { error: 'Không có quyền truy cập.' });
      return;
    }

    callerEmail = decoded.email.trim().toLowerCase();
    callerCode = callerEmail.split('@')[0]?.toUpperCase() || '';
    if (!STUDENT_CODE_REGEX.test(callerCode)) {
      sendJson(res, 403, { error: 'Không có quyền truy cập.' });
      return;
    }
  } catch {
    sendJson(res, 401, { error: 'Token không hợp lệ hoặc đã hết hạn.' });
    return;
  }

  try {
    const callerSnap = await adminDb.collection('users').doc(callerCode).get();
    if (!callerSnap.exists || callerSnap.data()?.role !== 'admin') {
      sendJson(res, 403, { error: 'Yêu cầu quyền Quản trị viên.' });
      return;
    }
  } catch {
    sendJson(res, 500, { error: 'Không thể kiểm tra quyền quản trị.' });
    return;
  }

  // 4. Đọc và kiểm tra danh sách sinh viên trong body
  const body = await parseJsonBody(req);
  if (!Array.isArray(body.students) || body.students.length === 0) {
    sendJson(res, 400, { error: 'Danh sách sinh viên trống.' });
    return;
  }
  if (body.students.length > MAX_BATCH_SIZE) {
    sendJson(res, 400, { error: `Mỗi lô tối đa ${MAX_BATCH_SIZE} sinh viên.` });
    return;
  }

  // 5. Xử lý từng sinh viên độc lập
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const errors: ImportAccountErrorItem[] = [];

  for (const rawItem of body.students as RawImportStudentInput[]) {
    const validated = normalizeAndValidateImportStudent(rawItem);
    if (!validated.ok) {
      failed++;
      errors.push((validated as { ok: false; error: ImportAccountErrorItem }).error);
      continue;
    }

    const { studentCodeUpper, email, defaultPassword, fullName, className } = validated.data;

    try {
      const userRef = adminDb.collection('users').doc(studentCodeUpper);
      const existingDoc = await userRef.get();

      // Bảo vệ tuyệt đối tài khoản Admin: không sửa Auth, không hạ quyền role
      if (existingDoc.exists && existingDoc.data()?.role === 'admin') {
        skipped++;
        continue;
      }

      let uid = '';
      let isNewlyCreated = false;

      try {
        const existingAuthUser = await adminAuth.getUserByEmail(email);
        uid = existingAuthUser.uid;
        if (!existingAuthUser.emailVerified) {
          await adminAuth.updateUser(uid, { emailVerified: true });
        }
      } catch (authLookupErr: unknown) {
        if (getFirebaseErrorCode(authLookupErr) === 'auth/user-not-found') {
          const newAuthUser = await adminAuth.createUser({
            email,
            password: defaultPassword,
            displayName: fullName,
            emailVerified: true,
          });
          uid = newAuthUser.uid;
          isNewlyCreated = true;
        } else {
          throw authLookupErr;
        }
      }

      // Ghi đúng 7 trường chuẩn theo schema firestore.rules
      await userRef.set({
        uid,
        email,
        fullName,
        className,
        role: 'student',
        promotedBy: null,
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (isNewlyCreated) {
        created++;
      } else {
        updated++;
      }
    } catch (itemErr: unknown) {
      failed++;
      errors.push({
        studentCode: studentCodeUpper,
        reason: itemErr instanceof Error ? itemErr.message : 'Lỗi xử lý tài khoản.',
      });
    }
  }

  sendJson(res, 200, {
    created,
    updated,
    skipped,
    failed,
    errors,
  });
}
