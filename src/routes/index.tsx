import { AccountButton } from "@/components/AccountButton";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Disc3 } from "lucide-react";
import { listRecentSongs } from "@/api/songs";
import { formatTime } from "@/hooks/useAudioPlayer";
import type { LibrarySong } from "@/lib/songs.functions";
import { LatestSongMiniPlayer } from "@/components/LatestSongMiniPlayer";
import { RouteError } from "@/components/RouteError";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Asvari — Karaoke-style synced lyrics for any song" },
      {
        name: "description",
        content:
          "Upload a song and get karaoke-style lyrics that highlight word by word as it plays. Switch between the original script, Latin-letter pronunciation, and optional translations.",
      },
      { property: "og:title", content: "Asvari — Karaoke-style synced lyrics for any song" },
      { property: "og:url", content: "https://lyricflow-swastik.lovable.app/" },
      { property: "og:type", content: "website" },
      {
        property: "og:description",
        content:
          "Turn any song into a karaoke experience: AI-transcribed lyrics, word-by-word highlighting, romanization, and translation.",
      },
      { property: "og:image", content: "https://lyricflow-swastik.lovable.app/og-image.jpg" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Asvari — Karaoke-style synced lyrics for any song" },
      {
        name: "twitter:description",
        content: "Turn any song into a karaoke experience with word-by-word synced lyrics, romanization, and translation.",
      },
      { name: "twitter:image", content: "https://lyricflow-swastik.lovable.app/og-image.jpg" },
    ],
    links: [{ rel: "canonical", href: "https://lyricflow-swastik.lovable.app/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Asvari",
          url: "https://lyricflow-swastik.lovable.app/",
          description: "Follow song lyrics in the original script or as phonetic romanization, with optional translation and playback timing.",
          applicationCategory: "MultimediaApplication",
          operatingSystem: "All",
          browserRequirements: "Requires a modern web browser with JavaScript enabled.",
          featureList: [
            "AI-generated song transcription",
            "Romanized lyrics in Latin letters",
            "Optional lyric translation",
            "Lyrics timed to audio playback",
            "Editable lyric text and timing",
          ],
          publisher: { "@type": "Organization", name: "Asvari" },
        }),
      },
    ],
  }),
  component: Home,
  errorComponent: RouteError,
});

