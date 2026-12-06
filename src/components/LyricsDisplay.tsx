import { useCallback, useEffect, useRef, useState } from "react";
import { LyricLine, type LyricsScriptMode, type TranslationDisplayMode } from "./LyricLine";
import { useLyricsSync } from "@/hooks/useLyricsSync";
import type { SyncedLyrics } from "@/types/lyrics";

interface LyricsDisplayProps {
  lyrics: SyncedLyrics | null;
  subscribeTime: (listener: (time: number) => void) => () => void;
  onSeek: (time: number) => void;
  translationLanguage: string;
  scriptMode: LyricsScriptMode;
  translationDisplay: TranslationDisplayMode;
  isFullscreen?: boolean;
  /** Smaller type for the collapsed lyrics card. */
  compact?: boolean;
}

/** How long the user must stop scrolling before the lyrics follow the song again. */
const RESUME_FOLLOW_MS = 1500;

/**
 * Live lyrics that follow the song. The active line glides to the centre; if the
 * user scrolls away to read ahead (or back), following pauses and, once they stop
 * for a moment, the view swoops back to the line that is currently playing.
 */
export function LyricsDisplay({ lyrics, subscribeTime, onSeek, translationLanguage, scriptMode, translationDisplay, isFullscreen = false, compact = false }: LyricsDisplayProps) {
  const { activeIndex } = useLyricsSync({ lyrics, subscribeTime });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  const userScrollingRef = useRef(false);
  const resumeTimer = useRef<number | undefined>(undefined);
  const animationFrame = useRef<number | undefined>(undefined);
  /** Blank space above and below the lines so the first and last line can reach the centre. */
  const [pad, setPad] = useState(0);
  const hasLines = Boolean(lyrics && lyrics.lines.length > 0);

  const stopAnimation = useCallback(() => {
    if (animationFrame.current !== undefined) {
      cancelAnimationFrame(animationFrame.current);
      animationFrame.current = undefined;
    }
  }, []);

  /** Scroll so the active line sits in the middle of the box. */
  const scrollToActive = useCallback(
    (animate: boolean) => {
      const container = containerRef.current;
      const target = lineRefs.current[activeIndexRef.current >= 0 ? activeIndexRef.current : 0];
      if (!container || !target) return;

      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      const to = Math.min(maxScroll, Math.max(0, target.offsetTop - container.clientHeight / 2 + target.offsetHeight / 2));
      const from = container.scrollTop;
      const distance = to - from;

      stopAnimation();
      if (Math.abs(distance) < 1) return;

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!animate || reduceMotion) {
        container.scrollTop = to;
        return;
      }

      // Quick ease-out: fast at the start, settles softly on the line.
      const duration = Math.min(700, Math.max(400, 380 + Math.abs(distance) * 0.2));
      const startedAt = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        container.scrollTop = from + distance * eased;
        animationFrame.current = t < 1 ? requestAnimationFrame(step) : undefined;
      };
      animationFrame.current = requestAnimationFrame(step);
    },
    [stopAnimation],
  );

  /** The user took over: stop following and wait until they have been still for a moment. */
  const pauseFollowing = useCallback(() => {
    stopAnimation();
    userScrollingRef.current = true;
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => {
      userScrollingRef.current = false;
      scrollToActive(true);
    }, RESUME_FOLLOW_MS);
  }, [scrollToActive, stopAnimation]);

  const handleScroll = useCallback(() => {
    // Only scrolls that happen while the user is in control (including touch momentum) keep the pause alive.
    if (userScrollingRef.current) pauseFollowing();
  }, [pauseFollowing]);

  const handleSeek = useCallback(
    (time: number) => {
      // Tapping a line means "take me there": follow again straight away.
      window.clearTimeout(resumeTimer.current);
      userScrollingRef.current = false;
      onSeek(time);
      window.setTimeout(() => scrollToActive(true), 150);
    },
    [onSeek, scrollToActive],
  );

  // Follow the song whenever the active line changes (unless the user is looking around).
  useEffect(() => {
    if (userScrollingRef.current) return;
    scrollToActive(true);
  }, [activeIndex, scrollToActive]);

  // Keep the active line centred when the box changes size (expand / collapse, rotate, resize).
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setPad(Math.round(container.clientHeight * 0.45)));
    observer.observe(container);
    setPad(Math.round(container.clientHeight * 0.45));
    return () => observer.disconnect();
  }, [hasLines]);

  useEffect(() => {
    if (!userScrollingRef.current) scrollToActive(false);
  }, [pad, scrollToActive]);

  useEffect(
    () => () => {
      window.clearTimeout(resumeTimer.current);
      stopAnimation();
    },
    [stopAnimation],
  );

  if (!lyrics || lyrics.lines.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        No lyrics available for this track yet.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onWheel={pauseFollowing}
      onTouchStart={pauseFollowing}
      onTouchMove={pauseFollowing}
      onScroll={handleScroll}
      style={{ paddingTop: pad, paddingBottom: pad }}
      className="fade-mask-y relative h-full overflow-y-auto overscroll-contain px-1 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden"
    >
      {lyrics.lines.map((line, index) => (
        <div key={line.id} ref={(el) => { lineRefs.current[index] = el; }}>
          <LyricLine
            line={line}
            wordTimingsReliable={lyrics.wordTimingSource === "audio-aligned"}
            isFullscreen={isFullscreen}
            compact={compact}
            isActive={index === activeIndex}
            translationLanguage={translationLanguage}
            scriptMode={scriptMode}
            translationDisplay={translationDisplay}
            distance={Math.abs(index - (activeIndex < 0 ? 0 : activeIndex))}
            onSeek={handleSeek}
            subscribeTime={index === activeIndex ? subscribeTime : undefined}
          />
        </div>
      ))}
    </div>
  );
}
