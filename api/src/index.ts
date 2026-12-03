import './env.js';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import { authRoutes } from './routes/auth.js';
import { postRoutes } from './routes/posts.js';
import { friendRoutes } from './routes/friends.js';
import { messageRoutes } from './routes/messages.js';
import { statsRoutes } from './routes/stats.js';
import { uploadRoutes } from './routes/uploads.js';
import { siteRoutes } from './routes/site.js';
import { maintenanceRoutes } from './routes/maintenance.js';
import { photoRoutes } from './routes/photos.js';
import { songRoutes } from './routes/songs.js';
import { profileRoutes } from './routes/profile.js';
import { pointsRoutes } from './routes/points.js';
import { weatherRoutes } from './routes/weather.js';
import { adminRoutes } from './routes/admin.js';
import { attachWebSocket } from './ws.js';
import { mailReady } from './mail.js';

const PORT = Number(process.env.PORT || 8080);

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL || 'info' },
  trustProxy: true,
  bodyLimit: 4 * 1024 * 1024,
});

await app.register(cookie);
await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });

await app.register(authRoutes);
await app.register(postRoutes);
await app.register(friendRoutes);
await app.register(messageRoutes);
await app.register(statsRoutes);
await app.register(uploadRoutes);
await app.register(siteRoutes);
await app.register(maintenanceRoutes);
await app.register(photoRoutes);
await app.register(songRoutes);
await app.register(profileRoutes);
await app.register(pointsRoutes);
await app.register(weatherRoutes);
await app.register(adminRoutes);

app.get('/api/health', async () => ({ ok: true, ts: Date.now() }));

app.setErrorHandler((err, _req, reply) => {
  app.log.error(err);
  const status =
    (err as any)?.statusCode && (err as any).statusCode >= 400 ? (err as any).statusCode : 500;
  reply.code(status).send({ error: status === 500 ? '服务器开小差了' : (err as Error).message });
});

attachWebSocket(app.server);

await app.listen({ port: PORT, host: '0.0.0.0' });
app.log.info(`welog api listening on :${PORT}`);
if (!mailReady) app.log.warn('未配置 SMTP：绑定邮箱 / 找回密码不可用（本地开发会把邮件打到控制台）');
