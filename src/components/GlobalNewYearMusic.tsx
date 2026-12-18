import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronUp, Music, Volume1, Volume2, VolumeX } from "lucide-react";
import {
  DEFAULT_STICKER_TOP,
  STICKER_BOTTOM_MARGIN,
  STICKER_DOCK_HEIGHT,
  STICKER_EDGE_MARGIN,
  STICKER_MIN_TOP,
  STICKER_TRIGGER_SIZE,
  clampStickerPosition,
  clampVolume,
  computeExpandedDockTop,
  computeVerticalSliderValue,
  isTrustedUnlockEvent,
  nextToggleState,
  readEntryMusicPrefs,
  readSavedStickerPos,
  saveMusicPrefs,
  saveStickerPos,
  shouldAutoRecoverPlayback,
  shouldBackgroundMusicPlay,
  snapStickerToEdge,
  type StickerPosition,
} from "../utils/musicPlayerLogic";
import { shouldSnowfallRender } from "../utils/snowSimulation";
import { SnowfallOverlay } from "./SnowfallOverlay";
import "./GlobalNewYearMusic.css";

const MUSIC_SRC = "/audio/gulii-market-new-year.mp3";
const TOGGLE_EVENT = "guli_new_year_music_toggle";
const SPLASH_EVENT = "guli_splash_finished";
/** localStorage writes are synchronous: while dragging the volume slider, save once after it settles. */
const VOLUME_SAVE_DEBOUNCE_MS = 250;

function isSplashDoneOnMount(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as { __GULI_SPLASH_FINISHED__?: boolean }).__GULI_SPLASH_FINISHED__);
}

function MusicOffIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="17.5" r="3.2" />
      <path d="M11.2 17.5V14.6" />
      <path d="M11.2 8.2V4l6.8 1.5v3.1" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );
}

