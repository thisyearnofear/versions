import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { fetchSlotProofVerification } from "@/lib/server-marketplace";
import type { ProofCheckStatus } from "@/services/proof-verification";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Container } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Independent placement proof",
  description: "Verify Walrus artifact hashes, cross-links, Morse revisions, and Arc settlement transactions for a VERSIONS placement.",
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
  } | null;
}) {
  if (!artifact) {
    return (
      <div className="rounded-[var(--radius-md)] border border-[var(--color-hair)] p-4">
        <h3 className="font-serif text-[16px] font-semibold">{title}</h3>
        <p className="mt-2 font-serif text-[14px] text-[var(--color-ink-2)]">No evidence artifact is recorded.</p>
      </div>
    );
  }
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--color-hair)] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-serif text-[16px] font-semibold">{title}</h3>
        <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--color-ink-3)]">
          {artifact.status}{artifact.mock ? " · demo" : ""}
        </span>
      </div>
      <dl className="mt-3 grid gap-2 font-mono text-[12px] leading-snug text-[var(--color-ink-2)]">
        <div>
          <dt className="text-[var(--color-ink-3)]">Morse entry / revision</dt>
          <dd>{shortHash(artifact.entry_id)} / {artifact.revision_id ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[var(--color-ink-3)]">Walrus blob</dt>
          <dd>{shortHash(artifact.blob_id)}</dd>
        </div>
        <div>
          <dt className="text-[var(--color-ink-3)]">Recorded SHA-256</dt>
          <dd>{shortHash(artifact.content_sha256)}</dd>
        </div>
      </dl>
      {artifact.blob_url && !artifact.mock && (
        <a
          href={artifact.blob_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block font-mono text-[12px] text-[var(--color-rust)] underline"
        >
          Download bytes from Walrus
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

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <SiteHeader active="channels" />
      <main className="flex-1 py-10">
        <Container size="wide">
          <p className="mb-4 font-mono text-[12px] uppercase tracking-wide text-[var(--color-ink-3)]">
            <Link href={`/placements/${slotId}`} className="hover:text-[var(--color-rust)]">
              ← Placement
            </Link>
          </p>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
            <div className="min-w-0">
              <p className="kicker">Independent proof</p>
              <h1 className="mt-2 font-serif text-3xl font-black tracking-tight">Verify the commercial receipt</h1>
              <p className="mt-3 max-w-2xl font-serif text-[15px] leading-snug text-[var(--color-ink-2)]">
                This page treats the Walrus artifact as the claim, downloads the bytes again, recomputes hashes,
                follows the listing cross-reference, and checks the claimed Arc transactions through RPC. It does
                not ask you to trust the marketplace dashboard copy.
              </p>

              <div className={`mt-5 rounded-[var(--radius-md)] border px-4 py-3 ${STATUS_CLASS[proof.overall_status]}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono text-[12px] uppercase tracking-[0.14em]">
                    Overall · {STATUS_TEXT[proof.overall_status]}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-wide">
                    slot {proof.slot_status}{proof.receipt_type ? ` · ${proof.receipt_type} receipt` : ""}
                  </span>
                </div>
                <p className="mt-1 font-serif text-[13px] leading-snug">
                  Generated at {new Date(proof.generated_at).toLocaleString()} for placement {shortHash(proof.slot_id)}.
                </p>
              </div>

              <section className="mt-6">
                <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--color-ink-3)]">
                  Verification checks
                </h2>
                <ol className="mt-3 grid gap-2">
                  {proof.checks.map((item) => (
                    <li key={item.id} className="rounded-[var(--radius-md)] border border-[var(--color-hair)] px-3 py-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-serif text-[14px] font-semibold text-[var(--color-ink)]">{item.label}</span>
                        <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide ${STATUS_CLASS[item.status]}`}>
                          {STATUS_TEXT[item.status]}
                        </span>
                      </div>
                      <p className="mt-1 font-serif text-[13px] leading-snug text-[var(--color-ink-2)]">{item.detail}</p>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <aside className="grid gap-4 lg:sticky lg:top-20">
              <ArtifactCard title="Slot receipt" artifact={proof.artifacts.receipt} />
              <ArtifactCard title="Listing manifest" artifact={proof.artifacts.listing} />

              <div className="rounded-[var(--radius-md)] border border-[var(--color-hair)] p-4">
                <h3 className="font-serif text-[16px] font-semibold">Arc transactions</h3>
                <p className="mt-1 font-mono text-[12px] text-[var(--color-ink-2)]">
                  Payment {shortHash(proof.arc.payment_tx_hash)}{proof.arc.payment_mock ? " · demo" : ""}
                </p>
                {proof.arc.explorer_urls.length > 0 ? (
                  <ul className="mt-3 grid gap-1.5">
                    {proof.arc.explorer_urls.map((url) => (
                      <li key={url}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[12px] text-[var(--color-rust)] underline"
                        >
                          Inspect {shortHash(url.split("/").pop())}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 font-serif text-[13px] text-[var(--color-ink-3)]">
                    No live Arc transaction links are available for this proof.
                  </p>
                )}
              </div>
            </aside>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
