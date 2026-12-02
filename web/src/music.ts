export interface Track {
  id: string;
  title: string;
  artist: string;
  url: string;
  own?: boolean;
  songId?: number;
}

/** 内置的三首纯音乐，文件在 web/public/music 下，随站点一起发 */
export const BUILTIN_TRACKS: Track[] = [
  { id: 'b-morning', title: '晨光', artist: 'welog · 钢琴', url: '/music/morning-light.mp3' },
  { id: 'b-rain', title: '雨后的窗', artist: 'welog · 环境', url: '/music/after-the-rain.mp3' },
  { id: 'b-night', title: '夜航', artist: 'welog · 合成器', url: '/music/night-sail.mp3' },
];

export const AUDIO_EXT = ['.mp3', '.m4a', '.ogg', '.wav', '.flac'];

export const AUDIO_HINT = '支持 MP3 / M4A / OGG / WAV / FLAC，单个文件 ≤ 10MB';

export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** 和接口端一致的粗略文件头判断，提前挡住改后缀名的文件 */
export function sniffAudio(ext: string, bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...Array.from(bytes.subarray(from, to)));
  switch (ext) {
    case '.mp3':
      return ascii(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    case '.m4a':
      return ascii(4, 8) === 'ftyp';
    case '.ogg':
      return ascii(0, 4) === 'OggS';
    case '.wav':
      return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE';
    case '.flac':
      return ascii(0, 4) === 'fLaC';
    default:
      return false;
  }
}