export function GlobalNewYearMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [savedPrefs] = useState(() =>
    readEntryMusicPrefs(typeof localStorage !== "undefined" ? localStorage : null)
  );
  const [stickerPos, setStickerPos] = useState<StickerPosition>(() =>
    readSavedStickerPos(typeof localStorage !== "undefined" ? localStorage : null)
  );
  const [viewportSize, setViewportSize] = useState(() => ({
    width:
      typeof document !== "undefined"
        ? document.documentElement.clientWidth || window.innerWidth || 390
        : 390,
    height: typeof window !== "undefined" ? window.innerHeight || 844 : 844,
  }));
  const [dragCoords, setDragCoords] = useState<{ left: number; top: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSnapping, setIsSnapping] = useState(false);
  const [safeBounds, setSafeBounds] = useState({
    minTop: STICKER_MIN_TOP,
    bottomMargin: STICKER_BOTTOM_MARGIN,
  });

  const [expanded, setExpanded] = useState(false);
  const [userEnabled, setUserEnabled] = useState(savedPrefs.enabled);
  const [volume, setVolume] = useState(savedPrefs.volume);
  const [playing, setPlaying] = useState(false);
  const [splashFinished, setSplashFinished] = useState(isSplashDoneOnMount);
  const [pauseReasonCount, setPauseReasonCount] = useState(0);
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== "undefined" && document.hidden
  );

  const userEnabledRef = useRef(userEnabled);
  const volumeRef = useRef(volume);
  const splashFinishedRef = useRef(splashFinished);
  const pauseReasonsRef = useRef<Set<string>>(new Set());
  const autoplayUnlockedRef = useRef(false);
  const userExplicitlyPausedRef = useRef(!savedPrefs.enabled);
  const playInFlightRef = useRef(false);
  const recoveryTimerRef = useRef<number | null>(null);
  const recoveryAttemptsRef = useRef(0);
  const draggingSliderRef = useRef(false);
  const triggerDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    didDrag: boolean;
    latestLeft: number;
    latestTop: number;
    // Measured once when the drag starts: reading layout on every pointermove forces reflow.
    bounds: { width: number; height: number; minTop: number; bottomMargin: number };
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const snapTimerRef = useRef<number | null>(null);
  const snapRafRef = useRef<number | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const viewportRef = useRef(viewportSize);
  const volumeSaveTimerRef = useRef<number | null>(null);
  const pendingVolumeRef = useRef<number | null>(null);

  useEffect(() => {
    userEnabledRef.current = userEnabled;
  }, [userEnabled]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    splashFinishedRef.current = splashFinished;
  }, [splashFinished]);

  const clearRecoveryTimer = useCallback(() => {
    if (recoveryTimerRef.current !== null) {
      window.clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
  }, []);

  const cancelPendingVolumeSave = useCallback(() => {
    if (volumeSaveTimerRef.current !== null) {
      window.clearTimeout(volumeSaveTimerRef.current);
      volumeSaveTimerRef.current = null;
    }
    pendingVolumeRef.current = null;
  }, []);

  const flushVolumeSave = useCallback(() => {
    if (volumeSaveTimerRef.current !== null) {
      window.clearTimeout(volumeSaveTimerRef.current);
      volumeSaveTimerRef.current = null;
    }
    const pending = pendingVolumeRef.current;
    if (pending === null) return;
    pendingVolumeRef.current = null;
    saveMusicPrefs(typeof localStorage !== "undefined" ? localStorage : null, {
      volume: pending,
    });
  }, []);

  const scheduleVolumeSave = useCallback(
    (nextVolume: number) => {
      pendingVolumeRef.current = nextVolume;
      if (volumeSaveTimerRef.current !== null) {
        window.clearTimeout(volumeSaveTimerRef.current);
      }
      volumeSaveTimerRef.current = window.setTimeout(flushVolumeSave, VOLUME_SAVE_DEBOUNCE_MS);
    },
    [flushVolumeSave]
  );

  const syncPlayback = useCallback(
    async (fromUserGesture = false) => {
      const audio = audioRef.current;
      if (!audio) return;

      const allowPlay = shouldBackgroundMusicPlay({
        splashFinished: splashFinishedRef.current,
        userEnabled: userEnabledRef.current,
        pauseReasonsCount: pauseReasonsRef.current.size,
        pageHidden: typeof document !== "undefined" ? document.hidden : false,
        volume: volumeRef.current,
      });

      if (!allowPlay) {
        clearRecoveryTimer();
        if (!audio.paused) audio.pause();
        setPlaying(false);
        return;
      }

      audio.muted = false;
      audio.volume = clampVolume(volumeRef.current);

      if (!audio.paused && autoplayUnlockedRef.current && !audio.ended) {
        setPlaying(true);
        return;
      }

      if (!fromUserGesture && playInFlightRef.current) {
        return;
      }

      playInFlightRef.current = true;
      try {
        if (audio.ended) {
          audio.currentTime = 0;
        }
        await audio.play();
        if (!audio.paused && !audio.muted) {
          autoplayUnlockedRef.current = true;
          recoveryAttemptsRef.current = 0;
          clearRecoveryTimer();
          setPlaying(true);
        } else {
          setPlaying(false);
        }
      } catch (err: unknown) {
        const errName =
          err && typeof err === "object" && "name" in err
            ? String((err as { name?: unknown }).name)
            : "";
        if (errName === "NotAllowedError") {
          autoplayUnlockedRef.current = false;
        }
        setPlaying(false);
      } finally {
        playInFlightRef.current = false;
      }
    },
    [clearRecoveryTimer]
  );

  const handleToggleSound = useCallback(() => {
    const { nextEnabled, nextVolume } = nextToggleState({
      userEnabled: userEnabledRef.current,
      volume: volumeRef.current,
    });

    // A debounced slider save must never overwrite the value saved right below.
    cancelPendingVolumeSave();

    userExplicitlyPausedRef.current = !nextEnabled;
    userEnabledRef.current = nextEnabled;
    volumeRef.current = nextVolume;
    setUserEnabled(nextEnabled);
    setVolume(nextVolume);
    saveMusicPrefs(typeof localStorage !== "undefined" ? localStorage : null, {
      enabled: nextEnabled,
      volume: nextVolume,
    });

    const audio = audioRef.current;
    if (!audio) return;

    if (!nextEnabled) {
      clearRecoveryTimer();
      audio.pause();
      setPlaying(false);
      return;
    }

    autoplayUnlockedRef.current = true;
    recoveryAttemptsRef.current = 0;
    void syncPlayback(true);
  }, [cancelPendingVolumeSave, clearRecoveryTimer, syncPlayback]);

  const applySliderVolume = useCallback(
    (nextVol: number) => {
      const clamped = clampVolume(nextVol);
      volumeRef.current = clamped;
      setVolume(clamped);

      const shouldEnable = clamped > 0;
      if (shouldEnable && !userEnabledRef.current) {
        cancelPendingVolumeSave();
        userExplicitlyPausedRef.current = false;
        userEnabledRef.current = true;
        setUserEnabled(true);
        saveMusicPrefs(typeof localStorage !== "undefined" ? localStorage : null, {
          enabled: true,
          volume: clamped,
        });
      } else {
        if (!shouldEnable) {
          userExplicitlyPausedRef.current = true;
        }
        // Debounced: the slider fires dozens of updates per second while dragging.
        scheduleVolumeSave(clamped);
      }

      const audio = audioRef.current;
      if (audio) {
        audio.muted = false;
        audio.volume = clamped;
        if (clamped === 0) {
          clearRecoveryTimer();
          audio.pause();
          setPlaying(false);
        } else if (userEnabledRef.current && (audio.paused || !autoplayUnlockedRef.current)) {
          autoplayUnlockedRef.current = true;
          recoveryAttemptsRef.current = 0;
          void syncPlayback(true);
        }
      }
    },
    [cancelPendingVolumeSave, clearRecoveryTimer, scheduleVolumeSave, syncPlayback]
  );

  // Sync audio element listeners, splash readiness, contextual pause reasons, and visibility
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.loop = true;
    audio.preload = "auto";
    audio.autoplay = userEnabledRef.current;
    audio.muted = false;
    audio.volume = clampVolume(volumeRef.current);
    // `playsInline` is not a typed prop on <audio> in @types/react; set the attribute directly.
    audio.setAttribute("playsinline", "");

    const scheduleRecovery = (delayMs: number) => {
      clearRecoveryTimer();
      if (recoveryAttemptsRef.current >= 2) {
        autoplayUnlockedRef.current = false;
        return;
      }
      recoveryTimerRef.current = window.setTimeout(() => {
        recoveryTimerRef.current = null;
        if (
          shouldAutoRecoverPlayback({
            splashFinished: splashFinishedRef.current,
            userEnabled: userEnabledRef.current,
            pauseReasonsCount: pauseReasonsRef.current.size,
            pageHidden: document.hidden,
            volume: volumeRef.current,
            userExplicitlyPaused: userExplicitlyPausedRef.current,
            wasUnlocked: autoplayUnlockedRef.current,
          }) &&
          audio.paused
        ) {
          recoveryAttemptsRef.current += 1;
          void syncPlayback(false);
        }
      }, delayMs);
    };

    const onPlay = () => {
      if (!audio.muted && userEnabledRef.current) {
        autoplayUnlockedRef.current = true;
        recoveryAttemptsRef.current = 0;
        clearRecoveryTimer();
        setPlaying(true);
      }
    };

    const onPause = () => {
      setPlaying(false);
      if (
        shouldAutoRecoverPlayback({
          splashFinished: splashFinishedRef.current,
          userEnabled: userEnabledRef.current,
          pauseReasonsCount: pauseReasonsRef.current.size,
          pageHidden: document.hidden,
          volume: volumeRef.current,
          userExplicitlyPaused: userExplicitlyPausedRef.current,
          wasUnlocked: autoplayUnlockedRef.current,
        })
      ) {
        // Recover cleanly from mobile WebView audio-session hiccups or inline video interference
        scheduleRecovery(recoveryAttemptsRef.current === 0 ? 180 : 720);
      }
    };

    const onEnded = () => {
      if (
        !userExplicitlyPausedRef.current &&
        userEnabledRef.current &&
        pauseReasonsRef.current.size === 0 &&
        !document.hidden
      ) {
        audio.currentTime = 0;
        void syncPlayback(false);
      }
    };

    const onStalled = () => {
      if (
        !userExplicitlyPausedRef.current &&
        userEnabledRef.current &&
        pauseReasonsRef.current.size === 0 &&
        !document.hidden &&
        audio.paused
      ) {
        scheduleRecovery(350);
      }
    };

    const onError = () => setPlaying(false);

    const onCanPlay = () => {
      if (
        audio.paused &&
        !userExplicitlyPausedRef.current &&
        userEnabledRef.current &&
        pauseReasonsRef.current.size === 0 &&
        !document.hidden
      ) {
        void syncPlayback(false);
      }
    };

    const onSplashFinished = () => {
      splashFinishedRef.current = true;
      setSplashFinished(true);
      if (audio.paused && !userExplicitlyPausedRef.current && userEnabledRef.current) {
        void syncPlayback(false);
      }
    };

    const onPauseReason = (event: Event) => {
      const detail = (event as CustomEvent<{ reason?: string; paused?: boolean }>).detail;
      const reason = detail?.reason;
      if (!reason) return;
      if (detail.paused) {
        pauseReasonsRef.current.add(reason);
      } else {
        pauseReasonsRef.current.delete(reason);
      }
      setPauseReasonCount(pauseReasonsRef.current.size);
      recoveryAttemptsRef.current = 0;
      void syncPlayback(false);
      if (
        !detail.paused &&
        pauseReasonsRef.current.size === 0 &&
        autoplayUnlockedRef.current &&
        !userExplicitlyPausedRef.current
      ) {
        scheduleRecovery(220);
      }
    };

    const onVisibility = () => {
      setPageHidden(document.hidden);
      if (document.hidden) {
        // The app may be closed from the background: persist a pending volume now.
        flushVolumeSave();
      } else {
        recoveryAttemptsRef.current = 0;
      }
      void syncPlayback(false);
    };

    const onToggleEvent = () => {
      handleToggleSound();
    };

    // Browser autoplay unlock: ONLY runs on genuine user-activation events when unmuted
    // playback is not yet active and the user has NOT manually turned the music off.
    const onFirstUnlockGesture = (event: Event) => {
      if (userExplicitlyPausedRef.current || !userEnabledRef.current) return;
      if (autoplayUnlockedRef.current && !audio.paused) return;
      const pointerType = "pointerType" in event ? String((event as PointerEvent).pointerType) : undefined;
      if (!isTrustedUnlockEvent(event.type, pointerType)) return;
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      if (pauseReasonsRef.current.size > 0 || document.hidden) return;
      recoveryAttemptsRef.current = 0;
      void syncPlayback(true);
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("playing", onPlay);
    audio.addEventListener("loadeddata", onCanPlay);
    audio.addEventListener("canplay", onCanPlay);
    audio.addEventListener("canplaythrough", onCanPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("stalled", onStalled);
    audio.addEventListener("error", onError);
    window.addEventListener(SPLASH_EVENT, onSplashFinished);
    window.addEventListener("guli_music_pause_reason", onPauseReason);
    window.addEventListener(TOGGLE_EVENT, onToggleEvent);
    window.addEventListener("pageshow", onCanPlay);
    window.addEventListener("focus", onCanPlay);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("pointerdown", onFirstUnlockGesture, true);
    document.addEventListener("pointerup", onFirstUnlockGesture, true);
    document.addEventListener("mousedown", onFirstUnlockGesture, true);
    document.addEventListener("mouseup", onFirstUnlockGesture, true);
    document.addEventListener("touchend", onFirstUnlockGesture, true);
    document.addEventListener("click", onFirstUnlockGesture, true);
    document.addEventListener("keydown", onFirstUnlockGesture, true);

    // Attempt immediate audible autoplay on entry
    void syncPlayback(false);

    const splashSafetyTimer = window.setTimeout(() => {
      if (!splashFinishedRef.current && !document.querySelector(".guliSplash")) {
        onSplashFinished();
      }
    }, 6000);

    return () => {
      clearRecoveryTimer();
      window.clearTimeout(splashSafetyTimer);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("playing", onPlay);
      audio.removeEventListener("loadeddata", onCanPlay);
      audio.removeEventListener("canplay", onCanPlay);
      audio.removeEventListener("canplaythrough", onCanPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("stalled", onStalled);
      audio.removeEventListener("error", onError);
      window.removeEventListener(SPLASH_EVENT, onSplashFinished);
      window.removeEventListener("guli_music_pause_reason", onPauseReason);
      window.removeEventListener(TOGGLE_EVENT, onToggleEvent);
      window.removeEventListener("pageshow", onCanPlay);
      window.removeEventListener("focus", onCanPlay);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pointerdown", onFirstUnlockGesture, true);
      document.removeEventListener("pointerup", onFirstUnlockGesture, true);
      document.removeEventListener("mousedown", onFirstUnlockGesture, true);
      document.removeEventListener("mouseup", onFirstUnlockGesture, true);
      document.removeEventListener("touchend", onFirstUnlockGesture, true);
      document.removeEventListener("click", onFirstUnlockGesture, true);
      document.removeEventListener("keydown", onFirstUnlockGesture, true);
    };
  }, [clearRecoveryTimer, flushVolumeSave, handleToggleSound, syncPlayback]);

  // Close expanded top-right capsule on outside tap or Escape
  useEffect(() => {
    if (!expanded) return;
    const onOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !panelRef.current?.contains(event.target)) {
        setExpanded(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpanded(false);
      }
    };
    document.addEventListener("pointerdown", onOutsidePointer, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onOutsidePointer, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [expanded]);

  // Stable identity (reads the latest viewport from a ref) so the resize effect below
  // is not torn down and re-created every time the viewport size changes.
  const getStickerBounds = useCallback(() => {
    const fallback = viewportRef.current;
    const width =
      typeof document !== "undefined"
        ? document.documentElement.clientWidth || window.innerWidth || fallback.width
        : fallback.width;
    const height =
      typeof window !== "undefined" ? window.innerHeight || fallback.height : fallback.height;

    const topbarEl = typeof document !== "undefined" ? document.querySelector(".topbar") : null;
    const topbarRect = topbarEl?.getBoundingClientRect();
    const minTop =
      topbarRect && topbarRect.bottom > 0
        ? Math.max(STICKER_MIN_TOP, Math.round(topbarRect.bottom + 8))
        : STICKER_MIN_TOP;

    const bottomNavEl =
      typeof document !== "undefined" ? document.querySelector(".bottomNav") : null;
    const bottomNavRect = bottomNavEl?.getBoundingClientRect();
    const bottomMargin =
      bottomNavRect && bottomNavRect.height > 0 && bottomNavRect.top < height
        ? Math.max(STICKER_BOTTOM_MARGIN, Math.round(height - bottomNavRect.top + 10))
        : STICKER_BOTTOM_MARGIN;

    return { width, height, minTop, bottomMargin };
  }, []);

  // Keep viewport dimensions and safe top/bottom bounds synced across layouts & resizes.
  // Resize events are coalesced to one measurement per frame and skip no-op state updates.
  useEffect(() => {
    let rafId: number | null = null;

    const updateViewport = () => {
      rafId = null;
      const bounds = getStickerBounds();
      viewportRef.current = { width: bounds.width, height: bounds.height };
      setViewportSize((prev) =>
        prev.width === bounds.width && prev.height === bounds.height
          ? prev
          : { width: bounds.width, height: bounds.height }
      );
      setSafeBounds((prev) =>
        prev.minTop === bounds.minTop && prev.bottomMargin === bounds.bottomMargin
          ? prev
          : { minTop: bounds.minTop, bottomMargin: bounds.bottomMargin }
      );
    };

    const scheduleViewportUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateViewport);
    };

    updateViewport();
    window.addEventListener("resize", scheduleViewportUpdate);
    window.visualViewport?.addEventListener("resize", scheduleViewportUpdate);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleViewportUpdate);
      window.visualViewport?.removeEventListener("resize", scheduleViewportUpdate);
    };
  }, [getStickerBounds, splashFinished, expanded]);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
      if (snapRafRef.current !== null) window.cancelAnimationFrame(snapRafRef.current);
      if (dragRafRef.current !== null) window.cancelAnimationFrame(dragRafRef.current);
      flushVolumeSave();
    };
  }, [flushVolumeSave]);

  const handleTriggerPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.stopPropagation();

    if (
      event.pointerType !== "touch" &&
      userEnabledRef.current &&
      !userExplicitlyPausedRef.current &&
      (audioRef.current?.paused || !autoplayUnlockedRef.current)
    ) {
      void syncPlayback(true);
    }

    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
      setIsSnapping(false);
    }
    if (snapRafRef.current !== null) {
      window.cancelAnimationFrame(snapRafRef.current);
      snapRafRef.current = null;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    triggerDragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      didDrag: false,
      latestLeft: rect.left,
      latestTop: rect.top,
      bounds: getStickerBounds(),
    };
  };

  const handleTriggerPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = triggerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;

    if (!drag.didDrag) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.didDrag = true;
      suppressNextClickRef.current = true;
      setIsDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {}
    }

    event.preventDefault();
    const bounds = drag.bounds;
    const nextCoords = clampStickerPosition({
      left: drag.startLeft + dx,
      top: drag.startTop + dy,
      viewportWidth: bounds.width,
      viewportHeight: bounds.height,
      triggerSize: STICKER_TRIGGER_SIZE,
      edgeMargin: STICKER_EDGE_MARGIN,
      minTop: bounds.minTop,
      bottomMargin: bounds.bottomMargin,
    });
    drag.latestLeft = nextCoords.left;
    drag.latestTop = nextCoords.top;

    // Pointer events can arrive faster than the screen refreshes: render at most once per frame.
    if (dragRafRef.current === null) {
      dragRafRef.current = window.requestAnimationFrame(() => {
        dragRafRef.current = null;
        const current = triggerDragRef.current;
        if (current && current.didDrag) {
          setDragCoords({ left: current.latestLeft, top: current.latestTop });
        }
      });
    }
  };

  const finishTriggerDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (
      userEnabledRef.current &&
      !userExplicitlyPausedRef.current &&
      (audioRef.current?.paused || !autoplayUnlockedRef.current)
    ) {
      void syncPlayback(true);
    }

    const drag = triggerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    triggerDragRef.current = null;

    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }

    if (!drag.didDrag) return;

    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {}

    const bounds = getStickerBounds();
    const snapped = snapStickerToEdge({
      left: drag.latestLeft,
      top: drag.latestTop,
      viewportWidth: bounds.width,
      viewportHeight: bounds.height,
      triggerSize: STICKER_TRIGGER_SIZE,
      edgeMargin: STICKER_EDGE_MARGIN,
      minTop: bounds.minTop,
      bottomMargin: bounds.bottomMargin,
    });

    const nextPos: StickerPosition = { side: snapped.side, top: snapped.top };
    setStickerPos(nextPos);
    saveStickerPos(typeof localStorage !== "undefined" ? localStorage : null, nextPos);

    setIsDragging(false);
    setIsSnapping(true);
    setDragCoords({ left: drag.latestLeft, top: drag.latestTop });

    snapRafRef.current = window.requestAnimationFrame(() => {
      snapRafRef.current = null;
      setDragCoords({ left: snapped.left, top: snapped.top });
    });

    snapTimerRef.current = window.setTimeout(() => {
      snapTimerRef.current = null;
      setIsSnapping(false);
      setDragCoords(null);
    }, 310);

    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 80);
  };

  const updateSliderFromPointer = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nextVol = computeVerticalSliderValue(clientY, rect.top, rect.height);
    applySliderVolume(nextVol);
  };

  const handleSliderPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    draggingSliderRef.current = true;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    updateSliderFromPointer(event.clientY);
  };

  const handleSliderPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSliderRef.current) return;
    event.preventDefault();
    updateSliderFromPointer(event.clientY);
  };

  const handleSliderPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSliderRef.current) return;
    draggingSliderRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {}
    flushVolumeSave();
  };

  const handleSliderKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") next = volume + 0.05;
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") next = volume - 0.05;
    else if (event.key === "PageUp") next = volume + 0.15;
    else if (event.key === "PageDown") next = volume - 0.15;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 1;

    if (next !== null) {
      event.preventDefault();
      applySliderVolume(next);
    }
  };

  const volumePercent = Math.round(volume * 100);
  const displayPercent = userEnabled ? volumePercent : 0;
  const isAudiblyActive = userEnabled && volume > 0 && playing;
  const isMuted = !userEnabled || volume === 0;
  const isContextHidden = !splashFinished || pauseReasonCount > 0 || pageHidden;
  const snowActive = shouldSnowfallRender({
    splashFinished,
    isAudiblyActive,
    userEnabled,
    volume,
    pauseReasonCount,
    pageHidden,
  });

  const clampedIdleTop = clampStickerPosition({
    left: stickerPos.side === "left" ? STICKER_EDGE_MARGIN : viewportSize.width - STICKER_TRIGGER_SIZE - STICKER_EDGE_MARGIN,
    top: stickerPos.top || DEFAULT_STICKER_TOP,
    viewportWidth: viewportSize.width,
    viewportHeight: viewportSize.height,
    triggerSize: STICKER_TRIGGER_SIZE,
    edgeMargin: STICKER_EDGE_MARGIN,
    minTop: safeBounds.minTop,
    bottomMargin: safeBounds.bottomMargin,
  }).top;

  const dockPlacement = computeExpandedDockTop({
    stickerTop: clampedIdleTop,
    viewportHeight: viewportSize.height,
    dockHeight: STICKER_DOCK_HEIGHT,
    minTop: safeBounds.minTop,
    bottomMargin: safeBounds.bottomMargin,
  });

  const containerStyle: React.CSSProperties =
    dragCoords !== null
      ? {
          left: `${dragCoords.left}px`,
          right: "auto",
          top: `${dragCoords.top}px`,
        }
      : {
          top: `${expanded ? dockPlacement.top : clampedIdleTop}px`,
          ...(stickerPos.side === "left"
            ? { left: `max(${STICKER_EDGE_MARGIN}px, env(safe-area-inset-left))`, right: "auto" }
            : { right: `max(${STICKER_EDGE_MARGIN}px, env(safe-area-inset-right))`, left: "auto" }),
        };

  const renderVolumeIcon = () => {
    if (isMuted) {
      return <VolumeX size={19} strokeWidth={2.2} aria-hidden="true" />;
    }
    if (volume < 0.45) {
      return <Volume1 size={19} strokeWidth={2.2} aria-hidden="true" />;
    }
    return <Volume2 size={19} strokeWidth={2.2} aria-hidden="true" />;
  };

  return (
    <>
      <audio ref={audioRef} src={MUSIC_SRC} preload="auto" loop />
      <SnowfallOverlay active={snowActive} forceLightTheme={!splashFinished} />
      <div
        ref={panelRef}
        style={containerStyle}
        className={`guliGlobalMusic${stickerPos.side === "left" ? " isSideLeft" : " isSideRight"}${expanded && dockPlacement.openUpward ? " isOpenUpward" : ""}${isDragging ? " isDragging" : ""}${isSnapping ? " isSnapping" : ""}${isAudiblyActive ? " isPlaying" : !isMuted ? " isWaitingUnlock" : ""}${isMuted ? " isMuted" : ""}${expanded ? " isExpanded" : ""}${isContextHidden ? " isHidden" : ""}`}
        role="region"
        aria-label="Musiqa boshqaruvi"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {!expanded ? (
          <button
            type="button"
            className="guliMusicTrigger"
            onPointerDown={handleTriggerPointerDown}
            onPointerMove={handleTriggerPointerMove}
            onPointerUp={finishTriggerDrag}
            onPointerCancel={finishTriggerDrag}
            onClick={() => {
              if (suppressNextClickRef.current) return;
              // If autoplay was waiting for first tap and user tapped the music sticker, start audibly too
              if (
                userEnabledRef.current &&
                !userExplicitlyPausedRef.current &&
                (audioRef.current?.paused || !autoplayUnlockedRef.current)
              ) {
                void syncPlayback(true);
              }
              setExpanded(true);
            }}
            aria-label={
              isAudiblyActive
                ? "Musiqa sozlamalarini ochish (ijro etilmoqda)"
                : isMuted
                  ? "Musiqa sozlamalarini ochish (o‘chirilgan)"
                  : "Musiqa sozlamalarini ochish (tayyor)"
            }
            aria-expanded={false}
            title="Musiqa"
          >
            {isAudiblyActive ? (
              <span className="guliMusicEq" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            ) : !isMuted ? (
              <Music size={18} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <MusicOffIcon size={19} />
            )}
          </button>
        ) : (
          <div className="guliMusicDock" role="group" aria-label="Ovoz va ijro boshqaruvi">
            <button
              type="button"
              className="guliMusicDockBtn is-close"
              onClick={() => setExpanded(false)}
              aria-label="Musiqa panelini yopish"
              title="Yopish"
            >
              <ChevronUp size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>

            <span className="guliMusicVolReadout" aria-live="polite">
              {displayPercent}%
            </span>

            <div
              ref={trackRef}
              className="guliMusicPhoneSlider"
              role="slider"
              tabIndex={0}
              aria-label="Musiqa ovoz balandligi"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={displayPercent}
              onPointerDown={handleSliderPointerDown}
              onPointerMove={handleSliderPointerMove}
              onPointerUp={handleSliderPointerEnd}
              onPointerCancel={handleSliderPointerEnd}
              onKeyDown={handleSliderKeyDown}
            >
              <div
                className="guliMusicPhoneSliderFill"
                style={{ height: `${displayPercent}%` }}
                aria-hidden="true"
              >
                {displayPercent >= 14 ? <span className="guliMusicPhoneSliderNotch" /> : null}
              </div>
            </div>

            <button
              type="button"
              className={`guliMusicDockBtn is-power ${userEnabled && volume > 0 ? "is-on" : "is-off"}`}
              onClick={handleToggleSound}
              aria-label={userEnabled && volume > 0 ? "Musiqani o‘chirish" : "Musiqani yoqish"}
              aria-pressed={userEnabled && volume > 0}
            >
              {renderVolumeIcon()}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

export default GlobalNewYearMusic;
