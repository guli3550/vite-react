import { useEffect, useRef, useState } from "react";
import { Truck, ShieldCheck, Gift } from "lucide-react";
import { GULI_LOGO_BASE64 } from "../utils/guliLogoBase64";
import {
  computeNextSplashProgress,
  getStartupProgressState,
} from "../utils/startupProgress";
import "./GuliStartupSplash.css";

const BENEFITS = [
  { Icon: Truck, label: "Tez yetkazib berish" },
  { Icon: ShieldCheck, label: "Xavfsiz savdo" },
  { Icon: Gift, label: "Siz uchun" },
];

const MIN_VISIBLE_MS = 700;
const SAFETY_TIMEOUT_MS = 5500;

export function GuliStartupSplash() {
  const initial = getStartupProgressState();
  const [mounted, setMounted] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [musicNeedsTap, setMusicNeedsTap] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [targetProgress, setTargetProgress] = useState(() => Math.max(15, initial.progress));
  const [progress, setProgress] = useState(() => Math.max(12, Math.min(100, initial.progress || 12)));
  const [mountedAt] = useState(() => Date.now());
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let unmountTimer: number | null = null;
    let finished = false;

    const triggerLeave = () => {
      if (finished) return;
      finished = true;
      setLeaving(true);
      unmountTimer = window.setTimeout(() => setMounted(false), 380);
    };

    const syncFromState = (nextProgress?: number) => {
      if (typeof nextProgress === "number" && Number.isFinite(nextProgress)) {
        const clamped = Math.max(0, Math.min(100, nextProgress));
        setTargetProgress((prev) => Math.max(prev, clamped));
      }
    };

    const latest = getStartupProgressState();
    syncFromState(latest.progress);

    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<{ progress?: number }>).detail;
      syncFromState(detail?.progress);
    };

    window.addEventListener("guli_startup_progress", onProgress);

    const safetyTimer = window.setTimeout(() => {
      setTargetProgress(100);
      setProgress(100);
      triggerLeave();
    }, SAFETY_TIMEOUT_MS);

    return () => {
      window.removeEventListener("guli_startup_progress", onProgress);
      window.clearTimeout(safetyTimer);
      if (unmountTimer !== null) window.clearTimeout(unmountTimer);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setProgress((prev) => computeNextSplashProgress(prev, targetProgress));
    }, 50);
    return () => window.clearInterval(timer);
  }, [targetProgress]);

  useEffect(() => {
    if (targetProgress < 100 || progress < 100) return;

    const elapsed = Date.now() - mountedAt;
    const leaveDelay = Math.max(180, MIN_VISIBLE_MS - elapsed);
    const leaveTimer = window.setTimeout(() => {
      setLeaving(true);
    }, leaveDelay);
    const unmountTimer = window.setTimeout(() => {
      setMounted(false);
    }, leaveDelay + 380);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [targetProgress, progress, mountedAt]);

  // Attempt autoplay when GULI opens. Browsers may block audible autoplay;
  // if blocked, reveal the tap-to-play fallback without delaying the splash.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let active = true;
    audio.volume = 0.45;
    audio.loop = true;
    audio.preload = "auto";

    void audio.play().then(() => {
      if (!active) {
        audio.pause();
        audio.currentTime = 0;
        return;
      }
      setMusicEnabled(true);
      setMusicNeedsTap(false);
    }).catch(() => {
      if (active) {
        setMusicEnabled(false);
        setMusicNeedsTap(true);
      }
    });

    return () => {
      active = false;
      audio.pause();
      audio.currentTime = 0;
    };
  }, []);

  const toggleMusic = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (musicEnabled) {
      audio.pause();
      audio.currentTime = 0;
      setMusicEnabled(false);
      return;
    }
    try {
      await audio.play();
      setMusicEnabled(true);
      setMusicNeedsTap(false);
    } catch {
      setMusicEnabled(false);
      setMusicNeedsTap(true);
    }
  };

  useEffect(() => {
    if (mounted && !leaving) return;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }, [mounted, leaving]);

  if (!mounted) return null;

  const roundedProgress = Math.min(100, Math.max(0, Math.round(progress)));

  return (
    <div
      className={`guliSplash${leaving ? " guliSplashLeaving" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="GULI Market yuklanmoqda"
    >
      <div className="guliSplashGlow" aria-hidden="true" />
      <audio
        ref={audioRef}
        src="/audio/gulii-market-new-year.mp3"
        preload="auto"
        loop
      />


      <div className="guliSplashBody">
        <div className="guliSplashLogoWrap">
          <img
            src={GULI_LOGO_BASE64}
            alt="Guli Market"
            className="guliSplashLogo"
            loading="eager"
            decoding="sync"
            draggable={false}
          />
        </div>
        <div className="guliSplashBrand">GULI MARKET</div>
        <div className="guliSplashTagline">Go‘zallik har doim siz bilan</div>
        <div className="guliSplashHeart" aria-hidden="true">♥</div>

        <button
          type="button"
          className={`guliSplashMusicToggle${musicEnabled ? " isPlaying" : ""}`}
          onClick={toggleMusic}
          aria-label={musicEnabled ? "Yangi yil musiqasini o‘chirish" : "Yangi yil musiqasini yoqish"}
          aria-pressed={musicEnabled}
        >
          <span aria-hidden="true">{musicEnabled ? "♫" : "♪"}</span>
          <span>{musicEnabled ? "Musiqani o‘chirish" : musicNeedsTap ? "Musiqani yoqish" : "Yangi yil musiqasi"}</span>
        </button>

        <div className="guliSplashBenefits">
          {BENEFITS.map(({ Icon, label }) => (
            <div className="guliSplashBenefit" key={label}>
              <span className="guliSplashBenefitIcon">
                <Icon size={25} strokeWidth={1.8} />
              </span>
              <span className="guliSplashBenefitLabel">{label}</span>
            </div>
          ))}
        </div>

        <div className="guliSplashFooter">
          <div className="guliSplashStatusRow guliSplashStatusRowCentered">
            <span className="guliSplashPercent">{roundedProgress}%</span>
          </div>
          <div
            className="guliSplashProgressTrack"
            role="progressbar"
            aria-label="GULI Market yuklanish jarayoni"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={roundedProgress}
          >
            <div
              className="guliSplashProgressBar"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default GuliStartupSplash;
