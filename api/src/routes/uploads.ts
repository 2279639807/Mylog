import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { currentUserId } from '../auth.js';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
};

/** 音频只认这几种，浏览器 <audio> 都能直接播 */
const AUDIO_EXT = ['.mp3', '.m4a', '.ogg', '.wav', '.flac'];
/** 图片只认这几种：SVG 可以带脚本，直接禁掉 */
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const IMAGE_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};
/** 这些类型可以直接在浏览器里内联展示，其它一律当下载 */
const INLINE_EXT = new Set([...IMAGE_EXT, '.ico', ...AUDIO_EXT]);
/** 附件里禁止上传这些，避免同源存储型 XSS */
const BLOCKED_FILE_EXT = ['.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mjs', '.swf', '.hta'];
const AUDIO_MAX = 10 * 1024 * 1024;
const ICON_MAX = 512 * 1024;

/** ICO 头：保留位 0、类型 1、至少一个图 */
function sniffIcon(buf: Buffer): boolean {
  if (buf.length < 22) return false;
  if (buf[0] !== 0 || buf[1] !== 0 || buf[2] !== 1 || buf[3] !== 0) return false;
  const count = buf.readUInt16LE(4);
  return count >= 1 && count <= 64 && buf.length >= 6 + count * 16;
}

/** PNG 头 + IHDR，宽高不超过 1024 */
function sniffPng(buf: Buffer): boolean {
  if (buf.length < 24) return false;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) if (buf[i] !== sig[i]) return false;
  if (buf.subarray(12, 16).toString('latin1') !== 'IHDR') return false;
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  return w >= 1 && h >= 1 && w <= 1024 && h <= 1024;
}

function sniffAudio(ext: string, buf: Buffer): boolean {
  if (buf.length < 16) return false;
  switch (ext) {
    case '.mp3':
      return (
        buf.subarray(0, 3).toString('latin1') === 'ID3' ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      );
    case '.m4a':
      return buf.subarray(4, 8).toString('latin1') === 'ftyp';
    case '.ogg':
      return buf.subarray(0, 4).toString('latin1') === 'OggS';
    case '.wav':
      return (
        buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
        buf.subarray(8, 12).toString('latin1') === 'WAVE'
      );
    case '.flac':
      return buf.subarray(0, 4).toString('latin1') === 'fLaC';
    default:
      return false;
  }
}

function fileNameWith(ext: string) {
  return `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`;
}

export async function uploadRoutes(app: FastifyInstance) {
  /* 上传图片（封面 / 正文插图），只接受图片 */
  app.post('/api/uploads', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const data = await (req as any).file?.();
    if (!data) return reply.code(400).send({ error: '没有收到文件' });
    if (!String(data.mimetype).startsWith('image/')) {
      return reply.code(400).send({ error: '只支持图片文件' });
    }

    let ext = path.extname(data.filename || '').toLowerCase();
    if (ext === '.jpeg') ext = '.jpg';
    if (!IMAGE_EXT.includes(ext)) ext = IMAGE_BY_MIME[String(data.mimetype)] ?? '';
    if (!ext) {
      return reply.code(400).send({ error: '只支持 PNG / JPG / WEBP / GIF 图片' });
    }

    const name = fileNameWith(ext);
    await pipeline(data.file, fs.createWriteStream(path.join(UPLOAD_DIR, name)));
    return { url: `/uploads/${name}` };
  });

  /* 网站图标：.ico 或 .png，扩展名和文件头都要对 */
  app.post('/api/uploads/icon', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const data = await (req as any).file?.();
    if (!data) return reply.code(400).send({ error: '没有收到文件' });

    const ext = path.extname(data.filename || '').toLowerCase();
    if (ext !== '.ico' && ext !== '.png') {
      return reply.code(400).send({ error: 'Favicon 只支持 .ico 或 .png 格式' });
    }

    const buf = await data.toBuffer();
    if (buf.length > ICON_MAX) {
      return reply.code(400).send({ error: '图标文件不能超过 512KB' });
    }
    const ok = ext === '.ico' ? sniffIcon(buf) : sniffPng(buf);
    if (!ok) {
      return reply
        .code(400)
        .send({ error: `这个文件不是有效的 ${ext === '.ico' ? 'ICO' : 'PNG'} 图标，已拒绝上传` });
    }

    const name = fileNameWith(ext);
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    return { url: `/uploads/${name}`, size: buf.length };
  });

  /* 音乐：mp3 / m4a / ogg / wav / flac */
  app.post('/api/uploads/audio', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const data = await (req as any).file?.();
    if (!data) return reply.code(400).send({ error: '没有收到文件' });

    const original = String(data.filename || 'song');
    const ext = path.extname(original).toLowerCase();
    if (!AUDIO_EXT.includes(ext)) {
      return reply
        .code(400)
        .send({ error: '只支持 MP3 / M4A / OGG / WAV / FLAC 这几种音频格式' });
    }

    const buf = await data.toBuffer();
    if (buf.length > AUDIO_MAX) {
      return reply.code(400).send({ error: '歌曲不能超过 10MB' });
    }
    if (!sniffAudio(ext, buf)) {
      return reply.code(400).send({ error: '这个文件不是有效的音频，已拒绝上传' });
    }

    const name = fileNameWith(ext);
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    return {
      url: `/uploads/${name}`,
      name: path.basename(original, ext),
      size: buf.length,
    };
  });

  /* 上传任意附件（pdf / zip / md …） */
  app.post('/api/files', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const data = await (req as any).file?.();
    if (!data) return reply.code(400).send({ error: '没有收到文件' });

    const original = String(data.filename || 'file');
    const ext = path.extname(original).toLowerCase().slice(0, 10);
    if (BLOCKED_FILE_EXT.includes(ext)) {
      return reply.code(400).send({ error: '为了安全，不允许上传网页 / 脚本类文件' });
    }
    const name = fileNameWith(ext);

    await pipeline(data.file, fs.createWriteStream(path.join(UPLOAD_DIR, name)));

    const stat = fs.statSync(path.join(UPLOAD_DIR, name));
    return { name: original, url: `/uploads/${name}`, size: stat.size };
  });

  /* 读取文件；?download=原始文件名 时强制下载；非图片/音频一律当附件下载 */
  app.get('/uploads/:name', async (req, reply) => {
    const { name } = req.params as { name: string };
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return reply.code(400).send({ error: '非法文件名' });

    const file = path.join(UPLOAD_DIR, name);
    if (!fs.existsSync(file)) return reply.code(404).send({ error: '文件不存在' });

    const ext = path.extname(name).toLowerCase();
    const dl = (req.query as any)?.download;
    const inline = !dl && INLINE_EXT.has(ext);

    if (inline) {
      reply.header('Content-Type', MIME[ext] || 'application/octet-stream');
    } else {
      // 未知类型不内联，防止有人上传 html 拿同源脚本
      reply.header(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(String(dl || name))}`
      );
      reply.header('Content-Type', 'application/octet-stream');
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Content-Security-Policy', "default-src 'none'; sandbox");
    reply.header('Cache-Control', 'public, max-age=604800');
    // 音频拖动进度条需要 Range 支持，交给浏览器缓存整段也行，这里直接全量返回
    return reply.send(fs.createReadStream(file));
  });
}
