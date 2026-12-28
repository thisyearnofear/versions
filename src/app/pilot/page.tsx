import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PageIntro } from "@/components/ui/PageIntro";
import { PilotApplicationForm } from "@/components/pilot/PilotApplicationForm";
import { FadeIn } from "@/components/ui/FadeIn";
import { ToastProvider } from "@/components/ui/Toast";
import { Container } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Founding pilot — VERSIONS",
  description:
    "Join the first supplier, channel, and developer cohort on VERSIONS. List supply, verify a channel, or exercise the x402 placement-scoring rail while we prove real placements end to end.",
};

const COHORTS = [
  {
    title: "For suppliers",
    ask: "Bring 3–5 tracks, releases, or products.",
    outcome:
      "We help you list them into the beachhead catalog, keep free uses credit-compliant, and confirm paid terms before anything sells.",
  },
  {
    title: "For channels",
    ask: "Bring a YouTube channel or distribution surface.",
    outcome:
      "We verify reach through the platform, match supply to your format, and help report the first uses with public video URLs.",
  },
  {
    title: "For developers",
    ask: "Bring a machine-commerce workflow or paid-use case.",
    outcome:
      "Use the public marketplace reads and the x402 placement-score endpoint; help us shape the payment and evidence boundary.",
  },
] as const;

const PROOF_POINTS = [
  {
    label: "What we need",
    body: "Real inventory, real distribution surfaces, and one honest attempt to run a placement — not simulated usage.",
  },
  {
    label: "What you get",
    body: "Concierge onboarding, founding-cohort placement terms, direct feedback access, and public proof when a placement settles.",
  },
  {
    label: "What we measure",
    body: "Listings live, verified channels, reported uses, public delivery URLs, paid placements, refunds, and verifier pass rate.",
  },
] as const;

export default function PilotPage() {
  return (
    <ToastProvider>
      <div className="flex flex-1 flex-col">
        <SiteHeader />
        <main className="flex-1">
          <Container size="wide" className="py-10">
            <FadeIn>
              <PageIntro
                eyebrow="Founding pilot"
                title="The first placements should be real."
                intro="VERSIONS is onboarding a small cohort of suppliers, channel operators, and machine-commerce buyers to prove the loop end to end: supply matched to channel, used or paid, delivered, settled on Arc, and independently verifiable."
              />
            </FadeIn>

            <div className="mt-8 grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-hair-strong)] bg-[var(--color-hair-strong)] md:grid-cols-3">
              {COHORTS.map((cohort, i) => (
                <FadeIn key={cohort.title} delay={0.04 * i}>
                  <div className="h-full bg-[var(--color-paper)] p-5">
                    <p className="kicker">{cohort.title}</p>
                    <h2 className="mt-2 font-serif text-xl font-black tracking-tight">{cohort.ask}</h2>
                    <p className="mt-2 font-serif text-[14px] leading-snug text-[var(--color-ink-2)]">{cohort.outcome}</p>
                  </div>
                </FadeIn>
              ))}
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <FadeIn>
                <div className="rounded-[var(--radius-lg)] border border-[var(--color-hair-strong)] bg-[var(--color-paper-2)] p-5">
                  <p className="kicker">Pilot terms</p>
                  <dl className="mt-4 space-y-4">
                    {PROOF_POINTS.map((point) => (
                      <div key={point.label}>
                        <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--color-rust)]">
                          {point.label}
                        </dt>
                        <dd className="mt-1 font-serif text-[14px] leading-snug text-[var(--color-ink-2)]">
                          {point.body}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-6 border-t border-[var(--color-hair)] pt-4">
                    <p className="font-serif text-[13px] leading-snug text-[var(--color-ink-2)]">
                      Already know which door you want?{" "}
                      <Link href="/submit" className="underline decoration-[var(--color-hair-strong)] hover:text-[var(--color-rust)]">
                        List supply
                      </Link>{" "}
                      ·{" "}
                      <Link href="/channels" className="underline decoration-[var(--color-hair-strong)] hover:text-[var(--color-rust)]">
                        Connect a channel
                      </Link>{" "}
                      ·{" "}
                      <Link href="/discover" className="underline decoration-[var(--color-hair-strong)] hover:text-[var(--color-rust)]">
                        Browse the catalog
                      </Link>{" "}
                      ·{" "}
                      <Link href="/x402" className="underline decoration-[var(--color-hair-strong)] hover:text-[var(--color-rust)]">
                        x402 scoring docs
                      </Link>
                    </p>
                  </div>
                </div>
              </FadeIn>

              <FadeIn delay={0.08}>
                <PilotApplicationForm />
              </FadeIn>
            </div>
          </Container>
        </main>
      </div>
      <SiteFooter />
    </ToastProvider>
  );
}
