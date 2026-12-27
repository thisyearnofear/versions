"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { mediaHref, uploadAudioHref } from "@/lib/marketplace-client";
import { sanitizeCoverSvg } from "@/lib/cover-sanitize";
import { cn } from "@/lib/utils";

function seedFromTitle(title: string): number {
  let seed = 0;
  for (let i = 0; i < title.length; i += 1) seed = (seed * 31 + title.charCodeAt(i)) % 9973;
  return seed;
}

export function ListingMedia({
  title,
  kind,
  audioPath,
  images,
  coverSvg,
  compact = false,
  preload = false,
  fallbackTitle = true,
}: {
  title: string;
  kind: "music" | "placement";
  audioPath?: string | null;
  images?: string[] | null;
  coverSvg?: string | null;
  compact?: boolean;
  preload?: boolean;
  /* When false, the no-media fallback tile drops the title — for surfaces
     (like the landing stage) that render the title directly beneath. */
  fallbackTitle?: boolean;
}) {
  const imageUrls = useMemo(
    () => (images ?? [])
      .map(mediaHref)
      .filter((u): u is string => !!u && !u.includes("picsum.photos")),
    [images],
  );
  const safeCover = useMemo(() => (coverSvg ? sanitizeCoverSvg(coverSvg) : null), [coverSvg]);
  const audioUrl = audioPath ? uploadAudioHref(audioPath) : null;

  const coverSrc = safeCover
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeCover)}`
    : null;
  const src = imageUrls[0] ?? coverSrc;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const seed = seedFromTitle(title);
  const waveBars = Array.from({ length: 18 }, (_, i) => 18 + ((seed + i * 37) % 42));

  return (
    <figure className="m-0" aria-label={`${title} media`}>
      {src && src !== failedSrc ? (
        <div
          className={cn(
            "relative w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-[var(--color-paper-2)]",
            compact ? "aspect-[16/9]" : "aspect-[4/3]",
          )}
        >
          <Image
            key={src}
            src={src}
            alt={`${title} cover`}
            fill
            sizes="(max-width: 768px) 100vw, 50vw"
            unoptimized
            preload={preload}
            loading={preload ? undefined : "lazy"}
            fetchPriority={preload ? "high" : undefined}
            onError={() => setFailedSrc(src)}
            className="object-cover"
          />
        </div>
      ) : (
        <div
          className={cn(
            "relative overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-[var(--color-ink)]",
            compact ? "aspect-[16/9]" : "aspect-[4/3]",
          )}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at ${24 + (seed % 38)}% ${18 + (seed % 32)}%, rgba(200,74,31,0.72), transparent 34%), radial-gradient(circle at ${78 - (seed % 24)}% ${72 - (seed % 20)}%, rgba(240,160,75,0.26), transparent 38%), linear-gradient(145deg, #171717 0%, #24211d 54%, #100f0e 100%)`,
            }}
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 640 400"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full opacity-75"
          >
            {kind === "music" ? (
              <g transform="translate(64 200)">
                {waveBars.map((height, i) => (
                  <rect
                    key={i}
                    x={i * 30}
                    y={-height / 2}
                    width="9"
                    height={height}
                    rx="4.5"
                    fill={i % 4 === 0 ? "#e8762a" : "#f4efe5"}
                    opacity={i % 4 === 0 ? 0.95 : 0.38}
                  />
                ))}
              </g>
            ) : (
              <g fill="none" strokeLinecap="round">
                <path d="M-40 332 C 154 246, 260 382, 692 212" stroke="#f4efe5" strokeOpacity="0.32" strokeWidth="3" />
                <path d="M-34 296 C 178 196, 306 336, 690 156" stroke="#c84a1f" strokeOpacity="0.72" strokeWidth="8" />
                <path d="M70 78 L 570 322" stroke="#f0a04b" strokeOpacity="0.28" strokeWidth="2" strokeDasharray="9 15" />
                <circle cx={180 + (seed % 180)} cy={120 + (seed % 100)} r="52" stroke="#f4efe5" strokeOpacity="0.34" strokeWidth="2" />
                <circle cx={180 + (seed % 180)} cy={120 + (seed % 100)} r="7" fill="#e8762a" />
              </g>
            )}
          </svg>
          <div className="relative flex h-full flex-col justify-between p-4 text-[var(--color-paper)]">
            <div className="flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-paper)]/72">
              <span>{kind === "music" ? "Track" : "Placement"}</span>
              <span>VERSIONS</span>
            </div>
            <div className="min-w-0">
              <svg viewBox="0 0 64 64" className="mb-2 h-7 w-7" aria-hidden="true">
                <path d="M20 18 L32 46 L44 18" fill="none" stroke="#e8762a" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" transform="translate(3.5 2)" opacity="0.75" />
                <path d="M20 18 L32 46 L44 18" fill="none" stroke="#f4efe5" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {fallbackTitle && (
                <p className={cn("truncate font-serif font-bold leading-tight", compact ? "text-base" : "text-lg")}>{title}</p>
              )}
            </div>
          </div>
        </div>
      )}
      {audioUrl && (
        <audio key={audioUrl} controls preload="none" src={audioUrl} className="mt-3 w-full">
          Your browser does not support audio playback.
        </audio>
      )}
    </figure>
  );
}
