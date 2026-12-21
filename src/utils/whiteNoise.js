// Real studio-recorded looping ambient audio mixer (MIT-licensed assets from remvze/moodist)
// Supports simultaneous multi-track mixing (#13) + gentle fade-in end chimes (#16).

export const AMBIENT_TRACKS = [
  { id: 'rain', label: '窗外细雨', icon: '🌧️', src: '/sounds/rain.mp3' },
  { id: 'rain-leaves', label: '林间雨滴', icon: '🍃', src: '/sounds/rain-leaves.mp3' },
  { id: 'thunder', label: '远方雷雨', icon: '⛈️', src: '/sounds/thunder.mp3' },
  { id: 'library', label: '图书馆', icon: '🏛️', src: '/sounds/library.mp3' },
  { id: 'cafe', label: '咖啡馆', icon: '☕', src: '/sounds/cafe.mp3' },
  { id: 'night', label: '深夜自习', icon: '🌙', src: '/sounds/night.mp3' },
  { id: 'campfire', label: '壁炉柴火', icon: '🔥', src: '/sounds/campfire.mp3' },
  { id: 'waves', label: '海浪潮汐', icon: '🌊', src: '/sounds/waves.mp3' },
  { id: 'river', label: '溪流潺潺', icon: '🏞️', src: '/sounds/river.mp3' },
  { id: 'forest', label: '森林微风', icon: '🌲', src: '/sounds/forest.mp3' },
  { id: 'birds', label: '清晨鸟鸣', icon: '🐦', src: '/sounds/birds.mp3' },
  { id: 'train', label: '列车铁轨', icon: '🚂', src: '/sounds/train.mp3' },
  { id: 'clock', label: '书房钟摆', icon: '🕰️', src: '/sounds/clock.mp3' },
  { id: 'keyboard', label: '键盘敲击', icon: '⌨️', src: '/sounds/keyboard.mp3' },
];

export const AMBIENT_PRESETS = [
  { id: 'rain-study', label: '🌧️ 雨夜自习', tracks: { rain: 0.55, thunder: 0.3, clock: 0.25 } },
  { id: 'library-focus', label: '🏛️ 静谧图书馆', tracks: { library: 0.6, keyboard: 0.25 } },
  { id: 'winter-hearth', label: '🔥 壁炉冬夜', tracks: { campfire: 0.65, night: 0.35 } },
  { id: 'train-read', label: '🚂 列车阅读', tracks: { train: 0.55, 'rain-leaves': 0.4 } },
  { id: 'morning-stream', label: '🌲 林间溪流', tracks: { river: 0.5, birds: 0.35, forest: 0.3 } },
];

export const CHIME_OPTIONS = [
  { id: 'bowl', label: '🧘 颂钵余韵' },
  { id: 'piano', label: '🎹 温柔钢琴和弦' },
  { id: 'wood', label: '🪵 禅意木鱼' },
  { id: 'bell', label: '🔔 清脆风铃' },
];

class AmbientMixer {
  constructor() {
    this.audios = new Map();
    this.volumes = new Map();
  }

  getActiveIds() {
    return Array.from(this.audios.keys());
  }

  getVolume(id) {
    return this.volumes.get(id) ?? 0.5;
  }

  toggleTrack(id, initialVol = 0.5) {
    if (this.audios.has(id)) {
      this.stopTrack(id);
      return false;
    }
    const track = AMBIENT_TRACKS.find((t) => t.id === id);
    if (!track) return false;
    const audio = new Audio(track.src);
    audio.loop = true;
    const vol = this.volumes.get(id) ?? initialVol;
    this.volumes.set(id, vol);
    audio.volume = vol;
    audio.play().catch(() => {});
    this.audios.set(id, audio);
    return true;
  }

  setTrackVolume(id, vol) {
    const v = Math.max(0, Math.min(1, Number(vol) || 0));
    this.volumes.set(id, v);
    const audio = this.audios.get(id);
    if (audio) audio.volume = v;
  }

  stopTrack(id) {
    const audio = this.audios.get(id);
    if (audio) {
      try { audio.pause(); audio.src = ''; } catch { /* noop */ }
      this.audios.delete(id);
    }
  }

  applyPreset(trackMap = {}) {
    this.stopAll();
    const ids = [];
    for (const [id, vol] of Object.entries(trackMap)) {
      if (this.toggleTrack(id, vol)) {
        this.setTrackVolume(id, vol);
        ids.push(id);
      }
    }
    return ids;
  }

  stopAll() {
    for (const id of Array.from(this.audios.keys())) {
      this.stopTrack(id);
    }
  }
}

export const ambientMixer = new AmbientMixer();

export function playGentleChime(style = 'bowl') {
  try {
    if (style === 'bowl') {
      const a = new Audio('/sounds/chime-bowl.mp3');
      a.volume = 0.05;
      a.play().catch(() => {});
      let step = 0;
      const iv = setInterval(() => {
        step += 1;
        a.volume = Math.min(0.65, 0.05 + step * 0.06);
        if (step >= 10) clearInterval(iv);
      }, 90);
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const notes = style === 'wood'
      ? [392, 523.25]
      : style === 'bell'
        ? [880, 1174.66, 1567.98]
        : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = style === 'wood' ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + idx * 0.14;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + (style === 'wood' ? 0.32 : 0.85));
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.9);
    });
    setTimeout(() => ctx.close?.(), 2000);
  } catch { /* ignore */ }
}
