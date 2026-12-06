import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { UpNextDrawer } from "./UpNextDrawer";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { ShareButton } from "./ShareButton";
import { SingAlongMenu } from "./SingAlongMenu";
import { VolumeMenu } from "./VolumeMenu";
import { ScriptToggle, SyncChip, TranslationMenu } from "./LyricControls";
import { consumeAutoplay, loadQueue, requestAutoplay, type QueueItem } from "@/lib/play-queue";
import { ArrowLeft, Expand, House, Maximize2, Minimize2, Shrink } from "lucide-react";
import { toast } from "sonner";
import { AmbientGlow } from "./AmbientGlow";
import { AlbumArtwork } from "./AlbumArtwork";
import { LyricsDisplay } from "./LyricsDisplay";
import { LyricExportMenu } from "./LyricExportMenu";
import { PlayerControls } from "./PlayerControls";
import { ProgressBar } from "./ProgressBar";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { getDeviceId, setSongDuration } from "@/api/songs";
import { alignmentFailureMessage, alignSavedSong } from "@/lib/ai-transcription";
import { romanizeSavedSong } from "@/lib/ai-romanization";
import { translateSavedSong } from "@/lib/ai-translation";
import { LEGACY_STORAGE_KEYS, readWithLegacy, STORAGE_KEYS } from "@/lib/storage-keys";
import type { Song } from "@/types/song";
import type { SyncedLyrics } from "@/types/lyrics";
import type { LyricsScriptMode, TranslationDisplayMode } from "./LyricLine";

interface AudioPlayerProps {
  song: Song;
  lyrics: SyncedLyrics | null;
  /** Opened from a public share link: hide owner-only controls. */
  shared?: boolean | undefined;
}

const navPill =
  "inline-flex h-9 items-center justify-center gap-2 rounded-full px-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-glass hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:h-10 sm:px-4";

// Keep action labels hidden on narrow screens so the player controls stay usable.
const actionBtn =
  "inline-flex h-9 min-w-9 items-center justify-center gap-2 rounded-full px-2 text-sm font-medium text-foreground/70 transition-colors hover:bg-glass hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=open]:bg-glass data-[state=open]:text-foreground sm:h-10 sm:min-w-10 sm:px-3 [&_.player-action-label]:hidden xl:[&_.player-action-label]:inline";

const Divider = () => <span aria-hidden className="mx-1 hidden h-5 w-px shrink-0 bg-glass-border sm:block" />;

