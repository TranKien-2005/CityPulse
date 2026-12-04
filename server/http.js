import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { CATEGORIES, STATUSES, TRANSITIONS, insideCity } from '../shared/domain.js';
import { classify, findDuplicates } from './analysis.js';

const COOKIE = 'citypulse_session';
const VOTER = 'citypulse_voter';
const SESSION_MS = 8 * 60 * 60 * 1000;
const VOTER_MS = 365 * 24 * 60 * 60 * 1000;
const scryptAsync = promisify(scrypt);
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 6 * 1024 * 1024, fields: 8, fieldSize: 4000, parts: 10 } });
const title = z.string().trim().min(8, 'Nhập tiêu đề ít nhất 8 ký tự.').max(100);
const description = z.string().trim().min(12, 'Nhập mô tả ít nhất 12 ký tự.').max(1600);
const coordinate = (min, max) => z.preprocess((value) => {
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return value;
}, z.number().finite().min(min).max(max));
const category = z.enum(Object.keys(CATEGORIES));
const analyze = z.object({ title, description, category: category.optional(), lat: coordinate(-90, 90).optional(), lng: coordinate(-180, 180).optional() });
const create = analyze.extend({
  category, address: z.string().trim().min(3, 'Nhập tên đường hoặc địa điểm.').max(140),
  lat: coordinate(-90, 90), lng: coordinate(-180, 180), confirmDuplicate: z.enum(['true', 'false']).default('false'),
}).refine(insideCity, { path: ['lat'], message: 'Chọn một vị trí trong vùng phục vụ trên bản đồ.' });
const update = z.object({ status: z.enum(Object.keys(STATUSES)), note: z.string().trim().min(5, 'Nhập ghi chú ít nhất 5 ký tự.').max(500), version: z.number().int().positive() });
const credentials = z.object({ username: z.string().trim().min(1).max(80), password: z.string().min(1).max(256) });

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function limit(count, windowMs) {
  const usage = new Map();
  let nextSweep = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [key, entry] of usage) if (entry.expiry <= now) usage.delete(key);
      nextSweep = now + windowMs;
    }
    const key = req.ip;
    const current = usage.get(key);
    const entry = current?.expiry > now ? current : { count: 0, expiry: now + windowMs };
    usage.set(key, entry);
    if (++entry.count > count) {
      res.set('Retry-After', String(Math.ceil((entry.expiry - now) / 1000)));
      return next(new HttpError(429, 'Bạn thử lại sau ít phút.'));
    }
    next();
  };
}

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
function sessionToken(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)citypulse_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}
function voterToken(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)citypulse_voter=([a-f0-9]{48})(?:;|$)/)?.[1];
}
const voterHash = (req) => {
  const token = voterToken(req);
  return token && hashToken(`voter:${token}`);
};

