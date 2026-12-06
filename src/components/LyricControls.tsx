import { AudioLines, Globe, Languages, LoaderCircle, Type } from "lucide-react";
import { languageName, TRANSLATION_LANGUAGES } from "@/lib/languages";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import type { LyricsScriptMode, TranslationDisplayMode } from "./LyricLine";

const pillBase =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:h-9 sm:px-3";

interface ScriptToggleProps {
  mode: LyricsScriptMode;
  onChange: (mode: LyricsScriptMode) => void;
  /** Romanized lyrics have not been generated for every line yet. */
  needsRomanization: boolean;
  romanizing: boolean;
  onRomanize: () => void;
}

/** Original / Romanized switch for the bottom bar. */
export function ScriptToggle({ mode, onChange, needsRomanization, romanizing, onRomanize }: ScriptToggleProps) {
  return (
    <div role="group" aria-label="Lyric script" className="inline-flex items-center gap-0.5 rounded-full border border-glass-border bg-background/50 p-0.5">
      <button
        type="button"
        aria-pressed={mode === "original"}
        aria-label="Original script"
        title="Show the lyrics as written in the song’s language"
        onClick={() => onChange("original")}
        className={`${pillBase} ${mode === "original" ? "bg-primary text-primary-foreground shadow-glow" : "text-muted-foreground hover:text-foreground"}`}
      >
        <Type className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">Original</span>
      </button>
      <button
        type="button"
        aria-pressed={mode === "romanized"}
        aria-label="Romanized script"
        title={needsRomanization ? "Write the same words by sound (generates on first use)" : "Show the same words, written by sound"}
        disabled={romanizing}
        onClick={() => (needsRomanization ? onRomanize() : onChange("romanized"))}
        className={`${pillBase} disabled:opacity-70 ${mode === "romanized" ? "bg-primary text-primary-foreground shadow-glow" : "text-muted-foreground hover:text-foreground"}`}
      >
        {romanizing ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Languages className="size-3.5" aria-hidden />}
        <span className="hidden sm:inline">{romanizing ? "Writing…" : "Romanized"}</span>
      </button>
    </div>
  );
}

interface SyncChipProps {
  aligned: boolean;
  needsAlignment: boolean;
  loading: boolean;
  onAlign: () => void;
}

/** Shows word-by-word sync status, or offers to align the words. */
export function SyncChip({ aligned, needsAlignment, loading, onAlign }: SyncChipProps) {
  if (aligned) {
    return (
      <span
        className="hidden h-9 items-center gap-2 rounded-full border border-glass-border bg-background/50 px-3 text-xs text-muted-foreground sm:inline-flex"
        title="Words are highlighted one by one, aligned to the recording."
      >
        <span className="size-1.5 rounded-full bg-primary shadow-glow" />
        Word sync
      </span>
    );
  }
  if (!needsAlignment) return null;
  return (
    <button
      type="button"
      onClick={onAlign}
      disabled={loading}
      aria-label="Align words to the recording"
      title="Line sync only. Align the words to the recording for word-by-word highlighting."
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-70 sm:h-9 sm:px-3"
    >
      {loading ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <AudioLines className="size-3.5" aria-hidden />}
      <span className="hidden sm:inline">{loading ? "Aligning…" : "Align words"}</span>
    </button>
  );
}

interface TranslationMenuProps {
  language: string;
  onLanguageChange: (code: string) => void;
  display: TranslationDisplayMode;
  onDisplayChange: (mode: TranslationDisplayMode) => void;
  needsTranslation: boolean;
  loading: boolean;
  onTranslate: () => void;
}

/** Translation button that opens a small panel above the bottom bar. */
export function TranslationMenu({ language, onLanguageChange, display, onDisplayChange, needsTranslation, loading, onTranslate }: TranslationMenuProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Translation options"
          className="inline-flex h-8 items-center gap-2 rounded-full border border-glass-border bg-background/50 px-2.5 text-sm font-medium text-foreground/80 transition-colors hover:bg-glass hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=open]:bg-glass data-[state=open]:text-foreground sm:h-9 sm:px-3"
        >
          <Globe className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Translation</span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={14} className="w-72 space-y-4 p-4">
        <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
          <Globe className="size-3.5" aria-hidden /> Translation
        </p>
        <div>
          <label htmlFor="player-translation-language" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Language</label>
          <Select value={language} onValueChange={onLanguageChange}>
            <SelectTrigger id="player-translation-language" aria-label="Translation language" className="h-10 rounded-xl border-glass-border bg-glass text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TRANSLATION_LANGUAGES.map((item) => <SelectItem key={item.code} value={item.code}>{item.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="player-translation-display" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Show</label>
          <Select value={display} onValueChange={(value) => onDisplayChange(value as TranslationDisplayMode)}>
            <SelectTrigger id="player-translation-display" aria-label="Translation subtitle display" className="h-10 rounded-xl border-glass-border bg-glass text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dual">Under the lyrics</SelectItem>
              <SelectItem value="translated">Translation only</SelectItem>
              <SelectItem value="hidden">Hidden</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {needsTranslation && (
          <button
            type="button"
            onClick={onTranslate}
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 disabled:opacity-60"
          >
            {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Languages className="size-4" aria-hidden />}
            {loading ? "Translating…" : `Translate to ${languageName(language)}`}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
