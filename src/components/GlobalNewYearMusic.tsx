import { useCallback, useEffect, useRef, useState } from "react";
import "./GlobalNewYearMusic.css";

const MUSIC_SRC = "/audio/gulii-market-new-year.mp3";
const TOGGLE_EVENT = "guli_new_year_music_toggle";
const SPLASH_EVENT = "guli_splash_finished";

export function GlobalNewYearMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.45);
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

    } catch {
      setPlaying(false);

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
            void audio.play().catch(() => {});
          }
        }
      }
    };

    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onError = () => setPlaying(false);

    const onToggle = () => {
      if (pauseReasonsRef.current.size > 0) return;
      if (!audio.paused) {
        audio.pause();
        return;
      }
      audio.muted = false;
      audio.volume = volumeRef.current;
      void audio.play().catch(() => {});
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

      });
    };

    const onSplashFinished = () => {
      splashFinishedRef.current = true;
      if (pauseReasonsRef.current.size > 0) return;
      if (!audio.paused) {
        audio.muted = false;
        audio.volume = volumeRef.current;

      } else if (userGestureRef.current) {
        void play();
      } else {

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
        void audio.play().then(() => {}).catch(() => {});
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

  useEffect(() => {
    if (!expanded) return;
    const onOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !panelRef.current?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener("pointerdown", onOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", onOutsidePointer, true);
  }, [expanded]);

  return (
    <>
      <audio ref={audioRef} src={MUSIC_SRC} preload="auto" loop />
      <div ref={panelRef} className={`guliGlobalMusic${playing ? " isPlaying" : ""}${expanded ? " isExpanded" : ""}`}
        role="group" aria-label="GULI MARKET yangi yil musiqasi"
        onPointerDown={(event) => event.stopPropagation()}>
        {!expanded ? (
          <button type="button" className="guliMusicSticker" onClick={() => setExpanded(true)}
            aria-label="Musiqa sozlamalarini ochish" title="Musiqa">
            <span aria-hidden="true">♫</span>
            {playing ? <i className="guliMusicStickerPulse" /> : null}
          </button>
        ) : (
          <div className="guliMusicExpandedPanel">
            <div className="guliMusicVolumeCard">
              <div className="guliMusicCardHeader" aria-hidden="true"><i /><i /><i /></div>
              <label className="guliMusicVerticalVolume" aria-label="Musiqa ovozi">
                <input type="range" min="0" max="1" step="0.05" value={volume}
                  onChange={(event) => setVolume(Number(event.target.value))} style={{ "--volume-level": `${volume * 100}%` } as React.CSSProperties} aria-label="Musiqa ovozi" />
              </label>
              <span className="guliMusicNote" aria-hidden="true">♫</span>
            </div>
            <button type="button" className={`guliMusicPowerButton${playing ? " isOn" : ""}`}
              onClick={toggle} aria-label={playing ? "Musiqani o‘chirish" : "Musiqani yoqish"}
              aria-pressed={playing}>
              <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5c-7.2 0-12 5.8-12 13v7.2c0 2.2-.8 4.2-2.3 5.8L5 36h38l-4.7-5c-1.5-1.6-2.3-3.6-2.3-5.8V18C36 10.8 31.2 5 24 5Zm-4 34a4 4 0 0 0 8 0h-8Z" fill="currentColor"/></svg>
            </button>
          </div>
        )}
      </div>
    </>
  );
}

export default GlobalNewYearMusic;
