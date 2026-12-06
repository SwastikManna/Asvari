# Roadmap
- [x] Real AI transcription with line/word timings replacing placeholder lyrics
- [x] Save songs + lyrics online (survive refresh)
- [x] Library page listing saved songs
- [x] Beat detection pass: snap lines to tempo grid, re-sync words
- [x] Fix progress bar cursor not matching playback position
- [x] Word-by-word timing from the audio (ElevenLabs forced alignment), with clear failure messages
- [x] Tests for the word-alignment matcher
- [x] "Align words" for every older song from the Library

## Next
- [ ] Tests for the processing pipeline and the share-link player
- [ ] Check the player on real phones (header and bottom bar are crowded on narrow screens)
- [ ] Keyboard and screen-reader pass over the lyrics view and the player menus
- [ ] Retry buttons for romanization and beat tracking when a step fails after upload
- [x] Move browser storage keys to `asvari:*` with a copy-forward migration (old keys and old backups still work)
- [ ] Move the public URL and social-card links to Asvari once the domain is changed in Lovable

