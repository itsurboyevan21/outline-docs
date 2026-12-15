import { Random, createRandom } from './random';

/**
 * The music of the focus mode: a slow lo-fi loop synthesised in the browser
 * with the Web Audio API. Nothing is downloaded and no recording is played,
 * so there is no track to license: chords, drums and crackle are all generated
 * here.
 */

export type LofiEventKind =
  'chord' | 'bass' | 'kick' | 'snare' | 'hat' | 'melody';

export interface LofiEvent {
  kind: LofiEventKind;
  /** Position in the bar, in beats (0 to 4). */
  beat: number;
  /** MIDI notes; empty for the drums. */
  notes: number[];
  /** 0 to 1 */
  velocity: number;
  /** Length in beats. */
  length: number;
}

interface Chord {
  bass: number;
  notes: number[];
}

export const BEATS_PER_BAR = 4;
export const TEMPO_BPM = 72;
/** How late the off-beat eighth notes land: 0.5 is straight. */
const SWING = 0.58;

const DM9: Chord = { bass: 38, notes: [53, 57, 60, 64] };
const G13: Chord = { bass: 43, notes: [53, 57, 59, 64] };
const CMAJ9: Chord = { bass: 36, notes: [52, 55, 59, 62] };
const AM9: Chord = { bass: 33, notes: [55, 59, 60, 64] };
const FMAJ7: Chord = { bass: 41, notes: [57, 60, 64, 67] };
const EM7: Chord = { bass: 40, notes: [55, 59, 62, 64] };

/** One chord per bar: two turns of the first line, then two of the second. */
const PROGRESSION: Chord[] = [
  ...[DM9, G13, CMAJ9, AM9],
  ...[DM9, G13, CMAJ9, AM9],
  ...[FMAJ7, EM7, DM9, CMAJ9],
  ...[FMAJ7, EM7, DM9, G13],
];

/** C major pentatonic, the notes that sit well on every chord above. */
const MELODY_SCALE = [67, 69, 72, 74, 76, 79, 81, 84];

const swung = (eighth: number) =>
  Math.floor(eighth / 2) + (eighth % 2 === 0 ? 0 : SWING);

/**
 * The notes of one bar. Deterministic for a given bar number and seed, which
 * keeps the loop recognisable while the melody still wanders.
 */
export const buildBar = (bar: number, seed = 1): LofiEvent[] => {
  const random: Random = createRandom(seed * 1000003 + bar);
  const chord = PROGRESSION[bar % PROGRESSION.length];
  const events: LofiEvent[] = [];

  events.push({
    kind: 'chord',
    beat: 0,
    notes: chord.notes,
    velocity: 0.8,
    length: 3.6,
  });
  if (random() < 0.5) {
    events.push({
      kind: 'chord',
      beat: 2 + SWING,
      notes: chord.notes.slice(1),
      velocity: 0.45,
      length: 1.3,
    });
  }

  events.push({
    kind: 'bass',
    beat: 0,
    notes: [chord.bass],
    velocity: 0.9,
    length: 1.6,
  });
  events.push({
    kind: 'bass',
    beat: 2 + SWING,
    notes: [chord.bass + (random() < 0.3 ? 12 : 0)],
    velocity: 0.7,
    length: 1.2,
  });

  events.push({ kind: 'kick', beat: 0, notes: [], velocity: 1, length: 0 });
  events.push({
    kind: 'kick',
    beat: 2 + SWING,
    notes: [],
    velocity: 0.85,
    length: 0,
  });
  if (random() < 0.3) {
    events.push({
      kind: 'kick',
      beat: 1 + SWING,
      notes: [],
      velocity: 0.6,
      length: 0,
    });
  }
  events.push({ kind: 'snare', beat: 1, notes: [], velocity: 0.9, length: 0 });
  events.push({ kind: 'snare', beat: 3, notes: [], velocity: 1, length: 0 });

  for (let eighth = 0; eighth < BEATS_PER_BAR * 2; eighth++) {
    if (random() < 0.9) {
      events.push({
        kind: 'hat',
        beat: swung(eighth),
        notes: [],
        velocity: eighth % 2 === 0 ? 0.5 + random() * 0.2 : 0.9,
        length: 0,
      });
    }
  }

  // A sparse melody that moves by small steps, and rests one bar in four
  if (bar % 4 !== 3) {
    let degree = 2 + Math.floor(random() * 4);
    for (let eighth = 0; eighth < BEATS_PER_BAR * 2; eighth++) {
      if (random() < 0.3) {
        degree = Math.max(
          0,
          Math.min(
            MELODY_SCALE.length - 1,
            degree + Math.floor(random() * 5) - 2,
          ),
        );
        events.push({
          kind: 'melody',
          beat: swung(eighth),
          notes: [MELODY_SCALE[degree]],
          velocity: 0.5 + random() * 0.3,
          length: 1 + random(),
        });
      }
    }
  }

  return events.sort((a, b) => a.beat - b.beat);
};

