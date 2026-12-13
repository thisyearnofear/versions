import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { fetchSlotProofVerification } from "@/lib/server-marketplace";
import type { ProofCheckStatus } from "@/services/proof-verification";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Container } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { apiUrl } from "@/lib/api-base";

export const dynamic = "force-dynamic";

const PROOF_DESCRIPTION =
  "Verify Walrus artifact hashes, cross-links, Morse revisions, and Arc settlement transactions for a VERSIONS placement.";

export const metadata: Metadata = {
  title: "Independent placement proof",
  description: PROOF_DESCRIPTION,
  openGraph: {
    title: "Independent placement proof · VERSIONS",
    description: PROOF_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "Independent placement proof · VERSIONS",
    description: PROOF_DESCRIPTION,
  },
};

const STATUS_TEXT: Record<ProofCheckStatus, string> = {
  pass: "PASS",
  fail: "FAIL",
  pending: "PENDING",
  skipped: "SKIPPED",
};

const STATUS_CLASS: Record<ProofCheckStatus, string> = {
  pass: "border-emerald-700/30 bg-emerald-50 text-emerald-900",
  fail: "border-red-700/30 bg-red-50 text-red-900",
  pending: "border-amber-700/30 bg-amber-50 text-amber-900",
  skipped: "border-[var(--color-hair)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
};

function shortHash(value: string | null | undefined): string {
  if (!value) return "not recorded";
  return value.length > 18 ? `${value.slice(0, 10)}…${value.slice(-8)}` : value;
}

function metric(label: string, value: string, tone: "light" | "dark" = "dark") {
  return { label, value, tone };
}

function ArtifactCard({
  title,
  artifact,
}: {
  title: string;
  artifact: {
    status: string;
    entry_id: string | null;
    revision_id: string | null;
    blob_id: string | null;
    blob_url: string | null;
    content_sha256: string | null;
    mock: boolean;
    network: string | null;
  } | null;
}) {
  if (!artifact) {
    return (
      <div className="card-surface p-4">
        <h3 className="font-serif text-[16px] font-semibold">{title}</h3>
        <p className="mt-2 font-serif text-[14px] text-[var(--color-ink-2)]">No evidence artifact is recorded.</p>
      </div>
    );
  }
  return (
    <div className="card-surface overflow-hidden">
      <div className="border-b border-[var(--color-hair)] px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-serif text-[16px] font-semibold">{title}</h3>
          <span className="rounded-full border border-[var(--color-hair)] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-[var(--color-ink-3)]">
            {artifact.status}
            {artifact.network ? ` · Walrus ${artifact.network}` : ""}
            {artifact.mock ? " · demo" : ""}
          </span>
        </div>
      </div>
      <dl className="grid gap-3 px-4 py-4 font-mono text-[12px] leading-snug text-[var(--color-ink-2)]">
        <div>
          <dt className="text-[10px] uppercase tracking-[0.14em] text-[var(--color-ink-3)]">Morse entry / revision</dt>
          <dd className="mt-0.5">{shortHash(artifact.entry_id)} / {artifact.revision_id ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.14em] text-[var(--color-ink-3)]">Walrus blob</dt>
          <dd className="mt-0.5 break-all">{shortHash(artifact.blob_id)}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.14em] text-[var(--color-ink-3)]">Recorded SHA-256</dt>
          <dd className="mt-0.5 break-all">{shortHash(artifact.content_sha256)}</dd>
        </div>
      </dl>
      {artifact.blob_url && !artifact.mock && (
        <a
          href={artifact.blob_url}
          target="_blank"
          rel="noopener noreferrer"
          className="block border-t border-[var(--color-hair)] px-4 py-3 font-mono text-[12px] uppercase tracking-[0.12em] text-[var(--color-rust)] hover:bg-[var(--color-rust-soft)]"
        >
          Download bytes from Walrus ↗
        </a>
      )}
    </div>
  );
}