function Home() {
  const navigate = useNavigate();
  const [songs, setSongs] = useState<LibrarySong[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const loadSongs = useCallback(() => {
    setSongs(null);
    setLoadError(false);
    listRecentSongs()
      .then(setSongs)
      .catch(() => {
        setSongs([]);
        setLoadError(true);
      });
  }, []);

  useEffect(() => loadSongs(), [loadSongs]);

  return (
    <main className="grain bg-stage min-h-screen bg-background">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
        <Link to="/" aria-label="Asvari home" className="inline-flex shrink-0 items-center gap-2 sm:gap-3">
          <img src="/logo-mark.svg" alt="" aria-hidden className="h-7 w-auto sm:h-10" />
          <span className="font-display text-xl font-semibold tracking-tight text-primary sm:text-3xl">Asvari</span>
        </Link>
        <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
          <AccountButton />
          <Link to="/library" className="rounded-full px-2 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground transition-colors hover:text-foreground sm:px-4 sm:text-xs sm:tracking-[0.14em]">
            Library
          </Link>
          <Link to="/upload" className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-2 text-[11px] font-bold uppercase tracking-[0.06em] text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 sm:gap-2 sm:px-4 sm:text-xs sm:tracking-[0.12em]">
            Upload <ArrowRight className="size-3" />
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid w-full max-w-6xl items-center gap-7 px-4 pb-8 pt-4 sm:gap-10 sm:px-8 sm:pb-12 sm:pt-8 lg:min-h-[460px] lg:grid-cols-[1fr_1fr] lg:gap-14 lg:pt-6">
        <div className="animate-rise-in">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary sm:tracking-[0.24em]">
            <span className="h-px w-5 bg-primary" /> Lyrics that follow your song
          </p>
          <h1 className="mt-2.5 max-w-xl font-display text-[2.1rem] leading-[1] tracking-[-0.05em] sm:mt-4 sm:text-[3.6rem] lg:text-[4.2rem]">
            Follow every lyric.
            <br />
            <span className="font-display italic tracking-[-0.05em] text-primary">In any script.</span>
          </h1>
          <p className="mt-3 max-w-sm text-xs leading-5 text-muted-foreground sm:mt-5 sm:text-sm sm:leading-6">
            Upload a song and follow its lyrics as it plays. Switch between the original script and a Latin-letter pronunciation, or request a translation when you need one.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 sm:mt-6 sm:gap-4">
            <Link to="/upload" className="inline-flex items-center gap-2.5 rounded-full bg-primary px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 sm:gap-3 sm:px-5 sm:py-3 sm:text-xs">
              Upload a song <ArrowRight className="size-3.5" />
            </Link>
            <a href="#lyric-preview" className="rounded-full px-2 py-2 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline sm:px-3 sm:py-3">
              See a lyric preview
            </a>
            <span className="w-full text-[11px] text-muted-foreground sm:w-auto sm:text-xs">MP3 · MP4 · WAV · M4A · FLAC · up to 20 MB</span>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[400px] lg:justify-self-end">
          <div className="pointer-events-none absolute -inset-3 rounded-[42%] border border-primary/[0.08]" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 size-[260px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/10 sm:size-[380px]" />
          <div className="animate-orbit pointer-events-none absolute left-1/2 top-1/2 hidden size-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/[0.06] sm:block sm:size-[470px]" />
          <div id="lyric-preview" className="scroll-mt-6">
            <LatestSongMiniPlayer song={songs?.[0] ?? null} loading={songs === null} unavailable={loadError} />
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl border-t border-glass-border/60 px-4 pb-8 pt-6 sm:px-8 sm:pb-12 sm:pt-10">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary sm:text-xs">Your archive</p>
            <h2 className="mt-1.5 font-display text-lg tracking-[-0.04em] sm:mt-2 sm:text-2xl">Your songs</h2>
          </div>
          <Link to="/library" className="pb-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary">{songs?.length ? `${songs.length} songs` : "Open library"}</Link>
        </div>

        {songs === null ? (
          <p className="mt-4 text-sm text-muted-foreground sm:mt-5" role="status">Loading your archive…</p>
        ) : loadError ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-glass-border px-4 py-3 sm:mt-5 sm:py-4">
            <p className="text-xs text-muted-foreground">Your archive couldn’t load. Check your connection and try again.</p>
            <button type="button" onClick={loadSongs} className="ml-auto text-xs font-semibold text-primary">Try again</button>
          </div>
        ) : songs.length > 0 ? (
          <ul className="mt-4 divide-y divide-glass-border/50 sm:mt-5">
            {songs.slice(0, 3).map((song) => (
              <li key={song.id} className="flex items-center gap-3 py-1 sm:py-1.5">
                <button type="button" onClick={() => navigate({ to: song.processingStatus === "READY" ? "/player/$songId" : "/processing/$songId", params: { songId: song.id } })} className="group -mx-2 flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition-all duration-200 hover:-translate-y-px hover:bg-glass hover:shadow-lift focus-visible:bg-glass focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:translate-y-0 active:scale-[0.995] sm:py-2.5">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-glass-border bg-gradient-to-br from-primary/20 to-accent/10 text-primary transition-all duration-200 group-hover:border-primary/50 group-hover:shadow-glow group-focus-visible:border-primary/50 sm:size-10"><Disc3 className="size-4 transition-transform duration-500 group-hover:rotate-[60deg] sm:size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-sm font-semibold transition-colors group-hover:text-primary">{song.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{song.artist} <span className="mx-1 text-primary/60">·</span> {song.lineCount ? `${song.lineCount} lines` : "Preparing lyrics"}</span>
                  </span>
                  <span className="hidden text-xs tabular-nums text-muted-foreground transition-colors group-hover:text-foreground sm:block">{song.duration ? formatTime(song.duration) : "—"}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-glass-border px-4 py-3 sm:mt-5 sm:py-4">
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary"><Disc3 className="size-4" /></span>
            <p className="text-sm text-muted-foreground">No songs uploaded yet.</p>
            <Link to="/upload" className="ml-auto text-xs font-semibold text-primary">Upload a song <ArrowRight className="ml-1 inline size-3" /></Link>
          </div>
        )}
      </section>

      <section aria-labelledby="how-it-works-title" className="mx-auto w-full max-w-6xl border-t border-glass-border/60 px-4 py-6 sm:px-8 sm:py-12">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary sm:text-xs">How it works</p>
        <h2 id="how-it-works-title" className="mt-1.5 max-w-2xl font-display text-xl tracking-[-0.04em] sm:mt-2 sm:text-3xl">
          Your song, with lyrics you can follow.
        </h2>
        {/* Slim numbered rows on phones; three cards from tablet width up */}
        <div className="mt-4 grid gap-2 sm:mt-7 sm:grid-cols-3 sm:gap-4">
          {[
            { number: "01", title: "Upload a track", copy: "Choose an MP3, MP4, WAV or M4A file up to 20 MB." },
            { number: "02", title: "Review the lyrics", copy: "Asvari transcribes the vocals. Correct words or timing in the editor if needed." },
            { number: "03", title: "Choose how to read", copy: "Follow the original script, Latin-letter pronunciation, or request a translation." },
          ].map((step) => (
            <article key={step.number} className="flex items-start gap-3 rounded-xl border border-glass-border bg-glass/45 p-3 sm:block sm:rounded-2xl sm:p-5">
              <p className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 font-mono-ui text-[11px] text-primary sm:block sm:size-auto sm:rounded-none sm:border-0 sm:bg-transparent sm:text-xs">{step.number}</p>
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold sm:mt-3 sm:text-lg">{step.title}</h3>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground sm:mt-2 sm:text-sm sm:leading-6">{step.copy}</p>
              </div>
            </article>
          ))}
        </div>
        <Link to="/romanized-lyrics" className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-primary underline-offset-4 hover:underline sm:mt-5 sm:text-sm">
          How romanized lyrics work <ArrowRight className="size-4" aria-hidden />
        </Link>
      </section>
    </main>
  );
}
