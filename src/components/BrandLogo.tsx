import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  className?: string | undefined;
}

/** The Asvari mark plus the site name. Links home. Used in every page header. */
export function BrandLogo({ className }: BrandLogoProps) {
  return (
    <Link to="/" aria-label="Asvari home" className={cn("inline-flex shrink-0 items-center gap-2.5 sm:gap-3", className)}>
      <img src="/logo-mark.svg" alt="" aria-hidden className="h-7 w-auto sm:h-9" />
      <span className="font-display text-xl font-semibold tracking-tight text-primary sm:text-2xl">Asvari</span>
    </Link>
  );
}