export default async function SlotProofPage({
  params,
}: {
  params: Promise<{ slotId: string }>;
}) {
  const { slotId } = await params;
  const proof = await fetchSlotProofVerification(slotId);
  if (!proof) return notFound();

  const passCount = proof.checks.filter((item) => item.status === "pass").length;
  const facts = proof.facts;
  const budget = facts?.pricing_model === "cpm" ? facts.budget_usdc : facts?.flat_fee_usdc;
  const refund = facts?.completion_refund_usdc;
  const legCount = facts?.settlement_legs.length ?? 0;
  const revision = proof.artifacts.receipt?.revision_id ?? "0";
  const walrusNetwork = proof.artifacts.receipt?.network ?? proof.artifacts.listing?.network ?? null;
  const txLabels = new Map<string, string>();
  if (proof.arc.payment_tx_hash) txLabels.set(proof.arc.payment_tx_hash.toLowerCase(), "Buyer payment");
  if (facts?.completion_refund_tx_hash) txLabels.set(facts.completion_refund_tx_hash.toLowerCase(), "Unused budget refund");
  for (const leg of facts?.settlement_legs ?? []) {
    if (leg.tx_hash) txLabels.set(leg.tx_hash.toLowerCase(), `${leg.recipient_role} settlement`);
  }

  const txRank = (label: string): number => {
    const normalized = label.toLowerCase();
    if (normalized.includes("buyer payment")) return 0;
    if (normalized.includes("supplier")) return 1;
    if (normalized.includes("channel")) return 2;
    if (normalized.includes("platform")) return 3;
    if (normalized.includes("refund")) return 4;
    return 5;
  };
  const txRows = proof.arc.explorer_urls
    .map((url) => {
      const hash = url.split("/").pop() ?? "";
      const label = txLabels.get(hash.toLowerCase()) ?? "Arc transaction";
      return { url, hash, label };
    })
    .sort((a, b) => txRank(a.label) - txRank(b.label));

  const heroMetrics = [
    metric(facts?.pricing_model === "cpm" ? "Budget held" : "Placement price", `${budget ?? "—"} USDC`, "light"),
    metric("Delivered spend", `${facts?.spent_usdc ?? "—"} USDC`, "light"),
    metric(refund ? "Unused budget returned" : "Budget remaining", `${refund ?? facts?.budget_remaining_usdc ?? "—"} USDC`, "light"),
    metric("Settlement legs", `${legCount}`, "light"),
    metric("Receipt revision", `${revision}${proof.receipt_type ? ` · ${proof.receipt_type}` : ""}`, "light"),
    metric("Checks passed", `${passCount}/${proof.checks.length}`, "light"),
  ];

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <SiteHeader active="channels" />
      <main className="flex-1 py-8">
        <Container size="xwide">
          <p className="mb-4 font-mono text-[12px] uppercase tracking-wide text-[var(--color-ink-3)]">
            <Link href={`/placements/${slotId}`} className="hover:text-[var(--color-rust)]">
              ← Placement
            </Link>
          </p>

          <section className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-ink)] text-[var(--color-paper)] shadow-[var(--shadow-lift)]">
            <div className="grid gap-6 px-5 py-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:px-7">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--color-paper)]/60">Independent proof</p>
                <h1 className="mt-2 font-serif text-3xl font-black tracking-tight sm:text-4xl">
                  Verify the commercial receipt
                </h1>
                <p className="mt-3 max-w-xl font-serif text-[15px] leading-snug text-[var(--color-paper)]/72">
                  The Walrus artifact is treated as the claim: bytes are downloaded again, hashes are recomputed,
                  listing cross-links are followed, and Arc transactions are checked through RPC.
                </p>
                <div className="mt-5 inline-flex flex-wrap items-center gap-3 rounded-full border border-[var(--color-paper)]/20 px-4 py-2">
                  <span className={cn(
                    "h-2.5 w-2.5 rounded-full",
                    proof.overall_status === "pass" && "bg-emerald-400",
                    proof.overall_status === "fail" && "bg-red-400",
                    proof.overall_status === "pending" && "bg-amber-300",
                    proof.overall_status === "skipped" && "bg-[var(--color-paper)]/50",
                  )} />
                  <span className="font-mono text-[12px] uppercase tracking-[0.16em]">
                    Overall · {STATUS_TEXT[proof.overall_status]}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--color-paper)]/55">
                    slot {proof.slot_status}
                  </span>
                  <span className={cn(
                    "rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em]",
                    proof.arc.network === "mainnet"
                      ? "border-emerald-300/50 text-emerald-300"
                      : "border-[var(--color-paper)]/25 text-[var(--color-paper)]/55",
                  )}>
                    Arc {proof.arc.network}
                  </span>
                  {walrusNetwork && (
                    <span className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em]",
                      walrusNetwork === "mainnet"
                        ? "border-emerald-300/50 text-emerald-300"
                        : "border-[var(--color-paper)]/25 text-[var(--color-paper)]/55",
                    )}>
                      Walrus {walrusNetwork}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid auto-rows-fr gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-paper)]/14 bg-[var(--color-paper)]/14 sm:grid-cols-2 lg:grid-cols-3">
                {heroMetrics.map((item) => (
                  <div key={item.label} className="bg-[var(--color-ink)] px-4 py-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-paper)]/55">{item.label}</p>
                    <p className="mt-1 font-serif text-xl font-black tracking-tight">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="mt-6 grid gap-3 md:grid-cols-4" aria-label="How the proof resolves">
            {[
              ["01", "Bytes", "Walrus blobs are downloaded and hashed again."],
              ["02", "Cross-link", "The receipt must name the exact listing artifact."],
              ["03", "Money", "Payment, settlement, and refund transactions are checked on Arc."],
              ["04", "Revision", "Activation and completion stay connected through Morse."],
            ].map(([num, title, copy]) => (
              <div key={num} className="border-t-2 border-[var(--color-ink)] pt-3">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--color-rust)]">{num}</p>
                <h2 className="mt-1 font-serif text-lg font-bold">{title}</h2>
                <p className="mt-1 font-serif text-[13px] leading-snug text-[var(--color-ink-2)]">{copy}</p>
              </div>
            ))}
          </section>

          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
            <section className="min-w-0">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--color-hair)] pb-3">
                <div>
                  <p className="marketplace-label">Verification checks</p>
                  <h2 className="mt-1 font-serif text-2xl font-black tracking-tight">What was independently checked</h2>
                </div>
                <p className="font-mono text-[12px] uppercase tracking-wide text-[var(--color-ink-3)]">
                  Generated {new Date(proof.generated_at).toLocaleString()}
                </p>
              </div>
              <ol className="mt-4 grid gap-2">
                {proof.checks.map((item) => (
                  <li key={item.id} className="card-surface px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-serif text-[15px] font-semibold text-[var(--color-ink)]">{item.label}</span>
                      <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide ${STATUS_CLASS[item.status]}`}>
                        {STATUS_TEXT[item.status]}
                      </span>
                    </div>
                    <p className="mt-1 font-serif text-[13px] leading-snug text-[var(--color-ink-2)]">{item.detail}</p>
                  </li>
                ))}
              </ol>
            </section>

            <aside className="grid gap-4 lg:sticky lg:top-24">
              <ArtifactCard title="Slot receipt" artifact={proof.artifacts.receipt} />
              <ArtifactCard title="Listing manifest" artifact={proof.artifacts.listing} />

              <div className="card-surface overflow-hidden">
                <div className="border-b border-[var(--color-hair)] px-4 py-3">
                  <h3 className="font-serif text-[16px] font-semibold">Arc transactions</h3>
                  <p className="mt-0.5 font-serif text-[13px] text-[var(--color-ink-2)]">
                    Every claimed money movement is linked for inspection.
                  </p>
                </div>
                {txRows.length > 0 ? (
                  <ul className="divide-y divide-[var(--color-hair)]">
                    {txRows.map(({ url, hash, label }) => (
                      <li key={url}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-baseline justify-between gap-3 px-4 py-3 hover:bg-[var(--color-rust-soft)]"
                        >
                          <span className="font-serif text-[14px] font-semibold capitalize text-[var(--color-ink)]">{label}</span>
                          <span className="font-mono text-[12px] text-[var(--color-rust)]">{shortHash(hash)} ↗</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-4 py-4 font-serif text-[13px] text-[var(--color-ink-3)]">
                    No live Arc transaction links are available for this proof.
                  </p>
                )}
              </div>

              <a
                href={apiUrl(`/api/v1/proof/slots/${slotId}/verify`)}
                target="_blank"
                rel="noopener noreferrer"
                className="card-surface block px-4 py-3 transition-colors hover:bg-[var(--color-rust-soft)]"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span>
                    <span className="block font-serif text-[15px] font-semibold text-[var(--color-ink)]">Machine-readable verifier</span>
                    <span className="mt-0.5 block font-serif text-[13px] text-[var(--color-ink-2)]">
                      The same checks as JSON for judges, agents, and downstream audits.
                    </span>
                  </span>
                  <span className="font-mono text-[12px] uppercase tracking-wide text-[var(--color-rust)]">JSON ↗</span>
                </span>
              </a>

              <div className="card-surface px-4 py-4">
                <h3 className="font-serif text-[15px] font-semibold text-[var(--color-ink)]">Reproduce it yourself</h3>
                <ol className="mt-3 grid gap-2.5 font-serif text-[13px] leading-snug text-[var(--color-ink-2)]">
                  <li className="flex gap-2.5">
                    <span className="font-mono text-[11px] text-[var(--color-rust)]">1.</span>
                    <span>Open the JSON verifier above — every check above is recomputed live on each request, not cached.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-mono text-[11px] text-[var(--color-rust)]">2.</span>
                    <span>
                      Download the receipt bytes from Walrus and hash them:{" "}
                      <code className="rounded bg-[var(--color-paper-2)] px-1 py-0.5 font-mono text-[11px] text-[var(--color-ink)]">curl -sL &lt;blob-url&gt; | shasum -a 256</code>{" "}
                      — it must equal the recorded SHA-256.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-mono text-[11px] text-[var(--color-rust)]">3.</span>
                    <span>Open any Arc transaction link — payment, settlement legs, and refund are all public on the explorer.</span>
                  </li>
                </ol>
              </div>
            </aside>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
