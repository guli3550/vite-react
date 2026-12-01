import { useCallback, useEffect, useRef, useState } from "react";
import "./GlobalNewYearMusic.css";

const MUSIC_SRC = "/audio/gulii-market-new-year.mp3";
const TOGGLE_EVENT = "guli_new_year_music_toggle";

export function GlobalNewYearMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.45);
  const [needsTap, setNeedsTap] = useState(false);
  const pauseReasonsRef = useRef<Set<string>>(new Set());
  const resumeAfterPauseRef = useRef(false);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (pauseReasonsRef.current.size > 0) return;
    audio.volume = volume;
    try {
      await audio.play();
      setPlaying(true);
      setNeedsTap(false);
    } catch {
      setPlaying(false);
      setNeedsTap(true);
    }
  }, [volume]);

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

    audio.volume = volume;
    audio.loop = true;
    audio.preload = "auto";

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
          audio.volume = volume;
          void audio.play().catch(() => setNeedsTap(true));
        }
      }
    };

    const onPlay = () => { setPlaying(true); setNeedsTap(false); };
    const onPause = () => setPlaying(false);
    const onError = () => { setPlaying(false); setNeedsTap(true); };
    const onToggle = () => {
      if (!audio.paused) {
        audio.pause();
        setPlaying(false);
        return;
      }
      audio.volume = volume;
      void audio.play().then(() => {
        setPlaying(true);
        setNeedsTap(false);
      }).catch(() => {
        setPlaying(false);
        setNeedsTap(true);
      });
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("error", onError);
    window.addEventListener(TOGGLE_EVENT, onToggle);
    window.addEventListener("guli_music_pause_reason", onPauseReason);

    // Start only after the startup overlay is gone, so music belongs to the
    // storefront rather than the loading screen. Browser autoplay may be blocked.
    const onSplashFinished = () => { void play(); };
    window.addEventListener("guli_splash_finished", onSplashFinished, { once: true });

    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("error", onError);
      window.removeEventListener(TOGGLE_EVENT, onToggle);
      window.removeEventListener("guli_music_pause_reason", onPauseReason);
      window.removeEventListener("guli_splash_finished", onSplashFinished);
      // Do not pause here: this player is mounted at the storefront root and
      // intentionally survives the startup splash overlay disappearing.
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = volume;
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
          <span>{playing ? "Musiqa ijro etilmoqda" : needsTap ? "Musiqani yoqish" : "Yangi yil musiqasi"}</span>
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
