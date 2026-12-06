# Roadmap
- [x] Real AI transcription with line/word timings replacing placeholder lyrics
- [x] Save songs + lyrics online (survive refresh)
- [x] Library page listing saved songs
- [x] Beat detection pass: snap lines to tempo grid, re-sync words
- [x] Fix progress bar cursor not matching playback position
- [x] Word-by-word timing from the audio (ElevenLabs forced alignment), with clear failure messages
- [x] Tests for the word-alignment matcher
- [x] "Align words" for every older song from the Library

- [x] Security hardening: opaque audio paths, strict library ids, shorter share links, rate limits and credit guards

- [x] Error reporting to Sentry (errors only, no extra dependency)

## Next
- [ ] Tests for the processing pipeline and the share-link player
- [ ] Check the player on real phones (header and bottom bar are crowded on narrow screens)
- [ ] Keyboard and screen-reader pass over the lyrics view and the player menus
- [ ] Retry buttons for romanization and beat tracking when a step fails after upload
- [x] Move browser storage keys to `asvari:*` with a copy-forward migration (old keys and old backups still work)
- [ ] Move the public URL and social-card links to Asvari once the domain is changed in Lovable
- [ ] Require sign-in for libraries (instead of an anonymous browser id) and add row-level security policies, which would remove the remaining shared-secret risk
- [ ] Store rate-limit counters in the database so limits hold across server instances
- [ ] Switch to the full Sentry SDK (`@sentry/tanstackstart-react`) after upgrading `@tanstack/react-start` to 1.169 or newer, for traces, logs, replay and source maps

