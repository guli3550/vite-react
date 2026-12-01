import { useCallback, useEffect, useRef, useState } from "react";
import "./GlobalNewYearMusic.css";

const MUSIC_SRC = "/audio/gulii-market-new-year.mp3";
const TOGGLE_EVENT = "guli_new_year_music_toggle";
const SPLASH_EVENT = "guli_splash_finished";

export function GlobalNewYearMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.45);
  const [needsTap, setNeedsTap] = useState(false);
  const volumeRef = useRef(0.45);
  const splashFinishedRef = useRef(false);
  const userGestureRef = useRef(false);
  const pauseReasonsRef = useRef<Set<string>>(new Set());
  const resumeAfterPauseRef = useRef(false);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || pauseReasonsRef.current.size > 0) return;
    audio.muted = false;
    audio.volume = volumeRef.current;
    try {
      await audio.play();
      setPlaying(true);
      setNeedsTap(false);
    } catch {
      setPlaying(false);
      setNeedsTap(true);
    }
  }, []);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      setPlaying(false);
      return;
    }
    void play();
  }, [play]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    audio.muted = true;

    const onPauseReason = (event: Event) => {
      const detail = (event as CustomEvent<{ reason?: string; paused?: boolean }>).detail;
      const reason = detail?.reason;
      if (!reason) return;
      if (detail.paused) {
        if (pauseReasonsRef.current.size === 0) {
          resumeAfterPauseRef.current = !audio.paused;
        }
        pauseReasonsRef.current.add(reason);
        if (!audio.paused) audio.pause();
      } else {
        pauseReasonsRef.current.delete(reason);
        if (pauseReasonsRef.current.size === 0 && resumeAfterPauseRef.current) {
          resumeAfterPauseRef.current = false;
          if (splashFinishedRef.current) {
            audio.muted = false;
            audio.volume = volumeRef.current;
            void audio.play().catch(() => setNeedsTap(true));
          }
        }
      }
    };

    const onPlay = () => { setPlaying(true); setNeedsTap(false); };
    const onPause = () => setPlaying(false);
    const onError = () => { setPlaying(false); setNeedsTap(true); };

    const onToggle = () => {
      if (pauseReasonsRef.current.size > 0) return;
      if (!audio.paused) {
        audio.pause();
        return;
      }
      audio.muted = false;
      audio.volume = volumeRef.current;
      void audio.play().catch(() => setNeedsTap(true));
    };

    // A muted start is permitted by most mobile browsers. Keep it silent on
    // the splash screen, then make it audible when the storefront is revealed.
    const startSilent = () => {
      void audio.play().then(() => {
        if (splashFinishedRef.current) {
          audio.muted = false;
          audio.volume = volumeRef.current;
        }
      }).catch(() => {
        // If even muted autoplay is blocked, wait for the first real user gesture.
        setNeedsTap(true);
      });
    };

    const onSplashFinished = () => {
      splashFinishedRef.current = true;
      if (pauseReasonsRef.current.size > 0) return;
      if (!audio.paused) {
        audio.muted = false;
        audio.volume = volumeRef.current;
        setNeedsTap(false);
      } else if (userGestureRef.current) {
        void play();
      } else {
        setNeedsTap(true);
      }
    };

    // If browser policy blocks audible autoplay, the first normal interaction
    // anywhere in the storefront starts the soundtrack (no separate music-button tap).
    const onFirstGesture = () => {
      userGestureRef.current = true;
      if (!splashFinishedRef.current || pauseReasonsRef.current.size > 0) return;
      if (audio.paused || audio.muted) {
        audio.muted = false;
        audio.volume = volumeRef.current;
        void audio.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
      }
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("error", onError);
    window.addEventListener(TOGGLE_EVENT, onToggle);
    window.addEventListener("guli_music_pause_reason", onPauseReason);
    window.addEventListener(SPLASH_EVENT, onSplashFinished, { once: true });
    document.addEventListener("pointerdown", onFirstGesture, true);
    document.addEventListener("touchstart", onFirstGesture, true);
    document.addEventListener("keydown", onFirstGesture, true);

    startSilent();

    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("error", onError);
      window.removeEventListener(TOGGLE_EVENT, onToggle);
      window.removeEventListener("guli_music_pause_reason", onPauseReason);
      window.removeEventListener(SPLASH_EVENT, onSplashFinished);
      document.removeEventListener("pointerdown", onFirstGesture, true);
      document.removeEventListener("touchstart", onFirstGesture, true);
      document.removeEventListener("keydown", onFirstGesture, true);
    };
  }, [play]);

  useEffect(() => {
    volumeRef.current = volume;
    const audio = audioRef.current;
    if (audio && !audio.muted) audio.volume = volume;
  }, [volume]);

  return (
    <>
      <audio ref={audioRef} src={MUSIC_SRC} preload="auto" loop />
      <div className={`guliGlobalMusic${playing ? " isPlaying" : ""}`} role="group" aria-label="GULI MARKET yangi yil musiqasi">
        <button
          type="button"
          className="guliGlobalMusicToggle"
          onClick={toggle}
          aria-label={playing ? "Musiqani o‘chirish" : "Musiqani yoqish"}
          aria-pressed={playing}
          title={playing ? "Musiqani o‘chirish" : "Musiqani yoqish"}
        >
          <span aria-hidden="true">{playing ? "♫" : "♪"}</span>
          <span>{playing ? "Musiqa ijro etilmoqda" : needsTap ? "Sayt bilan o‘zaro aloqada bo‘ling — musiqa boshlanadi" : "Yangi yil musiqasi"}</span>
        </button>
        <label className="guliGlobalMusicVolume" aria-label="Musiqa ovoz balandligi">
          <span aria-hidden="true">🔈</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            aria-label="Musiqa ovoz balandligi"
          />
        </label>
      </div>
    </>
  );
}

export default GlobalNewYearMusic;