/** The full immersive player: artwork + metadata, live lyrics, transport. */
export function AudioPlayer({ song, lyrics, shared }: AudioPlayerProps) {
  const player = useAudioPlayer(song.audioFileUrl || undefined);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  /** Lyrics start as a compact card (like Spotify); this opens the full-height view. */
  const [lyricsExpanded, setLyricsExpanded] = useState(false);
  const [playerLyrics, setPlayerLyrics] = useState(lyrics);
  const [translationLanguage, setTranslationLanguage] = useState("en");
  const [scriptMode, setScriptMode] = useState<LyricsScriptMode>("original");
  const [translationDisplay, setTranslationDisplay] = useState<TranslationDisplayMode>("dual");
  const [translationLoading, setTranslationLoading] = useState(false);
  const [romanizationLoading, setRomanizationLoading] = useState(false);
  const [wordAlignmentLoading, setWordAlignmentLoading] = useState(false);

  // Fullscreen always shows the whole lyrics view.
  const lyricsOpen = isFullscreen || lyricsExpanded;

  useEffect(() => setPlayerLyrics(lyrics), [lyrics]);

  // ---- Queue & continuous play ----
  const navigate = useNavigate();
  const [queue, setQueueItems] = useState<QueueItem[]>([]);
  const [autoAdvance, setAutoAdvanceState] = useState(true);
  useEffect(() => {
    setAutoAdvanceState(readWithLegacy(window.localStorage, STORAGE_KEYS.autoAdvance, LEGACY_STORAGE_KEYS.autoAdvance) !== "0");
  }, []);
  const setAutoAdvance = (value: boolean) => {
    setAutoAdvanceState(value);
    window.localStorage.setItem(STORAGE_KEYS.autoAdvance, value ? "1" : "0");
  };
  useEffect(() => {
    let cancelled = false;
    if (shared) return;
    loadQueue(song.id).then((items) => !cancelled && setQueueItems(items)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [song.id]);
  const queueIndex = queue.findIndex((item) => item.id === song.id);
  const nextItem = queueIndex >= 0 ? queue[queueIndex + 1] : undefined;
  const prevItem = queueIndex > 0 ? queue[queueIndex - 1] : undefined;
  const goTo = useCallback(
    (id: string, autoplay: boolean) => {
      if (autoplay) requestAutoplay();
      void navigate({ to: "/player/$songId", params: { songId: id } });
    },
    [navigate],
  );
  const goPrevious = () => {
    if (player.currentTimeRef.current > 3 || !prevItem) player.seek(0);
    else goTo(prevItem.id, player.isPlaying);
  };

  // Start playing when we arrived here from a queue transition.
  const autoplayChecked = useRef(false);
  useEffect(() => {
    if (!player.isReady || autoplayChecked.current) return;
    autoplayChecked.current = true;
    if (consumeAutoplay()) player.play();
  }, [player.isReady, player]);

  // Auto-advance when the track ends.
  const nextRef = useRef<{ id?: string | undefined; enabled: boolean }>({ enabled: true });
  nextRef.current = { id: nextItem?.id, enabled: autoAdvance };
  useEffect(() => {
    const el = player.audioEl;
    if (!el) return;
    const onEnded = () => {
      const { id, enabled } = nextRef.current;
      if (enabled && id) goTo(id, true);
    };
    el.addEventListener("ended", onEnded);
    return () => el.removeEventListener("ended", onEnded);
  }, [player.audioEl, goTo]);

  const duration = player.duration || song.duration;
  const sourceLanguage = playerLyrics?.language.split("-")[0]?.toLowerCase();
  const sameLanguage = sourceLanguage === translationLanguage.toLowerCase();
  const needsTranslation = !shared && Boolean(playerLyrics && !sameLanguage && playerLyrics.lines.some((line) => !line.translations?.[translationLanguage]?.trim()));
  // Generating romanization, translation or word timings only works for the song's owner,
  // so a share link just shows whatever the owner already saved.
  const hasRomanization = Boolean(playerLyrics?.lines.some((line) => line.romanization?.trim()));
  const hasTranslation = Boolean(playerLyrics?.lines.some((line) => Object.values(line.translations ?? {}).some((text) => text?.trim())));
  const needsRomanization = !shared && Boolean(playerLyrics?.lines.some((line) => !line.romanization?.trim()));
  const needsWordAlignment = !shared && Boolean(playerLyrics?.lines.length && playerLyrics.wordTimingSource !== "audio-aligned");
  const showScriptToggle = Boolean(playerLyrics) && (!shared || hasRomanization);
  const showTranslationMenu = Boolean(playerLyrics) && (!shared || hasTranslation);
  const wordsAligned = playerLyrics?.wordTimingSource === "audio-aligned";

  const alignWordTimings = async () => {
    if (!playerLyrics || wordAlignmentLoading) return;
    setWordAlignmentLoading(true);
    try {
      const result = await alignSavedSong(song.id, getDeviceId());
      setPlayerLyrics(result.lyrics);
      if (result.aligned) toast.success("Word timings aligned to the recording.");
      else toast.error(alignmentFailureMessage(result.reason));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Word alignment failed. Please try again.");
    } finally {
      setWordAlignmentLoading(false);
    }
  };

  const translateLyrics = async () => {
    if (!playerLyrics || translationLoading) return;
    setTranslationLoading(true);
    try {
      const translations = await translateSavedSong(song.id, getDeviceId(), translationLanguage);
      setPlayerLyrics((current) => current ? {
        ...current,
        lines: current.lines.map((line) => {
          const translation = translations[line.id];
          return translation
            ? { ...line, translations: { ...line.translations, [translationLanguage]: translation } }
            : line;
        }),
      } : current);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Translation failed. Please try again.");
    } finally {
      setTranslationLoading(false);
    }
  };

  const romanizeLyrics = async () => {
    if (!playerLyrics || romanizationLoading) return;
    setRomanizationLoading(true);
    try {
      const romanizations = await romanizeSavedSong(song.id, getDeviceId());
      setPlayerLyrics((current) => current ? {
        ...current,
        lines: current.lines.map((line) => ({
          ...line,
          ...(romanizations[line.id] ? { romanization: romanizations[line.id] } : {}),
        })),
      } : current);
      setScriptMode("romanized");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Romanization failed. Please try again.");
    } finally {
      setRomanizationLoading(false);
    }
  };

  useEffect(() => {
    if (player.duration) void setSongDuration(song.id, player.duration);
  }, [player.duration, song.id]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void shellRef.current?.requestFullscreen?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.closest("input, textarea, select, button, [role='slider']"))
      ) return;
      if (e.code === "Space") {
        e.preventDefault();
        player.toggle();
      }
      if (e.code === "ArrowRight") player.skip(5);
      if (e.code === "ArrowLeft") player.skip(-5);
      if (e.code === "Escape") setLyricsExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [player]);

  const hasLyricLines = Boolean(playerLyrics && playerLyrics.lines.length > 0);

  return (
    <div
      ref={shellRef}
      className={`bg-stage relative flex w-full max-w-full flex-col bg-background ${isFullscreen ? "h-dvh min-h-0 overflow-hidden" : "min-h-dvh lg:h-dvh lg:min-h-0 lg:overflow-y-auto"}`}
    >
      <audio ref={player.attach} {...player.audioProps} className="hidden" />

      <header className="sticky top-0 z-20 shrink-0 px-3 pt-2 sm:px-8 sm:pt-3">
        {/* The buttons wrap onto a second row on narrow screens instead of running off the edge */}
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-[1.5rem] border border-glass-border/80 bg-background/55 p-1.5 shadow-lift backdrop-blur-2xl sm:flex-nowrap sm:rounded-full">
          <nav aria-label="Navigation" className="flex items-center gap-0.5">
            <Link to="/library" className={navPill} aria-label="Library">
              <ArrowLeft className="size-4" aria-hidden />
              <span className="hidden sm:inline">Library</span>
            </Link>
            <Link to="/" className={navPill} aria-label="Home">
              <House className="size-4" aria-hidden />
              <span className="hidden sm:inline">Home</span>
            </Link>
          </nav>

          <p className="hidden min-w-0 flex-1 items-center justify-center gap-2 truncate px-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-muted-foreground md:flex">
            <span className={`size-1.5 shrink-0 rounded-full ${player.isPlaying ? "animate-signal-pulse bg-primary" : "bg-foreground/30"}`} />
            <span className="truncate">{player.isPlaying ? "Now playing" : "Paused"}</span>
          </p>

          <nav aria-label="Player actions" className="flex min-w-0 flex-wrap items-center justify-end gap-0.5 sm:flex-nowrap">
            {!shared && (
              <>
                <UpNextDrawer
                  queue={queue}
                  currentId={song.id}
                  autoplay={autoAdvance}
                  onAutoplayChange={setAutoAdvance}
                  onSelect={(id) => goTo(id, true)}
                  className={actionBtn}
                />
                <AddToPlaylistMenu songId={song.id} label="Playlist" className={actionBtn} />
                <ShareButton songId={song.id} className={actionBtn} />
                <Divider />
              </>
            )}
            <SingAlongMenu audio={player.audioEl} className={actionBtn} />
            {playerLyrics && playerLyrics.lines.length > 0 && (
              <LyricExportMenu
                meta={{ title: song.title, artist: song.artist, duration }}
                lyrics={playerLyrics}
                translationLanguage={translationLanguage}
                label="Export"
                className={actionBtn}
              />
            )}
            <Divider />
            <VolumeMenu
              volume={player.volume}
              isMuted={player.isMuted}
              onVolumeChange={player.setVolume}
              onToggleMute={player.toggleMute}
              className={actionBtn}
            />
            <button type="button" onClick={toggleFullscreen} className={actionBtn} aria-label="Toggle fullscreen">
              {isFullscreen ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            </button>
          </nav>
        </div>
      </header>

      <div className={`mx-auto flex w-full flex-1 px-4 sm:px-8 ${isFullscreen ? "min-h-0 max-w-[1600px] flex-col gap-3 overflow-hidden pb-36 pt-3 sm:pb-36 md:flex-row md:gap-4 md:pb-32 lg:gap-5 lg:pb-3" : "max-w-6xl flex-col gap-6 pb-36 pt-6 sm:gap-8 sm:pb-36 sm:pt-8 lg:min-h-0 lg:flex-row lg:gap-12 lg:pb-3 lg:pt-4"}`}>
        {/* Artwork + metadata: sized from the available height so it never forces a scroll.
            Hidden while the lyrics card is expanded so the lyrics get the whole stage. */}
        <aside className={isFullscreen ? "flex min-h-0 w-full shrink-0 flex-col gap-3 overflow-y-auto pr-1 md:w-[280px] lg:w-[360px]" : `${lyricsExpanded ? "hidden " : ""}flex flex-col gap-6 lg:h-full lg:min-h-0 lg:w-[290px] lg:shrink-0 lg:justify-center lg:gap-4 xl:w-[320px]`}>
          {isFullscreen && (
            <div className="flex items-center gap-3 lg:hidden">
              <div className="size-11 shrink-0 overflow-hidden rounded-xl sm:size-12">
                <AlbumArtwork title={song.title} coverImageUrl={song.coverImageUrl} isPlaying={player.isPlaying} className="rounded-xl border-0 shadow-none [&_svg]:size-6" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate font-display text-base font-semibold sm:text-lg">{song.title}</h1>
                <p className="truncate text-xs text-muted-foreground sm:text-sm">{song.artist} · {playerLyrics?.language ?? "Instrumental"}</p>
              </div>
            </div>
          )}
          <div className={isFullscreen ? "mx-auto hidden w-full max-w-[200px] flex-col items-center gap-2.5 lg:mx-0 lg:flex lg:items-start" : "mx-auto flex w-full max-w-[220px] flex-col items-center gap-5 sm:max-w-[260px] lg:mx-0 lg:max-w-none lg:items-start lg:gap-4"}>
            <div className="relative w-full lg:w-[min(100%,36dvh)]">
              <div aria-hidden className={`pointer-events-none absolute inset-4 -z-10 rounded-full bg-primary/25 blur-3xl transition-opacity duration-1000 ${player.isPlaying ? "opacity-100" : "opacity-40"}`} />
              <AlbumArtwork
                title={song.title}
                coverImageUrl={song.coverImageUrl}
                isPlaying={player.isPlaying}
                className={player.isPlaying ? "animate-float-slow" : undefined}
              />
            </div>
            <div className={`w-full ${isFullscreen ? "text-left" : "text-center lg:text-left"}`}>
              <h1 className={`font-display font-semibold leading-tight ${isFullscreen ? "truncate text-lg" : "line-clamp-2 text-xl sm:text-2xl"}`}>{song.title}</h1>
              <p className="mt-1 truncate text-sm text-muted-foreground">{song.artist}</p>
              <p className={`inline-flex items-center rounded-full border border-glass-border bg-glass px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground ${isFullscreen ? "mt-2" : "mt-3"}`}>
                {playerLyrics ? `${playerLyrics.lines.length} lines · ${playerLyrics.language}` : "Instrumental"}
              </p>
            </div>
          </div>
        </aside>

        {/* Live lyrics: a compact card by default, the whole stage once expanded */}
        <section
          className={`flex flex-col gap-3 ${
            isFullscreen
              ? "min-h-0 flex-1 md:h-full"
              : lyricsExpanded
                ? "min-h-[calc(100dvh-15rem)] flex-1 lg:min-h-0"
                : "flex-none lg:flex-1 lg:justify-center lg:min-h-0"
          }`}
          aria-label="Synchronized lyrics"
        >
          <div
            className={`relative overflow-hidden rounded-3xl border border-glass-border/80 bg-foreground/[0.035] shadow-lift backdrop-blur-2xl ${
              lyricsOpen
                ? `flex-1 ${isFullscreen ? "min-h-0" : "min-h-[40vh] lg:min-h-0"}`
                : "h-[17rem] flex-none sm:h-[19rem] lg:h-[22rem]"
            }`}
          >
            <AmbientGlow audio={player.audioEl} isPlaying={player.isPlaying} />

            {hasLyricLines && (
              <>
                <p className="pointer-events-none absolute left-5 top-4 z-10 text-[10px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                  Lyrics
                </p>
                {!isFullscreen && (
                  <button
                    type="button"
                    onClick={() => setLyricsExpanded((open) => !open)}
                    aria-expanded={lyricsExpanded}
                    aria-label={lyricsExpanded ? "Collapse lyrics" : "Expand lyrics"}
                    className="absolute right-3 top-3 z-10 inline-flex size-9 items-center justify-center rounded-full border border-glass-border/80 bg-background/60 text-foreground/80 backdrop-blur-xl transition-colors hover:bg-glass hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    {lyricsExpanded ? <Shrink className="size-4" aria-hidden /> : <Expand className="size-4" aria-hidden />}
                  </button>
                )}
              </>
            )}

            <div className={`relative h-full px-3 sm:px-5 ${lyricsOpen ? (isFullscreen ? "min-h-0" : "min-h-[40vh] lg:min-h-0") : ""}`}>
              <LyricsDisplay
                lyrics={playerLyrics}
                subscribeTime={player.subscribeTime}
                onSeek={player.seek}
                translationLanguage={translationLanguage}
                scriptMode={scriptMode}
                translationDisplay={translationDisplay}
                isFullscreen={isFullscreen}
                compact={!lyricsOpen}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Bottom bar: floats over the page on small screens, sits in the layout on desktop */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-5 lg:pointer-events-auto lg:static lg:shrink-0 lg:pb-3">
        <div className="pointer-events-auto mx-auto w-full max-w-3xl rounded-[1.75rem] border border-glass-border/80 bg-background/70 px-3 pb-2 pt-2.5 shadow-lift backdrop-blur-2xl sm:px-7 sm:pb-3 sm:pt-3">
          <ProgressBar duration={duration} subscribeTime={player.subscribeTime} onSeek={player.seek} />
          {/* Everything on a single row: script toggle · transport · sync + translation */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="flex justify-start">
              {showScriptToggle && (
                <ScriptToggle
                  mode={scriptMode}
                  onChange={setScriptMode}
                  needsRomanization={needsRomanization}
                  romanizing={romanizationLoading}
                  onRomanize={romanizeLyrics}
                />
              )}
            </div>
            <PlayerControls
              isPlaying={player.isPlaying}
              onToggle={player.toggle}
              onPrevious={goPrevious}
              onNext={() => (nextItem ? goTo(nextItem.id, player.isPlaying) : player.seek(duration))}
            />
            <div className="flex items-center justify-end gap-1.5">
              {playerLyrics && (
                <>
                  <SyncChip
                    aligned={wordsAligned}
                    needsAlignment={needsWordAlignment}
                    loading={wordAlignmentLoading}
                    onAlign={alignWordTimings}
                  />
                  {showTranslationMenu && (
                    <TranslationMenu
                      language={translationLanguage}
                      onLanguageChange={setTranslationLanguage}
                      display={translationDisplay}
                      onDisplayChange={setTranslationDisplay}
                      needsTranslation={needsTranslation}
                      loading={translationLoading}
                      onTranslate={translateLyrics}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
