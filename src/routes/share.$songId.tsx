import { createFileRoute, Link } from "@tanstack/react-router";
import { AudioPlayer } from "@/components/AudioPlayer";
import { RouteError } from "@/components/RouteError";
import { getPublicSongFn } from "@/lib/share.functions";

// Link previews (WhatsApp, Discord, Telegram...) show this image. Song covers are private,
// expiring links, so every shared song uses the site card.
const SHARE_IMAGE = "https://lyricflow-swastik.lovable.app/og-image.jpg";

const clip = (value: string, max = 80) => (value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value);

export const Route = createFileRoute("/share/$songId")({
  // The song is loaded on the server, before the page is sent, so the preview card
  // and the browser tab show the real title instead of a generic one.
  loader: async ({ params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.songId)) return null;
    try {
      return await getPublicSongFn({ data: { id: params.songId } });
    } catch {
      return null;
    }
  },
  head: ({ loaderData }) => {
    const song = loaderData?.song;
    const artist = song?.artist?.trim();
    const hasArtist = Boolean(artist) && artist!.toLowerCase() !== "unknown artist";
    const title = song
      ? `${clip(song.title)}${hasArtist ? ` · ${clip(artist!, 40)}` : ""} — Asvari`
      : "Listen with live lyrics — Asvari";
    const description = song
      ? `Listen to “${clip(song.title)}”${hasArtist ? ` by ${clip(artist!, 40)}` : ""} with lyrics synced as it plays.`
      : "A song shared with you on Asvari, with lyrics synced as it plays.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "music.song" },
        { property: "og:site_name", content: "Asvari" },
        { property: "og:image", content: SHARE_IMAGE },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: SHARE_IMAGE },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  pendingComponent: SharePending,
  component: SharePage,
  errorComponent: RouteError,
});

function SharePending() {
  return (
    <main className="bg-stage flex min-h-dvh items-center justify-center bg-background text-muted-foreground">
      Loading track…
    </main>
  );
}

function SharePage() {
  const data = Route.useLoaderData();

  if (!data) {
    return (
      <main className="bg-stage flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <h1 className="font-display text-2xl font-semibold">This link isn't available</h1>
        <p className="max-w-sm text-muted-foreground">The owner may have stopped sharing this song.</p>
        <Link to="/" className="rounded-full bg-primary px-6 py-3 font-medium text-primary-foreground shadow-glow">
          Discover Asvari
        </Link>
      </main>
    );
  }
  return <AudioPlayer key={data.song.id} song={data.song} lyrics={data.lyrics?.synchronizedLyrics ?? null} shared />;
}
