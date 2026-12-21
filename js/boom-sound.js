/* Simple SMP — synthesised explosion sound (Web Audio, no audio files).
   Off until the visitor turns it on with the menu-bar toggle. */
(function (ns) {
  'use strict';

  const MASTER_VOLUME = 0.55;
  const RUMBLE_SECONDS = 0.9;
  const CRACK_SECONDS = 0.12;
  const THUMP_SECONDS = 0.5;
  const SILENT = 0.0001; // exponential ramps cannot reach zero

  function createNoiseBuffer(audio, seconds) {
    const length = Math.floor(audio.sampleRate * seconds);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      samples[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  ns.createBoomSound = function createBoomSound() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    let audio = null;
    let noise = null;
    let isEnabled = false;

    function ensureAudio() {
      if (!AudioContextClass) return null;
      if (!audio) {
        audio = new AudioContextClass();
        noise = createNoiseBuffer(audio, RUMBLE_SECONDS);
      }
      // iOS reports 'interrupted' after a call or a backgrounded tab.
      if (audio.state !== 'running') {
        audio.resume().catch(() => { /* stays silent until the next user gesture */ });
      }
      return audio;
    }

    function playNoise(out, start, seconds, filterType, fromHz, toHz, peak) {
      const source = audio.createBufferSource();
      source.buffer = noise;
      const filter = audio.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(fromHz, start);
      filter.frequency.exponentialRampToValueAtTime(toHz, start + seconds);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(SILENT, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(SILENT, start + seconds);
      source.connect(filter).connect(gain).connect(out);
      source.start(start, Math.random() * 0.2);
      source.stop(start + seconds);
    }

    function playThump(out, start, pitch) {
      const osc = audio.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120 * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(36 * pitch, start + 0.32);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(SILENT, start);
      gain.gain.exponentialRampToValueAtTime(1, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(SILENT, start + THUMP_SECONDS);
      osc.connect(gain).connect(out);
      osc.start(start);
      osc.stop(start + THUMP_SECONDS);
    }

    function play() {
      if (!isEnabled || !ensureAudio()) return;
      const start = audio.currentTime + 0.005;
      const pitch = 0.85 + Math.random() * 0.3; // every blast sounds a little different
      const out = audio.createGain();
      out.gain.value = MASTER_VOLUME;
      out.connect(audio.destination);

      playNoise(out, start, RUMBLE_SECONDS - 0.2, 'lowpass', 1600 * pitch, 90, 0.9);
      playNoise(out, start, CRACK_SECONDS, 'bandpass', 1100 * pitch, 500, 0.5);
      playThump(out, start, pitch);
    }

    function setEnabled(next) {
      isEnabled = Boolean(next) && Boolean(AudioContextClass);
      // Create/resume the context inside the click so browsers allow playback.
      if (isEnabled) ensureAudio();
      return isEnabled;
    }

    return { play, setEnabled, isSupported: Boolean(AudioContextClass) };
  };
})(window.SimpleSMP = window.SimpleSMP || {});
