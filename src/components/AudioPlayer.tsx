import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { UpNextDrawer } from "./UpNextDrawer";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { ShareButton } from "./ShareButton";
import { SingAlongMenu } from "./SingAlongMenu";
import { consumeAutoplay, loadQueue, requestAutoplay, type QueueItem } from "@/lib/play-queue";
import { ArrowLeft, AudioLines, ChevronDown, House, Languages, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { AmbientGlow } from "./AmbientGlow";
import { AlbumArtwork } from "./AlbumArtwork";
import { LyricsDisplay } from "./LyricsDisplay";
import { LyricExportMenu } from "./LyricExportMenu";
import { PlayerControls } from "./PlayerControls";
import { ProgressBar } from "./ProgressBar";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { getDeviceId, setSongDuration } from "@/api/songs";
import { alignSavedSong } from "@/lib/ai-transcription";
import { romanizeSavedSong } from "@/lib/ai-romanization";
import { translateSavedSong } from "@/lib/ai-translation";
import { languageName, TRANSLATION_LANGUAGES } from "@/lib/languages";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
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

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-glass-border" />;

/** The full immersive player: artwork + metadata, live lyrics, transport. */
export function AudioPlayer({ song, lyrics, shared }: AudioPlayerProps) {
  const player = useAudioPlayer(song.audioFileUrl || undefined);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playerLyrics, setPlayerLyrics] = useState(lyrics);
  const [translationLanguage, setTranslationLanguage] = useState("en");
  const [scriptMode, setScriptMode] = useState<LyricsScriptMode>("original");
  const [translationDisplay, setTranslationDisplay] = useState<TranslationDisplayMode>("dual");
  const [translationLoading, setTranslationLoading] = useState(false);
  const [romanizationLoading, setRomanizationLoading] = useState(false);
  const [wordAlignmentLoading, setWordAlignmentLoading] = useState(false);

  useEffect(() => setPlayerLyrics(lyrics), [lyrics]);

  // ---- Queue & continuous play ----
  const navigate = useNavigate();
  const [queue, setQueueItems] = useState<QueueItem[]>([]);
  const [autoAdvance, setAutoAdvanceState] = useState(true);
  useEffect(() => {
    setAutoAdvanceState(window.localStorage.getItem("lyricflow:auto-advance") !== "0");
  }, []);
  const setAutoAdvance = (value: boolean) => {
    setAutoAdvanceState(value);
    window.localStorage.setItem("lyricflow:auto-advance", value ? "1" : "0");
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
  const needsTranslation = Boolean(playerLyrics && !sameLanguage && playerLyrics.lines.some((line) => !line.translations?.[translationLanguage]?.trim()));
  const needsRomanization = Boolean(playerLyrics?.lines.some((line) => !line.romanization?.trim()));
  const needsWordAlignment = Boolean(playerLyrics?.lines.length && playerLyrics.wordTimingSource !== "audio-aligned");

  const alignWordTimings = async () => {
    if (!playerLyrics || wordAlignmentLoading) return;
    setWordAlignmentLoading(true);
    try {
      const result = await alignSavedSong(song.id, getDeviceId());
      setPlayerLyrics(result.lyrics);
      if (result.aligned) toast.success("Word timings aligned to the recording.");
      else if (result.reason === "not_configured") {
        toast.error("Word alignment isn't set up yet. Add ELEVENLABS_API_KEY to the app's server secrets.");
      } else {
        toast.error("The words couldn't be matched to this recording. Check the lyrics and try again.");
      }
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
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [player]);

  const lyricsControls = playerLyrics && (
    <div className={`border border-glass-border/80 bg-background/45 backdrop-blur-2xl ${isFullscreen ? "rounded-2xl p-3" : "rounded-3xl p-4 shadow-lift sm:p-5"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
            <AudioLines className="size-3.5" aria-hidden /> Live lyrics
          </p>
          <h2 className={`mt-1 font-display ${isFullscreen ? "text-base sm:text-lg" : "text-xl"}`}>{isFullscreen ? "Lyric display" : "Choose how lyrics appear"}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {isFullscreen ? "Choose the script and subtitle language." : "Keep the original script or read the same words phonetically."}
          </p>
        </div>
        <span className="rounded-full border border-glass-border bg-glass px-3 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          {languageName(playerLyrics.language.split("-")[0] ?? playerLyrics.language)} · {playerLyrics.lines.length} lines
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-glass-border/60 pt-3">
        <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground" title="Only audio-aligned timings are used for word-by-word highlighting.">
          {playerLyrics.wordTimingSource === "audio-aligned" ? "Word-by-word timing · audio aligned" : "Line timing · word-by-word sync not set"}
        </span>
        {needsWordAlignment && (
          <button
            type="button"
            onClick={alignWordTimings}
            disabled={wordAlignmentLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/[0.08] px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/[0.15] disabled:opacity-60"
          >
            {wordAlignmentLoading ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <AudioLines className="size-3.5" aria-hidden />}
            {wordAlignmentLoading ? "Aligning words…" : "Align words to audio"}
          </button>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Lyric script">
        <button
          type="button"
          aria-pressed={scriptMode === "original"}
          onClick={() => setScriptMode("original")}
          className={`rounded-2xl border text-left transition-all duration-200 ${isFullscreen ? "p-2.5" : "p-3 sm:p-4"} ${scriptMode === "original" ? "border-primary/55 bg-primary/[0.09] shadow-glow" : "border-glass-border bg-glass/50 hover:border-primary/30 hover:bg-glass"}`}
        >
          <span className={`flex items-center gap-2 font-display ${isFullscreen ? "text-sm lg:text-base" : "text-base sm:text-lg"}`}><AudioLines className="size-4 text-primary" aria-hidden /> Original script</span>
          {!isFullscreen && <span className="mt-1 block pl-6 text-[10px] leading-relaxed text-muted-foreground sm:text-xs">As written in the song’s language</span>}
        </button>
        <button
          type="button"
          aria-pressed={scriptMode === "romanized"}
          onClick={() => setScriptMode("romanized")}
          className={`rounded-2xl border text-left transition-all duration-200 ${isFullscreen ? "p-2.5" : "p-3 sm:p-4"} ${scriptMode === "romanized" ? "border-primary/55 bg-primary/[0.09] shadow-glow" : "border-glass-border bg-glass/50 hover:border-primary/30 hover:bg-glass"}`}
        >
          <span className={`flex items-center gap-2 font-display ${isFullscreen ? "text-sm lg:text-base" : "text-base sm:text-lg"}`}><Languages className="size-4 text-primary" aria-hidden /> Romanized</span>
          {!isFullscreen && <span className="mt-1 block pl-6 text-[10px] leading-relaxed text-muted-foreground sm:text-xs">Same words, written by sound</span>}
        </button>
      </div>

      {needsRomanization && (
        <div className="mt-3">
          <button type="button" onClick={romanizeLyrics} disabled={romanizationLoading} className="inline-flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/[0.08] px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/[0.15] disabled:opacity-60">
            {romanizationLoading ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Languages className="size-3.5" aria-hidden />}
            {romanizationLoading ? "Writing pronunciations…" : "Create romanized lyrics"}
          </button>
        </div>
      )}

      <details className="group mt-3 rounded-2xl border border-glass-border/70 bg-background/25">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-3 py-3 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2"><Languages className="size-4 text-primary" aria-hidden /> Translation options</span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className={`grid gap-2.5 border-t border-glass-border/60 p-3 ${isFullscreen ? "grid-cols-1 lg:grid-cols-2" : "sm:grid-cols-2"}`}>
          <div className="rounded-xl border border-glass-border/70 bg-background/35 p-2.5">
            <label htmlFor="player-translation-language" className="mb-1.5 block text-xs font-medium text-muted-foreground">Translation language</label>
            <Select value={translationLanguage} onValueChange={setTranslationLanguage}>
              <SelectTrigger id="player-translation-language" aria-label="Translation language" className="h-10 rounded-xl border-glass-border bg-glass text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TRANSLATION_LANGUAGES.map((language) => <SelectItem key={language.code} value={language.code}>{language.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="rounded-xl border border-glass-border/70 bg-background/35 p-2.5">
            <label htmlFor="player-translation-display" className="mb-1.5 block text-xs font-medium text-muted-foreground">Subtitle display</label>
            <Select value={translationDisplay} onValueChange={(value) => setTranslationDisplay(value as TranslationDisplayMode)}>
              <SelectTrigger id="player-translation-display" aria-label="Translation subtitle display" className="h-10 rounded-xl border-glass-border bg-glass text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dual">Show under lyrics</SelectItem>
                <SelectItem value="translated">Translation only</SelectItem>
                <SelectItem value="hidden">Hide translation</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {needsTranslation && (
            <button type="button" onClick={translateLyrics} disabled={translationLoading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow transition-opacity hover:opacity-90 disabled:opacity-60 sm:col-span-2 sm:justify-self-start">
              {translationLoading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Languages className="size-4" aria-hidden />}
              {translationLoading ? "Translating…" : `Translate to ${languageName(translationLanguage)}`}
            </button>
          )}
        </div>
      </details>
    </div>
  );

  return (
    <div ref={shellRef} className={`bg-stage relative flex flex-col bg-background ${isFullscreen ? "h-dvh min-h-0 overflow-hidden" : "min-h-screen"}`}>
      <audio ref={player.attach} {...player.audioProps} className="hidden" />

      <header className="sticky top-0 z-20 px-3 pt-3 sm:px-8 sm:pt-4">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 rounded-full border border-glass-border/80 bg-background/55 p-1.5 shadow-lift backdrop-blur-2xl">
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

          <nav aria-label="Player actions" className="flex items-center gap-0.5">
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
          </nav>
        </div>
      </header>

      <div className={`mx-auto flex w-full flex-1 px-4 sm:px-8 ${isFullscreen ? "min-h-0 max-w-[1600px] flex-col gap-3 overflow-hidden pb-44 pt-3 md:flex-row md:gap-4 md:pb-44 lg:gap-5 lg:pb-32" : "max-w-6xl flex-col gap-6 pb-44 pt-6 sm:gap-8 sm:pt-8 lg:flex-row lg:gap-14 lg:pb-44"}`}>
        {/* Artwork + metadata */}
        <aside className={isFullscreen ? "flex min-h-0 w-full shrink-0 flex-col gap-3 overflow-y-auto pr-1 md:w-[280px] lg:w-[360px]" : "lg:sticky lg:top-28 lg:h-fit lg:w-[300px] lg:shrink-0 xl:w-[340px]"}>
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
          <div className={isFullscreen ? "mx-auto hidden w-full max-w-[200px] flex-col items-center gap-2.5 lg:mx-0 lg:flex lg:items-start" : "mx-auto flex max-w-[220px] flex-col items-center gap-5 sm:max-w-[260px] lg:mx-0 lg:max-w-none lg:items-start"}>
            <div className="relative w-full">
              <div aria-hidden className={`pointer-events-none absolute inset-4 -z-10 rounded-full bg-primary/25 blur-3xl transition-opacity duration-1000 ${player.isPlaying ? "opacity-100" : "opacity-40"}`} />
              <AlbumArtwork
                title={song.title}
                coverImageUrl={song.coverImageUrl}
                isPlaying={player.isPlaying}
                className={player.isPlaying ? "animate-float-slow" : undefined}
              />
            </div>
            <div className={`w-full ${isFullscreen ? "text-left" : "text-center lg:text-left"}`}>
              <h1 className={`truncate font-display font-semibold ${isFullscreen ? "text-lg" : "text-xl sm:text-2xl"}`}>{song.title}</h1>
              <p className="mt-1 truncate text-sm text-muted-foreground">{song.artist}</p>
              <p className={`text-[0.7rem] uppercase tracking-[0.25em] text-muted-foreground/70 ${isFullscreen ? "mt-1.5" : "mt-3"}`}>
                {playerLyrics ? `${playerLyrics.lines.length} lines • ${playerLyrics.language}` : "Instrumental"}
              </p>
            </div>
          </div>
          {lyricsControls}
        </aside>

        {/* Live lyrics */}
        <section className={`flex flex-1 flex-col gap-3 ${isFullscreen ? "min-h-0 md:h-full" : "min-h-[55vh] lg:h-[calc(100vh-16.5rem)] lg:min-h-[480px]"}`} aria-label="Synchronized lyrics">
          <div className={`relative flex-1 overflow-hidden rounded-3xl border border-glass-border/80 bg-foreground/[0.035] shadow-lift backdrop-blur-2xl ${isFullscreen ? "min-h-0" : "min-h-[40vh] lg:min-h-0"}`}>
            <AmbientGlow audio={player.audioEl} isPlaying={player.isPlaying} />
            <div className={`relative h-full px-3 sm:px-5 ${isFullscreen ? "min-h-0" : "min-h-[40vh] lg:min-h-0"}`}>
              <LyricsDisplay
                lyrics={playerLyrics}
                subscribeTime={player.subscribeTime}
                onSeek={player.seek}
                translationLanguage={translationLanguage}
                scriptMode={scriptMode}
                translationDisplay={translationDisplay}
                isFullscreen={isFullscreen}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Transport: a floating, centred glass card */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 px-3 pb-3 sm:px-8 sm:pb-5">
        <div className="pointer-events-auto mx-auto w-full max-w-3xl rounded-[1.75rem] border border-glass-border/80 bg-background/70 px-4 pb-3 pt-3 shadow-lift backdrop-blur-2xl sm:px-6 sm:pt-4">
          <ProgressBar duration={duration} subscribeTime={player.subscribeTime} onSeek={player.seek} />
          <div className="mt-1">
            <PlayerControls
              isPlaying={player.isPlaying}
              volume={player.volume}
              isMuted={player.isMuted}
              isFullscreen={isFullscreen}
              onToggle={player.toggle}
              onPrevious={goPrevious}
              onNext={() => (nextItem ? goTo(nextItem.id, player.isPlaying) : player.seek(duration))}
              onVolumeChange={player.setVolume}
              onToggleMute={player.toggleMute}
              onToggleFullscreen={toggleFullscreen}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
