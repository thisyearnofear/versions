import Link from "next/link";
import type { MorseEntryRecord } from "@/lib/marketplace-client";

function label(entry: MorseEntryRecord): { title: string; note: string } {
  if (entry.status === "published" && !entry.mock && entry.blob_url) {
    return { title: "Stored on Walrus", note: "Revisioned public artifact" };
  }
  if (entry.status === "published" && entry.mock) {
    return { title: "Demo artifact", note: "Recorded locally — no Walrus write in this environment" };
  }
  if (entry.status === "failed") {
    return { title: "Artifact write failed", note: "Evidence is queued for retry — payment state is unaffected" };
  }
  return { title: "Artifact queued", note: "The public receipt is being written" };
}

/** Small supporting proof surface — the commercial artifact/receipt, not the headline. */
export function WalrusProof({ entries }: { entries: MorseEntryRecord[] }) {
  if (entries.length === 0) return null;
  return (
    <div className="marketplace-kit">
      <h3 className="marketplace-heading">Public artifact</h3>
      <ul className="mt-2 grid gap-2">
        {entries.map((entry) => {
          const state = label(entry);
          return (
            <li key={entry.id} className="rounded-[var(--radius-md)] border border-[var(--color-hair)] px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-serif text-[14px] font-semibold text-[var(--color-ink)]">{state.title}</span>
                <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--color-ink-3)]">
                  {entry.collection_name} · {entry.network}
                </span>
              </div>
              <p className="mt-0.5 font-serif text-[13px] leading-snug text-[var(--color-ink-2)]">{state.note}</p>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {entry.blob_url && !entry.mock && (
                  <a
                    href={entry.blob_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block font-mono text-[12px] text-[var(--color-rust)] underline"
                  >
                    Read the Walrus artifact
                  </a>
                )}
                {entry.entity_type === "slot_receipt" && (
                  <Link
                    href={`/proof/slots/${entry.entity_id}`}
                    className="inline-block font-mono text-[12px] text-[var(--color-rust)] underline"
                  >
                    Verify independently
                  </Link>
                )}
              </div>
              {entry.error && entry.status === "failed" && (
                <p className="mt-1 font-mono text-[11px] leading-snug text-[var(--color-ink-3)]">{entry.error}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
