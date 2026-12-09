"use client";

import type { ReactNode } from "react";
import { Eyebrow } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export function PageIntro({
  eyebrow,
  title,
  intro,
  children,
  className,
  compact = false,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  children?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn(compact ? "mb-4" : "mb-8", className)}>
      <Eyebrow className="mb-3 text-[var(--color-rust)]">{eyebrow}</Eyebrow>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <h1 className={cn("font-serif font-black tracking-tight", compact ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl")}>{title}</h1>
          <p className={cn("max-w-2xl font-serif leading-snug text-[var(--color-ink-2)]", compact ? "mt-1 text-[15px]" : "mt-2 text-base")}>{intro}</p>
        </div>
        {children && <div className="shrink-0">{children}</div>}
      </div>
    </div>
  );
}
