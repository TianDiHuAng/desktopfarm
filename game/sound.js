// 桌面农场 · 音效 + 背景音乐（WebAudio 合成音效 + 本地音乐文件播放）
(function (root) {
  'use strict';

  let ctx = null;
  let enabled = true;
  let musicOn = false;
  let musicVolume = 0.35;

  // ---------- 音效（合成） ----------
  function ensure() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function beep(freq, dur, type, gain, delay) {
    const c = ensure();
    if (!c || !enabled) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.08, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const SOUNDS = {
    plant:    () => { beep(420, 0.08, 'sine', 0.06); beep(560, 0.09, 'sine', 0.05, 0.06); },
    harvest:  () => { beep(660, 0.07, 'triangle', 0.07); beep(880, 0.10, 'triangle', 0.06, 0.05); },
    coin:     () => { beep(1046, 0.06, 'square', 0.04); beep(1318, 0.09, 'square', 0.035, 0.05); },
    upgrade:  () => { beep(523, 0.10, 'sine', 0.07); beep(659, 0.10, 'sine', 0.07, 0.09); beep(784, 0.14, 'sine', 0.07, 0.18); },
    egg:      () => { beep(300, 0.06, 'sawtooth', 0.05); beep(500, 0.06, 'sawtooth', 0.05, 0.07); beep(750, 0.12, 'sawtooth', 0.05, 0.14); },
    rare:     () => { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.16, 'sine', 0.08, i * 0.09)); },
    error:    () => { beep(180, 0.12, 'sine', 0.05); },
    tap:      () => { beep(600, 0.04, 'sine', 0.03); },
  };

  // ---------- 背景音乐 ----------
  // 支持：本地文件（用户选目录或拖入）、URL 直链
  let audioEl = null;
  let playlist = [];
  let playIndex = 0;

  function ensureAudio() {
    if (!audioEl) {
      audioEl = new root.Audio();
      audioEl.loop = false;
      audioEl.volume = musicVolume;
      audioEl.addEventListener('ended', () => next());
    }
    return audioEl;
  }

  function setPlaylist(list) {
    playlist = (list || []).slice();
    playIndex = 0;
  }

  function playIndexAt(i) {
    if (!playlist.length) return false;
    playIndex = ((i % playlist.length) + playlist.length) % playlist.length;
    const a = ensureAudio();
    a.src = playlist[playIndex];
    a.volume = musicVolume;
    const p = a.play();
    if (p && p.catch) p.catch(() => { /* 浏览器可能拦截自动播放 */ });
    musicOn = true;
    return true;
  }

  function next() { return playIndexAt(playIndex + 1); }
  function prev() { return playIndexAt(playIndex - 1); }

  function playMusic() {
    if (!playlist.length) return false;
    const a = ensureAudio();
    if (!a.src) return playIndexAt(0);
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
    musicOn = true;
    return true;
  }

  function pauseMusic() {
    if (audioEl) audioEl.pause();
    musicOn = false;
  }

  function toggleMusic() {
    if (musicOn) { pauseMusic(); return false; }
    return playMusic();
  }

  function setVolume(v) {
    musicVolume = Math.max(0, Math.min(1, v));
    if (audioEl) audioEl.volume = musicVolume;
  }

  function status() {
    return {
      soundOn: enabled,
      musicOn: musicOn,
      volume: musicVolume,
      count: playlist.length,
      current: playlist.length ? (playlist[playIndex] || '').split(/[\\/]/).pop() : '',
      index: playIndex,
    };
  }

  const api = {
    play(name) { const fn = SOUNDS[name]; if (fn) fn(); },
    toggle() { enabled = !enabled; return enabled; },
    isOn() { return enabled; },
    // 音乐
    setPlaylist: setPlaylist, playMusic: playMusic, pauseMusic: pauseMusic,
    toggleMusic: toggleMusic, next: next, prev: prev, setVolume: setVolume, status: status,
  };

  root.FarmSound = api;
})(typeof window !== 'undefined' ? window : globalThis);
