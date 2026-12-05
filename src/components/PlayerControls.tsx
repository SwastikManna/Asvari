import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { cn } from "@/lib/utils";

interface PlayerControlsProps {
  isPlaying: boolean;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
}

const iconButton =
  "inline-flex size-11 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-glass hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

/** Just the three transport buttons. Volume and fullscreen live in the top bar. */
export function PlayerControls({ isPlaying, onToggle, onPrevious, onNext }: PlayerControlsProps) {
  return (
    <div className="flex items-center justify-center gap-4 sm:gap-8">
      <button type="button" className={iconButton} onClick={onPrevious} aria-label="Previous">
        <SkipBack className="size-5" />
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-label={isPlaying ? "Pause" : "Play"}
        className={cn(
          "inline-flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground sm:size-16",
          "shadow-glow transition-transform hover:scale-105 active:scale-95",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
        )}
      >
        {isPlaying ? <Pause className="size-6 sm:size-7" /> : <Play className="ml-0.5 size-6 sm:size-7" />}
      </button>
      <button type="button" className={iconButton} onClick={onNext} aria-label="Next">
        <SkipForward className="size-5" />
      </button>
    </div>
  );
}
