import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import appletConfig from '../firebase-applet-config.json';

export interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
  method?: string;
  headers: IncomingMessage['headers'];
}

export interface VercelLikeResponse extends ServerResponse {
  status?: (code: number) => VercelLikeResponse;
  json?: (payload: unknown) => void;
}

/**
 * Kiểm tra publicId hợp lệ: bắt buộc là chuỗi bắt đầu bằng "actvn_events/",
 * đúng 2 cấp thư mục "actvn_events/{eventId}/{fileName}" và không chứa ".." (path traversal)
 */
export function isValidActvnCloudinaryPublicId(publicId: unknown): publicId is string {
  if (typeof publicId !== 'string') return false;
  const trimmed = publicId.trim();
  if (!trimmed.startsWith('actvn_events/')) return false;
  if (trimmed.length < 15 || trimmed.length > 500) return false;
  if (trimmed.includes('..') || trimmed.includes('//') || trimmed.includes('\\')) return false;
  return /^actvn_events\/[a-zA-Z0-9_\-/]+$/.test(trimmed);
}

/**
 * Kiểm tra publicId có thuộc quyền sở hữu của đúng sinh viên `studentCode` hay không.
 * Cấu trúc bắt buộc cho sinh viên: actvn_events/{eventId}/{STUDENT_CODE}_{checkin|checkout}_{timestamp}_{randomHex}
 */
export function isStudentOwnedPublicId(publicId: unknown, studentCode: unknown): boolean {
  if (!isValidActvnCloudinaryPublicId(publicId)) return false;
  if (typeof studentCode !== 'string') return false;
  const normalizedCode = studentCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,32}$/.test(normalizedCode)) return false;

  const escapedCode = normalizedCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ownershipRegex = new RegExp(
    `^actvn_events\\/[^/]+\\/${escapedCode}_(checkin|checkout)_[a-zA-Z0-9_-]+$`
  );
  return ownershipRegex.test(publicId.trim());
}

/**
 * Tách chuỗi token từ header Authorization: Bearer <firebase_id_token>
 */
export function extractValidBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+([^\s]+)$/);
  if (!match || !match[1] || match[1].trim().length < 10) return null;
  return match[1].trim();
}

/**
 * Tạo chữ ký SHA-1 chuẩn Cloudinary Destroy API:
 * sha1("public_id=${publicId}&timestamp=${timestamp}${apiSecret}")
 */
export function generateCloudinaryDestroySignature(
  publicId: string,
  timestamp: number,
  apiSecret: string
): string {
  const payload = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  return crypto.createHash('sha1').update(payload).digest('hex');
}

function resolveFirebaseServerConfig() {
  const apiKey = (
    process.env.VITE_FIREBASE_API_KEY ||
    process.env.FIREBASE_API_KEY ||
    appletConfig.apiKey ||
    ''
  ).trim();
  const projectId = (
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    appletConfig.projectId ||
    ''
  ).trim();
  const firestoreDatabaseId = (
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    process.env.FIREBASE_FIRESTORE_DATABASE_ID ||
    appletConfig.firestoreDatabaseId ||
    '(default)'
  ).trim();

  return { apiKey, projectId, firestoreDatabaseId };
}

export interface VerifiedActvnCaller {
  uid: string;
  email: string;
  studentCode: string;
}

/**
 * Xác thực thật Firebase ID Token qua Google Identity Toolkit REST API:
 * POST https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseApiKey}
 * Bắt buộc emailVerified === true và email có đuôi @actvn.edu.vn
 */
export async function verifyActvnIdToken(
  idToken: string,
  firebaseApiKey: string
): Promise<{ ok: true; caller: VerifiedActvnCaller } | { ok: false; status: number; error: string }> {
  if (!firebaseApiKey) {
    return {
      ok: false,
      status: 500,
      error: 'Thiếu cấu hình Firebase API Key để xác thực token.',
    };
  }

  try {
    const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
      firebaseApiKey
    )}`;
    const response = await fetch(lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        disabled?: boolean;
      }>;
      error?: { message?: string };
    };

    if (!response.ok || !Array.isArray(data.users) || data.users.length === 0) {
      return {
        ok: false,
        status: 401,
        error: 'Firebase ID Token không hợp lệ hoặc đã hết hạn.',
      };
    }

    const account = data.users[0];
    if (account.disabled) {
      return {
        ok: false,
        status: 403,
        error: 'Tài khoản đã bị vô hiệu hóa.',
      };
    }

    const email = (account.email || '').trim().toLowerCase();
    if (account.emailVerified !== true || !/^[a-zA-Z0-9._%+-]+@actvn\.edu\.vn$/i.test(email)) {
      return {
        ok: false,
        status: 403,
        error: 'Yêu cầu tài khoản @actvn.edu.vn đã xác thực email.',
      };
    }

    const studentCode = email.split('@')[0]?.trim().toUpperCase() || '';
    if (!/^[A-Z0-9_-]{2,32}$/.test(studentCode)) {
      return {
        ok: false,
        status: 403,
        error: 'Mã định danh sinh viên từ email không hợp lệ.',
      };
    }

    return {
      ok: true,
      caller: {
        uid: account.localId || '',
        email,
        studentCode,
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Không thể kết nối tới Google Identity Toolkit để xác thực token.',
    };
  }
}

/**
 * Kiểm tra quyền Admin bằng cách đọc trực tiếp document users/${callerStudentCode}
 * thông qua Firestore REST API kèm chính Authorization: Bearer ${idToken} của người gọi
 */
async function checkIsCallerAdminInFirestore(params: {
  projectId: string;
  firestoreDatabaseId: string;
  studentCode: string;
  idToken: string;
}): Promise<boolean> {
  const { projectId, firestoreDatabaseId, studentCode, idToken } = params;
  if (!projectId || !studentCode || !idToken) return false;

  try {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/users/${encodeURIComponent(
      studentCode
    )}`;

    const response = await fetch(docUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });

    if (!response.ok) return false;

    const docData = (await response.json().catch(() => ({}))) as {
      fields?: {
        role?: { stringValue?: string };
      };
    };

    return docData?.fields?.role?.stringValue === 'admin';
  } catch {
    return false;
  }
}

