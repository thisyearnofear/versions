"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { marketplaceRequest, MarketplaceError } from "@/lib/marketplace-client";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

type PilotRole = "supplier" | "channel" | "agent";

const ROLES: Array<{
  id: PilotRole;
  label: string;
  title: string;
  body: string;
}> = [
  {
    id: "supplier",
    label: "Supplier",
    title: "Artists, labels, producers, brands",
    body: "List tracks or products in the beachhead catalog. Free uses carry your credit; paid placements keep 60% of spend.",
  },
  {
    id: "channel",
    label: "Channel",
    title: "YouTube / distribution operators",
    body: "Paste your channel, see what fits, verify reach, then use free listings or buy paid placements — you keep 30%.",
  },
  {
    id: "agent",
    label: "Developer / machine caller",
    title: "Machine-commerce builders",
    body: "Inspect live inventory, verify public proof, and pay for placement scoring through the x402 endpoint while it is in pilot.",
  },
];

const ROLE_COPY: Record<PilotRole, { organization: string; link: string; niche: string }> = {
  supplier: {
    organization: "Artist, label, or brand",
    link: "Catalog or artist link (optional)",
    niche: "Niche or sound/product category",
  },
  channel: {
    organization: "Show, channel, or network",
    link: "Channel URL or @handle",
    niche: "What the channel publishes",
  },
  agent: {
    organization: "Project or organization",
    link: "Repo, app, or service URL",
    niche: "Use case or buyer workflow",
  },
};

function formatError(err: unknown): string {
  if (err instanceof MarketplaceError) return err.message;
  return err instanceof Error ? err.message : "Could not submit the application. Please try again.";
}

export function PilotApplicationForm() {
  const [role, setRole] = useState<PilotRole>("supplier");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [link, setLink] = useState("");
  const [niche, setNiche] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ alreadySubmitted: boolean } | null>(null);

  const copy = useMemo(() => ROLE_COPY[role], [role]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!consent) {
      setError("Confirm we can contact you about the pilot.");
      return;
    }
    setSubmitting(true);
    try {
      const data = await marketplaceRequest<{ alreadySubmitted?: boolean }>(
        "/api/v1/pilot-applications",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role,
            name,
            email,
            organization: organization || null,
            link: link || null,
            niche: niche || null,
            message: message || null,
            consent: true,
            website: website || null,
          }),
        },
      );
      track("pilot_application_submit", { role, already_submitted: !!data.alreadySubmitted });
      setResult({ alreadySubmitted: !!data.alreadySubmitted });
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <section className="card-surface p-5 sm:p-7" aria-live="polite">
        <p className="kicker kicker--accent">Application received</p>
        <h2 className="mt-2 font-serif text-2xl font-black tracking-tight">
          {result.alreadySubmitted ? "You’re already in the pilot queue." : "You’re in the founding cohort queue."}
        </h2>
        <p className="mt-3 max-w-2xl font-serif text-[15px] leading-snug text-[var(--color-ink-2)]">
          We review applications manually and email the next step. If you want to see the live catalog while
          you wait, browse first — no account is needed to inspect listings, prices, and attribution terms.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/discover" className="btn-primary inline-flex">
            Browse the catalog →
          </Link>
          <Link href="/channels" className="btn-secondary inline-flex">
            Preview channel matches →
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="card-surface p-5 sm:p-7" aria-label="Founding pilot application">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Founding cohort</p>
          <h2 className="mt-1 font-serif text-2xl font-black tracking-tight">Tell us where you fit.</h2>
          <p className="mt-1 max-w-2xl font-serif text-[14px] leading-snug text-[var(--color-ink-2)]">
            One application, three cohorts. We are selecting a small group for concierge onboarding —
            listings, channel verification, and paid placement terms are confirmed before anything goes live.
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-6 grid gap-5">
        <fieldset>
          <legend className="marketplace-label">I want to join as</legend>
          <div className="mt-2 grid gap-2 md:grid-cols-3">
            {ROLES.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={role === r.id}
                onClick={() => setRole(r.id)}
                className={cn(
                  "min-h-[44px] rounded-[var(--radius-md)] border p-3 text-left transition-colors",
                  role === r.id
                    ? "border-[var(--color-rust)] bg-[var(--color-rust-soft)]"
                    : "border-[var(--color-hair)] hover:border-[var(--color-hair-strong)]",
                )}
              >
                <span className="block font-serif text-[15px] font-bold text-[var(--color-ink)]">{r.label}</span>
                <span className="mt-1 block font-serif text-[12px] leading-snug text-[var(--color-ink-2)]">{r.title}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 font-serif text-[13px] leading-snug text-[var(--color-ink-2)]">{ROLES.find((r) => r.id === role)?.body}</p>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className="marketplace-label">Your name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ada Lovelace"
              className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-transparent px-3 font-serif text-[15px] focus:border-[var(--color-rust)] focus:outline-none"
            />
          </label>
          <label className="grid gap-1">
            <span className="marketplace-label">Email</span>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-transparent px-3 font-serif text-[15px] focus:border-[var(--color-rust)] focus:outline-none"
            />
          </label>
          <label className="grid gap-1">
            <span className="marketplace-label">{copy.organization}</span>
            <input
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder={role === "channel" ? "e.g. Night Signals" : "Optional"}
              className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-transparent px-3 font-serif text-[15px] focus:border-[var(--color-rust)] focus:outline-none"
            />
          </label>
          <label className="grid gap-1">
            <span className="marketplace-label">{copy.link}</span>
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder={role === "channel" ? "https://youtube.com/@…" : "https://…"}
              inputMode="url"
              className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-transparent px-3 font-serif text-[15px] focus:border-[var(--color-rust)] focus:outline-none"
            />
          </label>
          <label className="grid gap-1 sm:col-span-2">
            <span className="marketplace-label">{copy.niche}</span>
            <input
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              placeholder={role === "channel" ? "lo-fi study streams, true crime, ambient" : "lo-fi, product design, machine-commerce tooling"}
              className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-transparent px-3 font-serif text-[15px] focus:border-[var(--color-rust)] focus:outline-none"
            />
          </label>
          <label className="grid gap-1 sm:col-span-2">
            <span className="marketplace-label">What would make this pilot useful to you?</span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="Inventory size, cadence, audience, paid-placement interest, machine-commerce use case…"
              className="rounded-[var(--radius-md)] border border-[var(--color-hair)] bg-transparent px-3 py-2.5 font-serif text-[15px] focus:border-[var(--color-rust)] focus:outline-none"
            />
          </label>
        </div>

        <div className="hidden" aria-hidden="true">
          <label>
            Website
            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
            />
          </label>
        </div>

        <label className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-hair)] p-3">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[var(--color-rust)]"
          />
          <span className="font-serif text-[14px] leading-snug text-[var(--color-ink-2)]">
            I agree to be contacted about the VERSIONS founding pilot. We only use this for pilot
            coordination — not unrelated marketing.
          </span>
        </label>

        {error && (
          <p role="alert" className="font-serif text-[14px] text-[var(--color-rust)]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={submitting} className="btn-primary">
            {submitting ? "Submitting…" : "Apply for the founding pilot"}
          </button>
          <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--color-ink-3)]">
            Manual review · no wallet required to apply
          </span>
        </div>
      </form>
    </section>
  );
}