async function normalizePhoto(file) {
  if (!file) return null;
  try {
    const image = sharp(file.buffer, { limitInputPixels: 24_000_000 });
    if (!['jpeg', 'png', 'webp'].includes((await image.metadata()).format)) throw new Error('format');
    return await image.autoOrient().resize({ width: 1440, height: 1440, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new HttpError(422, 'Chọn ảnh JPEG, PNG hoặc WebP hợp lệ (tối đa 24 megapixel).');
  }
}

export function createApi(store, { staff, demo = false, secure = false, origin } = {}) {
  const api = express.Router();
  const listeners = new Set();
  const salt = randomBytes(16);
  const staffHash = staff && scryptSync(staff.password, salt, 64);
  const cookie = { httpOnly: true, sameSite: 'strict', secure, path: '/api' };

  function notify() {
    for (const response of listeners) {
      if (!response.write('event: reports\ndata: changed\n\n')) response.end();
    }
  }

  function authenticated(req) {
    const token = sessionToken(req);
    return Boolean(token && store.hasSession(hashToken(token)));
  }

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) {
      const sameOrigin = origin ?? `${req.protocol}://${req.get('host')}`;
      const from = req.get('origin');
      if (req.get('sec-fetch-site') === 'cross-site' || (from && from !== sameOrigin)) {
        return next(new HttpError(403, 'Yêu cầu cần được gửi từ CityPulse.'));
      }
    }
    next();
  });
  api.use(express.json({ limit: '12kb' }));

  api.get('/reports', (_req, res) => res.json({ reports: store.list() }));
  api.get('/reports/:id', (req, res) => {
    const report = store.get(req.params.id.toUpperCase(), voterHash(req));
    if (!report) throw new HttpError(404, 'Không tìm thấy báo cáo này.');
    res.json({ report });
  });
  api.get('/reports/:id/photo', (req, res) => {
    const photo = store.photo(req.params.id.toUpperCase());
    if (!photo) throw new HttpError(404, 'Báo cáo chưa có ảnh.');
    res.type('image/webp').set('Cache-Control', 'public, max-age=86400').send(Buffer.from(photo));
  });

  api.get('/events', (_req, res) => {
    if (listeners.size >= 150) throw new HttpError(503, 'Kênh cập nhật đang bận.');
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 3000\nevent: ready\ndata: connected\n\n');
    listeners.add(res);
    const keepAlive = setInterval(() => {
      if (!res.write(': heartbeat\n\n')) res.end();
    }, 25_000);
    res.once('close', () => {
      clearInterval(keepAlive);
      listeners.delete(res);
    });
  });

  api.post('/analysis', limit(50, 60_000), (req, res) => {
    const draft = analyze.parse(req.body);
    const prediction = classify(`${draft.title} ${draft.description}`);
    const candidate = { ...draft, category: draft.category ?? prediction.category };
    const duplicates = candidate.lat != null && candidate.lng != null && insideCity(candidate)
      ? findDuplicates(candidate, store.nearby(candidate)) : [];
    res.json({ prediction, duplicates });
  });

  api.post('/reports', limit(18, 60_000), photoUpload.single('photo'), async (req, res) => {
    const draft = create.parse(req.body);
    const photo = await normalizePhoto(req.file);
    const duplicates = findDuplicates(draft, store.nearby(draft));
    if (duplicates.length && draft.confirmDuplicate !== 'true') {
      throw new HttpError(409, 'CityPulse tìm thấy báo cáo có thể trùng.', { duplicates });
    }
    const report = store.insertReport({ ...draft, id: `CP-${randomBytes(5).toString('hex').toUpperCase()}`, photo, createdAt: new Date().toISOString() });
    notify();
    res.location(`/api/reports/${report.id}`).status(201).json({ report });
  });

  /* "Tôi cũng gặp": mỗi trình duyệt tính một lượt cho mỗi sự cố còn mở */
  api.post('/reports/:id/confirm', limit(40, 60_000), (req, res) => {
    const id = req.params.id.toUpperCase();
    const report = store.get(id);
    if (!report) throw new HttpError(404, 'Không tìm thấy báo cáo này.');
    if (report.status === 'resolved') throw new HttpError(422, 'Sự cố này đã được xử lý.');
    let token = voterToken(req);
    if (!token) {
      token = randomBytes(24).toString('hex');
      res.cookie(VOTER, token, { ...cookie, maxAge: VOTER_MS });
    }
    const voter = hashToken(`voter:${token}`);
    const added = store.confirm(id, voter);
    if (added) notify();
    res.json({ added, report: store.get(id, voter) });
  });

  api.get('/session', (req, res) => res.json({ staff: authenticated(req), demo, enabled: Boolean(staff) }));
  api.post('/session', limit(8, 5 * 60_000), async (req, res) => {
    if (!staff) throw new HttpError(503, 'Tài khoản vận hành chưa được cấu hình.');
    const value = credentials.parse(req.body);
    const suppliedHash = await scryptAsync(value.password, salt, 64);
    if (!timingSafeEqual(suppliedHash, staffHash) || value.username !== staff.username) {
      throw new HttpError(401, 'Tên đăng nhập hoặc mật khẩu chưa đúng.');
    }
    const existing = sessionToken(req);
    if (existing) store.endSession(hashToken(existing));
    const token = randomBytes(32).toString('hex');
    store.createSession(hashToken(token), Date.now() + SESSION_MS);
    res.cookie(COOKIE, token, { ...cookie, maxAge: SESSION_MS }).json({ staff: true, demo, enabled: true });
  });
  api.delete('/session', (req, res) => {
    const token = sessionToken(req);
    if (token) store.endSession(hashToken(token));
    res.clearCookie(COOKIE, cookie).status(204).end();
  });
  api.patch('/reports/:id/status', (req, res) => {
    if (!authenticated(req)) throw new HttpError(401, 'Đăng nhập để cập nhật báo cáo.');
    const change = update.parse(req.body);
    const report = store.get(req.params.id.toUpperCase());
    if (!report) throw new HttpError(404, 'Không tìm thấy báo cáo này.');
    if (change.version !== report.version) throw new HttpError(409, 'Báo cáo vừa được cập nhật. Hãy tải lại chi tiết.');
    if (!TRANSITIONS[report.status].includes(change.status)) throw new HttpError(422, 'Trạng thái này chưa thể áp dụng.');
    const saved = store.changeStatus(report.id, change.status, change.note, change.version);
    if (!saved) throw new HttpError(409, 'Báo cáo vừa được cập nhật. Hãy tải lại chi tiết.');
    notify();
    res.json({ report: saved });
  });

  api.use((_req, _res, next) => next(new HttpError(404, 'Không tìm thấy đường dẫn.')));
  api.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof z.ZodError) {
      return res.status(422).json({ message: error.issues[0].message, field: error.issues[0].path[0] });
    }
    if (error instanceof multer.MulterError) {
      return res.status(422).json({ message: 'Tải một ảnh có dung lượng tối đa 6 MB.', field: 'photo' });
    }
    if (error instanceof HttpError) return res.status(error.status).json({ message: error.message, ...error.details });
    if (error.type === 'entity.too.large' || error.type === 'entity.parse.failed') {
      return res.status(error.status).json({ message: 'Dữ liệu gửi lên không đúng định dạng hoặc vượt quá giới hạn.' });
    }
    console.error(error);
    res.status(500).json({ message: 'Máy chủ chưa thể hoàn tất yêu cầu.' });
  });

  return api;
}
