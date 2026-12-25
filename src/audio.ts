// Ses katmanı: sentezlenmiş darbeleri hız, yön ve uzaklığa göre çalar. Dosya kullanmaz.
import { ballHit, bedHit, cueHit, cushionHit, jawHit, missHit, pocketHit, roomIR } from './synth';
const VB = [0.15, 0.45, 1.1, 2.4, 4.5, 8], VC = [0.4, 1.2, 3, 6.5];
const near = (a: number[], v: number) => { let b = 0; for (let i = 1; i < a.length; i++) if (Math.abs(Math.log(a[i] / v)) < Math.abs(Math.log(a[b] / v))) b = i; return b; };

export class Sound {
  ctx: AudioContext | null = null; private out!: GainNode; private wet!: GainNode; private roll!: GainNode; private rollF!: BiquadFilterNode;
  private buf: Record<string, AudioBuffer[]> = {}; volume = 0.8; private R = 0.0308; private m = 0.21; private net = false; private last = '';
  /** Masadaki topun yarıçapı ve kütlesi sesin tonunu belirler */
  table(R: number, m: number, net: boolean) { const k = `${R},${m},${net}`; if (k === this.last) return; this.last = k; this.R = R; this.m = m; this.net = net; if (this.ctx) this.bank(); }
  private bank() {
    const c = this.ctx!, sr = c.sampleRate, r = Math.random, wrap = (d: Float32Array) => { const b = c.createBuffer(1, d.length, sr); b.getChannelData(0).set(d); return b; };
    VB.forEach((v, i) => (this.buf['ball' + i] = [0.95, 0.8, 0.62, 0.45].map(a => wrap(ballHit(sr, v, this.R, this.m, a, r)))));
    VC.forEach((v, i) => { this.buf['cushion' + i] = [0, 1, 2].map(() => wrap(cushionHit(sr, v, r))); this.buf['cue' + i] = [0, 1, 2].map(() => wrap(cueHit(sr, v, this.R, r))); });
    this.buf.pocket = [0, 1, 2, 3].map(() => wrap(pocketHit(sr, this.net, r)));
    if (!this.buf.bed) { this.buf.bed = [0, 1, 2].map(() => wrap(bedHit(sr, r))); this.buf.jaw = [0, 1, 2].map(() => wrap(jawHit(sr, r))); this.buf.miss = [0, 1].map(() => wrap(missHit(sr, r))); }
  }
  /** İlk kullanıcı hareketinde çağrılır */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    this.graph(this.ctx); this.bank();
  }
  /** Ses yolu: kuru + salon yankısı, sonda tepe sınırlayıcı */
  private graph(c: AudioContext) {
    const sr = c.sampleRate; this.out = c.createGain(); this.out.gain.value = this.volume;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -5; lim.knee.value = 5; lim.ratio.value = 12; lim.attack.value = 0.001; lim.release.value = 0.06; const soft = c.createWaveShaper(), cv0 = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = ((i - 1024) / 1024) * 4, m = Math.abs(x); cv0[i] = Math.sign(x) * (m < 0.6 ? m : 0.6 + 0.37 * Math.tanh((m - 0.6) / 0.37)); } soft.curve = cv0; soft.oversample = '2x';
    const pre = c.createGain(); pre.gain.value = 0.25; this.out.connect(lim); lim.connect(pre); pre.connect(soft); soft.connect(c.destination);
    const ir = c.createBuffer(2, Math.floor(sr * 0.55), sr); for (const k of [0, 1]) ir.getChannelData(k).set(roomIR(sr, k, Math.random));
    const cv = c.createConvolver(); cv.normalize = false; cv.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 1; this.wet.connect(cv); cv.connect(this.out);
    const tone = (f: [number, number, number][], dur: number) => { const b = c.createBuffer(1, Math.floor(sr * dur), sr), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) { const t = i / sr; for (const [h, dc, a] of f) d[i] += a * Math.sin(6.2832 * h * t) * Math.exp(-t / dc) * Math.min(1, t / 0.0008); } return [b]; };
    this.buf.ui = tone([[1500, 0.006, 0.3], [2600, 0.003, 0.15]], 0.05); this.buf.good = tone([[660, 0.16, 0.22], [990, 0.13, 0.16], [1320, 0.09, 0.08]], 0.6);
    // yuvarlanma: çuha üstünde boğuk uğultu
    const rb = c.createBuffer(1, sr * 3, sr), rd = rb.getChannelData(0); let br = 0; for (let i = 0; i < rd.length; i++) { br += (Math.random() * 2 - 1) * 0.08; br *= 0.985; rd[i] = br * Math.min(1, i / 2000, (rd.length - i) / 2000); }
    const rs = c.createBufferSource(); rs.buffer = rb; rs.loop = true; this.rollF = c.createBiquadFilter(); this.rollF.type = 'bandpass'; this.rollF.frequency.value = 260; this.rollF.Q.value = 0.5;
    this.roll = c.createGain(); this.roll.gain.value = 0; rs.connect(this.rollF); this.rollF.connect(this.roll); this.roll.connect(this.out); rs.start();
  }
  setVolume(v: number) { this.volume = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  /** when: şu andan kaç saniye sonra, wet: yankı payı */
  play(name: string, gain: number, pan = 0, rate = 1, when = 0, wet = 0.5) {
    const c = this.ctx, L = this.buf[name]; if (!c || !L || gain < 0.003) return;
    const s = c.createBufferSource(); s.buffer = L[Math.floor(Math.random() * L.length)]; s.playbackRate.value = rate * (0.985 + Math.random() * 0.03);
    const g = c.createGain(); g.gain.value = Math.min(1.6, gain); const p = c.createStereoPanner(); p.pan.value = Math.max(-0.75, Math.min(0.75, pan)); const w = c.createGain(); w.gain.value = wet;
    s.connect(g); g.connect(p); p.connect(this.out); p.connect(w); w.connect(this.wet); s.start(c.currentTime + when); s.onended = () => { w.disconnect(); p.disconnect(); };
  }
  /** v: çarpma hızı m/s, dist: kameraya uzaklık m */
  hit(type: string, v: number, pan: number, dist = 1.5, when = 0) {
    const k = 1 / (0.75 + dist * 0.17), wet = 0.34 + Math.min(0.5, dist * 0.10);
    if (type === 'ball') { const i = near(VB, v); this.play('ball' + i, 1.5 * Math.pow(v / 6, 0.82) * k, pan, Math.pow(v / VB[i], 0.12), when, wet); }
    else if (type === 'cushion') { const i = near(VC, v); this.play('cushion' + i, 0.62 * Math.pow(v / 5, 1.05) * k, pan, 1, when, wet); }
    else if (type === 'strike') { const i = near(VC, v); this.play('cue' + i, (0.07 + 0.62 * Math.pow(v / 7, 0.85)) * k, pan, 1, when, wet); }
    else if (type === 'pocket') this.play('pocket', (0.32 + Math.min(0.4, v * 0.12)) * k, pan, 1, when, wet);
    else if (type === 'miscue') this.play('miss', 0.42 * k, pan, 1, when, wet);
    else if (type === 'bed' || type === 'off') this.play('bed', (0.6 * Math.pow(v / 3, 1.05) + (type === 'off' ? 0.5 : 0)) * k, pan, 1, when, wet);
    else if (type === 'rattle') this.play('jaw', 0.6 * (v / 4) * k, pan, 1, when, wet);
  }
  rolling(sum: number) { if (!this.ctx) return; const t = this.ctx.currentTime; this.roll.gain.setTargetAtTime(Math.min(0.3, Math.pow(sum, 1.1) * 0.05), t, 0.05); this.rollF.frequency.setTargetAtTime(170 + Math.min(420, sum * 55), t, 0.08); }
}
