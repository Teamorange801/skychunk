// Generative calming music: soft pads, pentatonic plucks, gentle wind and birds.
// Everything is synthesized with WebAudio — no audio files or network requests.

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Slow, happy progression in C major / A minor pentatonic land.
const CHORDS = [
  { root: 36, notes: [48, 52, 55, 59, 62] }, // Cmaj9
  { root: 33, notes: [45, 48, 52, 57, 59] }, // Am9
  { root: 29, notes: [41, 48, 52, 53, 60] }, // Fmaj9-ish
  { root: 31, notes: [43, 47, 50, 55, 59] }, // G
];
const MELODY = [60, 62, 64, 67, 69, 72, 74, 76, 79];

export class CalmMusic {
  constructor() {
    this.ctx = null;
    this.playing = false;
    this.started = false;
    this.chordIndex = 0;
    this.melodyIndex = 4;
    this.timers = [];
    this.padNodes = [];
  }

  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    const ctx = this.ctx = new AC();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.ratio.value = 4;
    compressor.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.62;
    this.master.connect(compressor);

    this.bus = ctx.createGain();
    this.bus.connect(this.master);

    // Convolver reverb generated at runtime (soft hall).
    const irLength = Math.floor(ctx.sampleRate * 2.8);
    const ir = ctx.createBuffer(2, irLength, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < irLength; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLength, 2.4);
      }
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 0.5;
    this.reverb.connect(reverbGain).connect(this.master);

    // Gentle dotted-feel echo for plucks.
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = 0.38;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = "lowpass";
    delayFilter.frequency.value = 1800;
    this.delay.connect(delayFilter).connect(feedback).connect(this.delay);
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.22;
    this.delay.connect(delayWet).connect(this.master);

    this.startWind();
  }

  send(node, amount = 1) {
    const dry = node.connect(this.bus);
    const rev = this.ctx.createGain(); rev.gain.value = 0.55 * amount;
    node.connect(rev).connect(this.reverb);
    const del = this.ctx.createGain(); del.gain.value = 0.35 * amount;
    node.connect(del).connect(this.delay);
    return dry;
  }

  startWind() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // soften into breeze
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    src.connect(filter).connect(gain).connect(this.bus);
    src.start();

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.016;
    lfo.connect(lfoGain).connect(gain.gain);
    lfo.start();
  }

  pluck(freq, { gain = 0.11, decay = 2.2, when = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(gain, t + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    this.send(out, 0.9);

    const partials = [[1, 1, "triangle"], [2, 0.32, "sine"], [3, 0.08, "sine"]];
    for (const [mult, amp, type] of partials) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.value = amp;
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + decay + 0.05);
    }
  }

  pad(chord) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Fade the old pad out over ~2.5s.
    for (const nodes of this.padNodes) {
      nodes.gain.gain.cancelScheduledValues(now);
      nodes.gain.gain.setValueAtTime(nodes.gain.gain.value, now);
      nodes.gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
      nodes.oscs.forEach((o) => o.stop(now + 2.6));
    }
    this.padNodes = [];

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 3.2);
    this.send(gain, 0.55);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    filter.connect(gain);

    const oscs = chord.notes.map((n, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 ? "sine" : "triangle";
      osc.frequency.value = midi(n);
      osc.detune.value = rand(-5, 5);
      osc.connect(filter);
      osc.start(now);
      return osc;
    });
    this.padNodes.push({ gain, oscs });

    // One very soft root at the start of the chord.
    this.pluck(midi(chord.root + 12), { gain: 0.055, decay: 4.5 });
  }

  birdChirp() {
    if (!this.ctx || !this.playing) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.05;
    const base = rand(2500, 3400);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    const gain = ctx.createGain();
    gain.gain.value = 0;
    this.send(gain, 0.35);
    osc.connect(gain);

    const chirps = 2 + Math.floor(Math.random() * 3);
    let at = t;
    for (let i = 0; i < chirps; i++) {
      osc.frequency.setValueAtTime(base * rand(0.95, 1.12), at);
      osc.frequency.exponentialRampToValueAtTime(base * rand(1.1, 1.35), at + 0.07);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, at + 0.13);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.018, at + 0.02);
      gain.gain.linearRampToValueAtTime(0, at + 0.14);
      at += rand(0.16, 0.26);
    }
    osc.start(t);
    osc.stop(at + 0.05);
  }

  scheduleMelody() {
    const tick = () => {
      if (!this.playing) return;
      // Random walk on the pentatonic ladder keeps it calm and unlooped-feeling.
      this.melodyIndex = Math.max(
        0,
        Math.min(MELODY.length - 1, this.melodyIndex + pick([-2, -1, -1, 0, 1, 1, 2])),
      );
      if (Math.random() > 0.18) {
        this.pluck(midi(MELODY[this.melodyIndex]), { gain: rand(0.06, 0.115) });
        if (Math.random() > 0.72) {
          this.pluck(midi(MELODY[this.melodyIndex] + pick([-5, -7, 7])), {
            gain: 0.035,
            decay: 1.6,
            when: rand(0.18, 0.42),
          });
        }
      }
      this.timers.push(setTimeout(tick, rand(1700, 3600)));
    };
    this.timers.push(setTimeout(tick, 900));
  }

  scheduleBirds() {
    const tick = () => {
      if (!this.playing) return;
      if (Math.random() > 0.3) this.birdChirp();
      this.timers.push(setTimeout(tick, rand(9000, 26000)));
    };
    this.timers.push(setTimeout(tick, rand(5000, 12000)));
  }

  scheduleChords() {
    const tick = () => {
      if (!this.playing) return;
      this.chordIndex = (this.chordIndex + 1) % CHORDS.length;
      this.pad(CHORDS[this.chordIndex]);
      this.timers.push(setTimeout(tick, 11000));
    };
    this.timers.push(setTimeout(tick, 11000));
  }

  async start() {
    this.ensure();
    if (!this.ctx) return false;
    await this.ctx.resume();
    this.playing = true;
    if (!this.started) {
      this.started = true;
      this.pad(CHORDS[this.chordIndex]);
      this.scheduleMelody();
      this.scheduleBirds();
      this.scheduleChords();
    }
    return true;
  }

  async toggle() {
    this.ensure();
    if (!this.ctx) return false;
    if (this.playing) {
      this.playing = false;
      this.timers.forEach(clearTimeout);
      this.timers = [];
      this.started = false;
      await this.ctx.suspend();
      return false;
    }
    await this.start();
    return true;
  }
}
