import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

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
 * Kiểm tra publicId hợp lệ: bắt buộc là chuỗi bắt đầu bằng "actvn_events/"
 * và không chứa ký tự leo thang thư mục ("..")
 */
export function isValidActvnCloudinaryPublicId(publicId: unknown): publicId is string {
  if (typeof publicId !== 'string') return false;
  const trimmed = publicId.trim();
  if (!trimmed.startsWith('actvn_events/')) return false;
  if (trimmed.length < 15 || trimmed.length > 500) return false;
  if (trimmed.includes('..')) return false;
  return /^actvn_events\/[a-zA-Z0-9_\-/]+$/.test(trimmed);
}

/**
 * Kiểm tra header Authorization: Bearer <firebase_id_token> hợp lệ
 */
export function extractValidBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+|.+)$/);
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
 * Xóa vĩnh viễn ảnh Check-in / Check-out trên Cloudinary bằng chữ ký SHA-1 bảo mật
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed. Chỉ hỗ trợ phương thức POST.' });
    return;
  }

  // 1. Kiểm tra Authorization: Bearer <firebase_id_token>
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  const bearerToken = extractValidBearerToken(authHeader);
  if (!bearerToken) {
    sendJson(res, 401, {
      ok: false,
      error: 'Thiếu hoặc sai định dạng Authorization Bearer token.',
    });
    return;
  }

  // 2. Đọc và kiểm tra publicId bắt buộc bắt đầu bằng "actvn_events/"
  const body = await parseJsonBody(req);
  const rawPublicId = body.publicId;
  if (!isValidActvnCloudinaryPublicId(rawPublicId)) {
    sendJson(res, 400, {
      ok: false,
      error: 'publicId không hợp lệ. Bắt buộc phải thuộc thư mục actvn_events/.',
    });
    return;
  }
  const publicId = rawPublicId.trim();

  // 3. Đọc biến môi trường Cloudinary trên server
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

  // 4. Tạo chữ ký SHA-1 chuẩn Cloudinary Destroy API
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