const frequency = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

const FADE_SECONDS = 0.6;
/** How far ahead the notes are handed to the audio clock. */
const SCHEDULE_AHEAD_SECONDS = 1;
const SCHEDULER_INTERVAL_MS = 200;

export class LofiPlayer {
  private context: AudioContext | undefined;
  private master: GainNode | undefined;
  private music: AudioNode | undefined;
  private echo: AudioNode | undefined;
  private wobble: GainNode | undefined;
  private noise: AudioBuffer | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private bar = 0;
  private nextBarTime = 0;
  private volume = 0.6;
  private muted = false;
  private readonly seed = 1 + Math.floor(Math.random() * 1000);

  get isPlaying() {
    return !!this.context;
  }

  /**
   * Must be called from a user gesture (a click, a key press): browsers keep
   * an audio context silent otherwise.
   */
  start() {
    if (this.context || typeof AudioContext === 'undefined') {
      return;
    }

    const context = new AudioContext();
    this.context = context;

    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    this.master = master;

    // Everything musical goes through a low-pass: the "old tape" colour
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.ratio.value = 3;
    compressor.connect(master);
    const tape = context.createBiquadFilter();
    tape.type = 'lowpass';
    tape.frequency.value = 2800;
    tape.Q.value = 0.4;
    tape.connect(compressor);
    this.music = tape;

    const delay = context.createDelay(1);
    delay.delayTime.value = (60 / TEMPO_BPM) * 0.75;
    const feedback = context.createGain();
    feedback.gain.value = 0.32;
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(tape);
    this.echo = delay;

    // A slow pitch drift shared by every note, like a tired tape motor
    const lfo = context.createOscillator();
    lfo.frequency.value = 0.31;
    const wobble = context.createGain();
    wobble.gain.value = 9;
    lfo.connect(wobble);
    lfo.start();
    this.wobble = wobble;

    this.noise = this.createNoise(context);
    this.startCrackle(context, master);

    this.bar = 0;
    this.nextBarTime = context.currentTime + 0.15;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), SCHEDULER_INTERVAL_MS);
    this.applyVolume(1.5);
    void context.resume();
  }

  stop() {
    const { context, master } = this;
    if (!context) {
      return;
    }
    clearInterval(this.timer);
    this.timer = undefined;
    this.context = undefined;
    this.master = undefined;
    this.music = undefined;
    this.echo = undefined;
    this.wobble = undefined;
    this.noise = undefined;

    if (master) {
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
    }
    setTimeout(
      () => {
        void context.close().catch(() => undefined);
      },
      FADE_SECONDS * 1000 + 100,
    );
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyVolume(0.25);
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyVolume(0.1);
  }

  private applyVolume(fadeSeconds: number) {
    const { context, master } = this;
    if (!context || !master) {
      return;
    }
    const now = context.currentTime;
    // Squared: a linear slider sounds too loud too early
    const target = this.muted ? 0 : this.volume * this.volume * 0.9;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(target, now + fadeSeconds);
  }

  private createNoise(context: AudioContext) {
    const buffer = context.createBuffer(
      1,
      context.sampleRate * 2,
      context.sampleRate,
    );
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) {
      samples[index] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Vinyl crackle: a faint hiss with a few random clicks, looped. */
  private startCrackle(context: AudioContext, output: AudioNode) {
    const seconds = 6;
    const buffer = context.createBuffer(
      1,
      context.sampleRate * seconds,
      context.sampleRate,
    );
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) {
      samples[index] = (Math.random() * 2 - 1) * 0.012;
      if (Math.random() < 0.00035) {
        samples[index] += (Math.random() * 2 - 1) * 0.35;
      }
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = 0.3;
    source.connect(filter);
    filter.connect(output);
    source.start();
  }

  private schedule() {
    const { context } = this;
    if (!context) {
      return;
    }
    const beatSeconds = 60 / TEMPO_BPM;
    // A tab that was asleep must not replay everything it missed
    if (this.nextBarTime < context.currentTime - 0.1) {
      this.nextBarTime = context.currentTime + 0.05;
    }
    while (this.nextBarTime < context.currentTime + SCHEDULE_AHEAD_SECONDS) {
      for (const event of buildBar(this.bar, this.seed)) {
        this.play(
          event,
          this.nextBarTime + event.beat * beatSeconds,
          beatSeconds,
        );
      }
      this.bar += 1;
      this.nextBarTime += BEATS_PER_BAR * beatSeconds;
    }
  }

  private play(event: LofiEvent, time: number, beatSeconds: number) {
    switch (event.kind) {
      case 'chord':
        event.notes.forEach((note, index) => {
          // Slightly rolled, as a hand would
          this.playKey(
            note,
            time + index * 0.022,
            event.length * beatSeconds,
            event.velocity * 0.11,
          );
        });
        break;
      case 'melody':
        this.playKey(
          event.notes[0],
          time,
          event.length * beatSeconds,
          event.velocity * 0.1,
          true,
        );
        break;
      case 'bass':
        this.playBass(
          event.notes[0],
          time,
          event.length * beatSeconds,
          event.velocity,
        );
        break;
      case 'kick':
        this.playKick(time, event.velocity);
        break;
      case 'snare':
        this.playNoise(time, event.velocity * 0.16, 0.17, 'bandpass', 1700);
        break;
      case 'hat':
        this.playNoise(time, event.velocity * 0.045, 0.045, 'highpass', 6500);
        break;
    }
  }

  /** A soft electric-piano-like tone: a triangle and a quiet octave above. */
  private playKey(
    note: number,
    time: number,
    seconds: number,
    level: number,
    withEcho = false,
  ) {
    const { context, music, echo, wobble } = this;
    if (!context || !music) {
      return;
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(level * 0.35, time + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + seconds);
    gain.connect(music);
    if (withEcho && echo) {
      const send = context.createGain();
      send.gain.value = 0.45;
      gain.connect(send);
      send.connect(echo);
    }

    [
      { type: 'triangle' as const, ratio: 1, level: 1 },
      { type: 'sine' as const, ratio: 2, level: 0.25 },
    ].forEach((partial) => {
      const oscillator = context.createOscillator();
      oscillator.type = partial.type;
      oscillator.frequency.value = frequency(note) * partial.ratio;
      wobble?.connect(oscillator.detune);
      const partialGain = context.createGain();
      partialGain.gain.value = partial.level;
      oscillator.connect(partialGain);
      partialGain.connect(gain);
      oscillator.start(time);
      oscillator.stop(time + seconds + 0.05);
    });
  }

  private playBass(note: number, time: number, seconds: number, level: number) {
    const { context, music } = this;
    if (!context || !music) {
      return;
    }
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency(note);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level * 0.32, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + seconds);
    oscillator.connect(gain);
    gain.connect(music);
    oscillator.start(time);
    oscillator.stop(time + seconds + 0.05);
  }

  private playKick(time: number, level: number) {
    const { context, music } = this;
    if (!context || !music) {
      return;
    }
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(115, time);
    oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    const gain = context.createGain();
    gain.gain.setValueAtTime(level * 0.55, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
    oscillator.connect(gain);
    gain.connect(music);
    oscillator.start(time);
    oscillator.stop(time + 0.35);
  }

  private playNoise(
    time: number,
    level: number,
    seconds: number,
    type: BiquadFilterType,
    filterFrequency: number,
  ) {
    const { context, music, noise } = this;
    if (!context || !music || !noise) {
      return;
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFrequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(music);
    source.start(time, Math.random() * 1.5, seconds + 0.05);
  }
}
