/**
 * Original GULI MARKET New Year splash melody.
 * Generated in-browser with Web Audio API; no external audio file or service.
 * Audio starts only after a user gesture, as required by mobile browsers.
 */
export function startNewYearSplashMusic(): () => void {
  const AudioContextCtor = window.AudioContext;
  if (!AudioContextCtor) return () => {};

  let context: AudioContext;
  try {
    context = new AudioContextCtor();
  } catch {
    return () => {};
  }

  let stopped = false;
  let step = 0;
  const beatMs = 430;
  const master = context.createGain();
  master.gain.value = 0.16;
  master.connect(context.destination);

  // A gentle, original major-key holiday phrase with bell-like upper notes.
  const melody = [
    72, 76, 79, 84, 83, 79, 76, 72,
    74, 77, 81, 86, 84, 81, 77, 74,
    76, 79, 83, 88, 86, 83, 79, 76,
    79, 83, 86, 91, 88, 86, 83, 79,
  ];
  const bass = [48, 55, 53, 60];

  const playNote = (midi: number, startAt: number, duration: number, volume: number, type: OscillatorType) => {
    if (stopped || context.state === "closed") return;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), startAt);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), startAt + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.04);
  };

  const tick = () => {
    if (stopped || context.state === "closed") return;
    const now = context.currentTime + 0.025;
    const note = melody[step % melody.length];
    playNote(note, now, 0.34, 0.22, "sine");
    // A quiet upper harmonic gives the melody a soft festive bell shimmer.
    playNote(note + 12, now + 0.012, 0.22, 0.055, "triangle");

    if (step % 8 === 0) {
      const chordRoot = bass[Math.floor(step / 8) % bass.length];
      playNote(chordRoot, now, 1.15, 0.09, "triangle");
      playNote(chordRoot + 7, now + 0.015, 0.9, 0.035, "sine");
    }
    step += 1;
  };

  void context.resume().catch(() => {});
  tick();
  const timer = window.setInterval(tick, beatMs);

  return () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    master.gain.setTargetAtTime(0.0001, context.currentTime, 0.04);
    window.setTimeout(() => {
      void context.close().catch(() => {});
    }, 180);
  };
}
