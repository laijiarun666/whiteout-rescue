// audio.js — every sound is synthesised: a radial engine that follows the
// throttle, wind over the airframe, radio chirps and a small brave tune on
// the menu. No audio files, nothing to download.

export class RescueAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = 0;
    this.note = 0;
  }

  // Browsers insist on a gesture first; the first key or click wakes her up.
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a growling lowpass, plus exhaust noise.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    this.oscA.connect(engineFilter); this.oscB.connect(engineFilter);
    engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.oscA.start(); this.oscB.start();
    this.engineFilter = engineFilter;

    // Wind: looped noise, band-passed, louder with speed and storm.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noise;
    const windSrc = ctx.createBufferSource(); windSrc.buffer = noise; windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    windSrc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  // Called every frame with the plane's state; cheap parameter ramps only.
  fly(plane, weather, playing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = playing ? 26 + plane.throttle * 58 + plane.speed * 0.12 : 0;
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm * 0.5 + 1.5, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + plane.throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(playing ? 0.028 + plane.throttle * 0.075 : 0, t, 0.12);
    const wind = playing ? Math.min(0.16, plane.speed * 0.0016 + weather.gust * 0.008) : 0.012;
    this.windGain.gain.setTargetAtTime(wind, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(500 + plane.speed * 9, t, 0.2);
  }

  tone(freq, dur, type = 'sine', gain = 0.12, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  chirp() { this.tone(1180, 0.09, 'square', 0.045); this.tone(1560, 0.12, 'square', 0.04, 0.09); }
  success() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.13, i * 0.11)); }
  thud() { this.tone(74, 0.32, 'sine', 0.3); this.tone(49, 0.45, 'sine', 0.24, 0.03); }
  alarm() { this.tone(880, 0.14, 'square', 0.05); this.tone(880, 0.14, 'square', 0.05, 0.2); }
  crateAway() { this.tone(340, 0.2, 'triangle', 0.1); this.tone(210, 0.3, 'triangle', 0.08, 0.12); }

  // A slow pentatonic figure over the menu and the debrief — plucked, sparse.
  music(dt, active) {
    if (!this.ctx || !active) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.62;
    const scale = [262, 294, 330, 392, 440, 523, 587, 659];
    const pattern = [0, 2, 4, 5, 4, 2, 1, 2, 0, 2, 4, 7, 5, 4, 2, 1];
    const f = scale[pattern[this.note++ % pattern.length]];
    this.tone(f, 1.15, 'triangle', 0.055);
    if (this.note % 8 === 1) this.tone(f / 2, 2.2, 'sine', 0.05);
  }
}
