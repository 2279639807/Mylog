import type { FastifyInstance } from 'fastify';

/** 默认坐标（厦门），可以用环境变量覆盖；前端拿到定位后会用真实经纬度再请求一次 */
const DEFAULT_LAT = Number(process.env.WEATHER_LAT || 24.4798);
const DEFAULT_LON = Number(process.env.WEATHER_LON || 118.0894);

const cache = new Map<string, { at: number; data: any }>();
const TTL = 10 * 60 * 1000;

async function fetchWeather(lat: number, lon: number) {
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,weather_code,is_day&timezone=auto';

  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error('weather http ' + res.status);
  const json: any = await res.json();
  const cur = json?.current ?? {};
  if (typeof cur.temperature_2m !== 'number') throw new Error('weather no data');

  return {
    ok: true,
    temp: Math.round(cur.temperature_2m),
    code: Number(cur.weather_code ?? 0),
    isDay: Number(cur.is_day ?? 1) === 1,
    at: Date.now(),
  };
}

export async function weatherRoutes(app: FastifyInstance) {
  app.get('/api/weather', async (req) => {
    const q = req.query as { lat?: string; lon?: string };
    let lat = Number(q.lat);
    let lon = Number(q.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    ) {
      lat = DEFAULT_LAT;
      lon = DEFAULT_LON;
    }

    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.data;

    try {
      const data = await fetchWeather(lat, lon);
      // 缓存别无限涨：最多留 100 个坐标
      if (cache.size >= 100) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key, { at: Date.now(), data });
      return data;
    } catch {
      // 拿不到就返回失败，前端把天气那块藏起来，不影响时钟
      return { ok: false };
    }
  });
}
