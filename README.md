# Asvari

Asvari turns uploaded songs into synchronized lyric experiences. It transcribes tracks, creates phonetic romanizations, detects beats, and plays lyrics alongside the audio. The library, player, and lyric editor are built with React, TanStack Start, and Supabase.

## Development

You need Node.js and npm.

```sh
npm install
npm run dev
```

Other scripts: `npm run lint`, `npm run build`, and `npm test` (unit tests for the word-alignment matcher; needs Node 22.18 or newer).

The app stores uploaded tracks and lyrics in Supabase. Configure the Supabase environment used by the server before uploading songs.

## Configuration

`.env` holds only the public Supabase values (project id, URL and publishable key), which Lovable generates and which are safe to ship to the browser. Everything below is a server-side secret: set it in Lovable Cloud or your local server environment, and never give it a `VITE_` prefix.

| Name | Needed for |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Server access to songs and audio storage |
| `LOVABLE_API_KEY` | AI transcription, romanization and translation |
| `ELEVENLABS_API_KEY` | Optional. Word-by-word timing (see below) |
| `LOVABLE_CRON_SECRET` | Scheduled jobs |

Browser storage uses `asvari:*` keys. Values saved under the earlier `lyricflow:*` names (above all the device id that links a browser to its library) are copied over on first read, and old `lyricflow-library-access` backup files still restore. The published domain and social-card links still use `lyricflow-swastik.lovable.app` until the domain is changed in Lovable.

## Audio-based word timing

Asvari transcribes a song, then can send the saved audio and transcript to ElevenLabs Forced Alignment to locate each word in the recording. Add `ELEVENLABS_API_KEY` as a server-side secret in Lovable Cloud (or your local server environment) to enable word-by-word highlighting. Keep it server-side; do not use a `VITE_` prefix.

The alignment request sends the uploaded audio and lyrics to ElevenLabs and uses the account associated with that key; usage follows that account's pricing. Without the key, the player stays in line-level timing and offers an alignment button for existing songs. Word timing is shown only when the aligner returns timings that match the transcript.

## Security model

Songs and playlists belong to an anonymous library id kept in the browser (or to a signed-in account that linked it). That id is the credential for the library, so the server treats it as a secret:

- Only well-formed random ids are accepted, and the id is never sent back inside song data or stored in audio file paths. Older uploads are moved to `audio/<song id>` the first time a link to them is created.
- Links to a shared song's audio expire after an hour (the owner's own links last six hours), so unsharing takes effect quickly.
- A library that is already linked to one account can't be claimed by another.
- Uploads, transcription, romanization, translation and word alignment are rate limited per library and per network address, a library holds at most 200 songs, and a song whose lyrics are finished is never transcribed again. The limiter keeps its counts in server memory, so it is a brake on abuse rather than an exact global quota.
- Anyone who has a library's backup file or id can use and delete that library. For stronger guarantees, sign in so the library is tied to an account.

## Error reporting

Uncaught browser errors, route error screens, server errors and failed word alignment or romanization are sent to the Sentry project `darkdomain/asvari` by `src/lib/sentry.ts`. It uses no extra package (the official TanStack Start SDK needs a newer `@tanstack/react-start` than this app uses) and sends only the error text, a stack trace and the page path, with ids replaced by `<id>`. The DSN in that file is a public client key. Traces, logs and session replay need the full SDK; see the roadmap.
