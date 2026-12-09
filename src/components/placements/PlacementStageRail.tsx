"use client";

import Link from "next/link";
import type { SlotRecord } from "@/lib/marketplace-client";
import { cn } from "@/lib/utils";

type StepState = "done" | "current" | "upcoming";

function Step({ label, detail, state, last }: { label: string; detail: string; state: StepState; last: boolean }) {
  return (
    <li className="relative min-w-0 flex-1">
      {!last && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute left-[calc(50%+1rem)] right-[calc(-50%+1rem)] top-4 h-px",
            state === "done" ? "bg-[var(--color-rust)]" : "bg-[var(--color-paper)]/22",
          )}
        />
      )}
      <div className="relative grid justify-items-center gap-1 text-center">
        <span
          aria-hidden="true"
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[10px]",
            state === "done" && "border-[var(--color-rust)] bg-[var(--color-rust)] text-[var(--color-paper)]",
            state === "current" && "border-[var(--color-paper)] bg-[var(--color-paper)] text-[var(--color-ink)]",
            state === "upcoming" && "border-[var(--color-paper)]/30 text-[var(--color-paper)]/55",
          )}
        >
          {state === "done" ? "✓" : "•"}
        </span>
        <p className={cn("font-serif text-[13px] font-bold leading-tight", state === "upcoming" ? "text-[var(--color-paper)]/55" : "text-[var(--color-paper)]")}>
          {label}
        </p>
        <p className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--color-paper)]/55 sm:block">
          {detail}
        </p>
      </div>
    </li>
  );
}

function metric(label: string, value: string) {
  return { label, value };
}

export function PlacementStageRail({ slot, usageCount }: { slot: SlotRecord; usageCount: number }) {
  const paid = slot.status !== "pending_payment";
  const delivered = usageCount > 0 || slot.impressions_delivered > 0 || slot.clicks_delivered > 0 || slot.status === "completed";
  const settled = slot.status === "completed";
  const live = paid && !settled;

  const steps: Array<{ label: string; detail: string; state: StepState }> = [
    { label: "Reserved", detail: "slot created", state: "done" },
    {
      label: "Paid",
      detail: slot.payment_mock ? "demo payment" : "Arc payment",
      state: paid ? "done" : "current",
    },
    {
      label: "Live",
      detail: live ? "accepting delivery" : slot.status === "completed" ? "ran" : "after payment",
      state: settled ? "done" : live ? (delivered ? "done" : "current") : "upcoming",
    },
    {
      label: "Delivered",
      detail: delivered ? `${slot.impressions_delivered.toLocaleString()} impressions` : "waiting for use",
      state: settled ? "done" : delivered ? "current" : "upcoming",
    },
    {
      label: "Settled",
      detail: settled ? "paid out" : "finish placement",
      state: settled ? "done" : "upcoming",
    },
  ];

  const refund = slot.completion_refund_usdc;
  const money = [
    metric(
      slot.pricing_model === "cpm" ? "Budget held" : "Placement price",
      `${slot.pricing_model === "cpm" ? slot.budget_usdc ?? "—" : slot.flat_fee_usdc ?? "—"} USDC`,
    ),
    metric("Delivered spend", `${slot.spent_usdc} USDC`),
    refund
      ? metric("Unused budget returned", `${refund} USDC`)
      : metric("Budget remaining", `${slot.budget_remaining_usdc ?? "—"} USDC`),
  ];

  return (
    <section className="mt-5 overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-ink)] text-[var(--color-paper)] shadow-[var(--shadow-lift)]" aria-label="Placement lifecycle">
      <div className="border-b border-[var(--color-paper)]/12 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-paper)]/60">
              Placement lifecycle
            </p>
            <p className="mt-0.5 font-serif text-[15px] font-bold">
              {settled ? "Delivery settled and the unused budget returned." : paid ? "Paid placement is running." : "Reserved — payment activates it."}
            </p>
          </div>
          <Link
            href={`/proof/slots/${slot.id}`}
            className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-paper)]/30 px-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-paper)] transition-colors hover:border-[var(--color-rust)] hover:bg-[var(--color-rust)]"
          >
            Verify proof →
          </Link>
        </div>
      </div>
      <ol className="flex items-start gap-0 px-3 py-4 sm:px-5">
        {steps.map((step, i) => (
          <Step key={step.label} {...step} last={i === steps.length - 1} />
        ))}
      </ol>
      <div className="grid border-t border-[var(--color-paper)]/12 sm:grid-cols-3">
        {money.map((item, i) => (
          <div key={item.label} className={cn("px-4 py-3 sm:px-5", i > 0 && "border-t border-[var(--color-paper)]/12 sm:border-l sm:border-t-0")}>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-paper)]/55">{item.label}</p>
            <p className="mt-0.5 font-serif text-lg font-black tracking-tight">{item.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