function sendJson(res: VercelLikeResponse, statusCode: number, body: Record<string, unknown>) {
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
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer | string) => {
      raw += chunk.toString();
      if (raw.length > 32 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

/**
 * Vercel Serverless Function: POST /api/delete-photo
 * Xác thực Firebase ID Token thật, kiểm tra phân quyền Admin / quyền sở hữu ảnh theo MSSV,
 * và xóa vĩnh viễn ảnh Check-in / Check-out trên Cloudinary bằng chữ ký SHA-1 bảo mật.
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed. Chỉ hỗ trợ phương thức POST.' });
    return;
  }

  // 1. Tách Authorization: Bearer <firebase_id_token>
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  const bearerToken = extractValidBearerToken(authHeader);
  if (!bearerToken) {
    sendJson(res, 401, {
      ok: false,
      error: 'Thiếu hoặc sai định dạng Authorization Bearer token.',
    });
    return;
  }

  // 2. Đọc và chặn sớm các publicId không hợp lệ hoặc chứa ".." (path traversal)
  const body = await parseJsonBody(req);
  const rawPublicId = body.publicId;
  if (!isValidActvnCloudinaryPublicId(rawPublicId)) {
    sendJson(res, 400, {
      ok: false,
      error: 'publicId không hợp lệ. Bắt buộc phải thuộc thư mục actvn_events/{eventId}/{fileName}.',
    });
    return;
  }
  const publicId = rawPublicId.trim();

  // 3. Xác thực thật idToken qua Google Identity Toolkit REST API
  const fbConfig = resolveFirebaseServerConfig();
  const verification = await verifyActvnIdToken(bearerToken, fbConfig.apiKey);
  if (!verification.ok) {
    const errResult = verification as { ok: false; status: number; error: string };
    sendJson(res, errResult.status, {
      ok: false,
      error: errResult.error,
    });
    return;
  }

  const { studentCode: callerStudentCode } = verification.caller;

  // 4. Kiểm tra phân quyền:
  // - Nếu publicId khớp trực tiếp với cấu trúc thuộc sở hữu của callerStudentCode -> cho phép ngay
  // - Nếu không khớp (ví dụ xóa ảnh của sinh viên khác), bắt buộc kiểm tra users/{callerStudentCode}.role === 'admin'
  const isOwnPhoto = isStudentOwnedPublicId(publicId, callerStudentCode);
  if (!isOwnPhoto) {
    const isAdmin = await checkIsCallerAdminInFirestore({
      projectId: fbConfig.projectId,
      firestoreDatabaseId: fbConfig.firestoreDatabaseId,
      studentCode: callerStudentCode,
      idToken: bearerToken,
    });

    if (!isAdmin) {
      sendJson(res, 403, {
        ok: false,
        error: 'Forbidden: Bạn chỉ có quyền xóa ảnh điểm danh của chính mình.',
      });
      return;
    }
  }

  // 5. Đọc biến môi trường Cloudinary trên server
  const cloudName = (
    process.env.VITE_CLOUDINARY_CLOUD_NAME ||
    process.env.CLOUDINARY_CLOUD_NAME ||
    ''
  ).trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if (!cloudName || !apiKey || !apiSecret) {
    sendJson(res, 500, {
      ok: false,
      error:
        'Chưa cấu hình đầy đủ biến môi trường Cloudinary trên server (VITE_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).',
    });
    return;
  }

  // 6. Tạo chữ ký SHA-1 chuẩn Cloudinary Destroy API
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = generateCloudinaryDestroySignature(publicId, timestamp, apiSecret);

  const formParams = new URLSearchParams();
  formParams.append('public_id', publicId);
  formParams.append('timestamp', String(timestamp));
  formParams.append('api_key', apiKey);
  formParams.append('signature', signature);

  try {
    const destroyUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`;
    const response = await fetch(destroyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formParams.toString(),
    });

    const data = (await response.json().catch(() => ({}))) as {
      result?: string;
      error?: { message?: string };
    };

    if (response.ok && (data.result === 'ok' || data.result === 'not found')) {
      sendJson(res, 200, {
        ok: true,
        publicId,
        result: data.result,
      });
      return;
    }

    sendJson(res, response.status || 502, {
      ok: false,
      publicId,
      result: data.result || 'error',
      error: data.error?.message || 'Cloudinary Destroy API trả về lỗi.',
    });
  } catch (err: unknown) {
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Lỗi kết nối tới Cloudinary Destroy API.',
    });
  }
}
