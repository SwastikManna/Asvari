import { Volume1, Volume2, VolumeX } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

interface VolumeMenuProps {
  volume: number;
  isMuted: boolean;
  onVolumeChange: (value: number) => void;
  onToggleMute: () => void;
  className?: string | undefined;
}

/** Volume lives in the top bar: a speaker button that opens a small slider. */
export function VolumeMenu({ volume, isMuted, onVolumeChange, onToggleMute, className }: VolumeMenuProps) {
  const silent = isMuted || volume === 0;
  const Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const shown = isMuted ? 0 : volume;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={className} aria-label="Volume">
          <Icon className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={silent ? "Unmute" : "Mute"}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-glass hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <Icon className="size-4" aria-hidden />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={shown}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Volume"
            className="h-1 w-full cursor-pointer accent-primary"
          />
          <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{Math.round(shown * 100)}%</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
