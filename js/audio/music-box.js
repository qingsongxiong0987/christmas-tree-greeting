/**
 * 音乐盒：背景乐与交互音效全部用 WebAudio 现场合成，不加载任何音频文件。
 * 默认静音；只有用户点开开关时才创建 AudioContext，符合浏览器的自动播放策略。
 */

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const STEPS_PER_PHRASE = 8;
const STEP_SECONDS = 0.42;
const BASE_FREQUENCY = 523.25; // C5：音乐盒的音色落在这一带最像
const MUSIC_LEVEL = 0.3;

function frequencyOf(semitone) {
  return BASE_FREQUENCY * Math.pow(2, semitone / 12);
}

export function createMusicBox({ onChange } = {}) {
  let context = null;
  let master = null;
  let musicBus = null;
  let sfxBus = null;
  let loopTimer = null;
  let enabled = false;
  let step = 5;
  let phrase = 0;

  function ensureAudio() {
    if (context) return context;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0.6;
    master.connect(context.destination);

    musicBus = context.createGain();
    musicBus.gain.value = 0.0001;
    musicBus.connect(master);

    sfxBus = context.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(master);

    document.addEventListener("visibilitychange", () => {
      if (!context) return;
      if (document.hidden) context.suspend().catch(() => {});
      else if (enabled) context.resume().catch(() => {});
    });
    return context;
  }

  /** 一个像铃片的声音：极短的起音 + 长衰减 */
  function tone(when, semitone, { bus = musicBus, gain = 0.14, duration = 1.8, type = "triangle" } = {}) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequencyOf(semitone), when);
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.exponentialRampToValueAtTime(gain, when + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    oscillator.connect(envelope);
    envelope.connect(bus);
    oscillator.start(when);
    oscillator.stop(when + duration + 0.08);
  }

  function schedulePhrase() {
    if (!context || !enabled) return;
    const start = context.currentTime + 0.12;
    for (let i = 0; i < STEPS_PER_PHRASE; i++) {
      // 每五拍空一拍，像有人在慢慢摇八音盒
      if ((i + phrase) % 5 === 4) continue;
      const moveOptions = [-1, 0, 1];
      step = Math.max(0, Math.min(SCALE.length - 1, step + moveOptions[Math.floor(Math.random() * moveOptions.length)]));
      const at = start + i * STEP_SECONDS;
      tone(at, SCALE[step], { gain: 0.12, duration: 1.7 });
      tone(at, SCALE[step] + 12, { gain: 0.045, duration: 0.9, type: "sine" });
    }
    // 一小节垫一层很轻的低音，撑住整个房间的空气
    tone(start, -12, { gain: 0.05, duration: STEPS_PER_PHRASE * STEP_SECONDS, type: "sine" });
    tone(start, -5, { gain: 0.035, duration: STEPS_PER_PHRASE * STEP_SECONDS, type: "sine" });
    phrase += 1;
  }

  function startMusic() {
    if (!ensureAudio()) return;
    if (context.state === "suspended") context.resume().catch(() => {});
    const now = context.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), now);
    musicBus.gain.exponentialRampToValueAtTime(MUSIC_LEVEL, now + 1.6);
    if (loopTimer) return;
    schedulePhrase();
    loopTimer = setInterval(schedulePhrase, STEPS_PER_PHRASE * STEP_SECONDS * 1000);
  }

  function stopMusic() {
    if (loopTimer) {
      clearInterval(loopTimer);
      loopTimer = null;
    }
    if (!context || !musicBus) return;
    const now = context.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), now);
    musicBus.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
  }

  function chime(semitones, { gap = 0.085, gain = 0.13, duration = 1.7, type = "triangle" } = {}) {
    if (!enabled || !ensureAudio()) return;
    const start = context.currentTime + 0.02;
    semitones.forEach((semitone, index) => {
      tone(start + index * gap, semitone, { bus: sfxBus, gain, duration, type });
    });
  }

  function setEnabled(next) {
    const value = Boolean(next);
    if (value === enabled) return enabled;
    enabled = value;
    if (enabled) startMusic();
    else stopMusic();
    onChange?.(enabled);
    return enabled;
  }

  return {
    isEnabled: () => enabled,
    setEnabled,
    toggle: () => setEnabled(!enabled),
    /** 打开礼盒：一串往上走的和弦 */
    playGift: () => chime([12, 16, 19, 24], { gap: 0.11, duration: 2.6, gain: 0.11 }),
    /** 回忆挂上树 */
    playUploaded: () => chime([19, 24, 28], { gap: 0.09, duration: 2, gain: 0.1 }),
    /** 装饰小苹果：音高随着小灯数量一点点往上爬 */
    playApple: count => chime([12 + (Math.max(0, count) * 2) % 14], { duration: 1.4, gain: 0.1 }),
    playStar: () => chime([24, 26], { gap: 0.12, duration: 1.6, gain: 0.08, type: "sine" })
  };
}
