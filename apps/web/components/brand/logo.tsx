import { cn } from "@/lib/utils";

/**
 * The StudyPilot mark (change request #6): an open book with a rising dotted path,
 * white on a black tile, no letters. Same shapes as scripts/make_icons.py.
 * In the dark theme the tile gets a thin light outline so it doesn't disappear.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      className={cn("size-8 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <rect x="1" y="1" width="118" height="118" rx="26" className="fill-black stroke-transparent dark:stroke-white/40" strokeWidth="2" />
      <g className="fill-white">
        <polygon points="24,63 57,71 57,101 24,93" />
        <polygon points="63,71 96,63 96,93 63,101" />
        <circle cx="66" cy="51" r="3.5" />
        <circle cx="78" cy="39" r="4.5" />
        <circle cx="92" cy="25" r="6" />
      </g>
    </svg>
  );
}

/** Mark + name, as used in the top bar and on the login page. */
export function Logo({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark className={size === "lg" ? "size-10" : "size-7"} />
      <span className={size === "lg" ? "text-2xl" : "text-base"}>StudyPilot</span>
    </span>
  );
}
