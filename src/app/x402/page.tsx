import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PageIntro } from "@/components/ui/PageIntro";
import { FadeIn } from "@/components/ui/FadeIn";
import { ToastProvider } from "@/components/ui/Toast";
import { Container } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "x402 placement scoring — VERSIONS",
  description:
    "Pay $0.05 USDC through x402 to receive ranked music and product-placement recommendations from the live VERSIONS catalog.",
};

const ENDPOINT = "https://versions.persidian.com/api/v1/x402/placement-score";
const OPENAPI = "https://versions.persidian.com/openapi/versions-placement-score.json";
const EVIDENCE = "https://github.com/thisyearnofear/versions/blob/master/docs/circle-evidence/x402-placement-score-client.json";
const BUYER_RECIPE = "https://github.com/thisyearnofear/versions/blob/master/docs/x402-buyer-recipe.md";
const REFERENCE_BUYER = "https://github.com/thisyearnofear/versions/blob/master/scripts/x402-placement-score-client.ts";

const FACTS = [
  ["Endpoint", "POST /api/v1/x402/placement-score"],
  ["Price", "$0.05 USDC per scored request"],
  ["Network", "Arc testnet · eip155:5042002"],
  ["Payment rail", "x402 v2 exact · EIP-3009 · Circle Facilitator"],
  ["Payment window", "300 seconds per authorization"],
  ["Settlement", "No paid response is returned before settlement succeeds"],
  ["Spec", "OpenAPI 3.1 JSON"],
] as const;

export default function X402Page() {
  return (
    <ToastProvider>
      <div className="flex flex-1 flex-col">
        <SiteHeader />
        <main className="flex-1">
          <Container size="wide" className="py-10">
            <FadeIn>
              <PageIntro
                eyebrow="Machine payment rail"
                title="Pay per scored placement request."
                intro="Developers can inspect the live marketplace for free through the public read APIs. When a workflow needs decision-ready placement scoring, this endpoint returns ranked recommendations only after an x402 exact payment settles through Circle Facilitator."
              />
            </FadeIn>

            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <FadeIn>
                <div className="card-surface p-5">
                  <p className="kicker">Service facts</p>
                  <dl className="mt-4 space-y-3">
                    {FACTS.map(([label, value]) => (
                      <div key={label} className="grid gap-1 border-b border-[var(--color-hair)] pb-3 last:border-0 last:pb-0">
                        <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--color-ink-3)]">{label}</dt>
                        <dd className="break-all font-serif text-[14px] text-[var(--color-ink)]">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-5 flex flex-col gap-2">
                    <a href={OPENAPI} className="btn-secondary inline-flex" target="_blank" rel="noreferrer">
                      OpenAPI spec →
                    </a>
                    <a href={EVIDENCE} className="btn-secondary inline-flex" target="_blank" rel="noreferrer">
                      Paid-call evidence →
                    </a>
                    <a href={BUYER_RECIPE} className="btn-secondary inline-flex" target="_blank" rel="noreferrer">
                      Buyer-agent recipe →
                    </a>
                    <Link href="/pilot" className="btn-secondary inline-flex">
                      Developer pilot applications →
                    </Link>
                  </div>
                </div>
              </FadeIn>

              <FadeIn delay={0.08}>
                <div className="card-surface overflow-hidden">
                  <div className="border-b border-[var(--color-hair)] px-5 py-3">
                    <p className="marketplace-label">Request flow</p>
                  </div>
                  <pre className="overflow-x-auto p-5 font-mono text-[12px] leading-relaxed text-[var(--color-ink-2)]">
{`# 1. Probe without payment — expect HTTP 402 + PAYMENT-REQUIRED
curl -i -X POST ${ENDPOINT} \\
  -H 'content-type: application/json' \\
  -d '{"query":"lo-fi night drive coffee focus","limit":3}'

# 2. Decode accepts[0], sign the EIP-3009 authorization,
#    then retry with PAYMENT-SIGNATURE.
# 3. A settled request returns HTTP 200 with recommendations[]
#    and payment.transaction.`}
                  </pre>
                  <div className="border-t border-[var(--color-hair)] px-5 py-4">
                    <p className="font-serif text-[14px] leading-snug text-[var(--color-ink-2)]">
                      The score is a ranking aid, not verified reach or predicted performance. Paid
                      slot purchase still requires the authenticated channel flow; this endpoint does
                      not grant purchase authority.
                    </p>
                  </div>
                </div>
              </FadeIn>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <FadeIn>
                <div className="card-surface p-5">
                  <p className="kicker">Buyer-agent test recipe</p>
                  <ol className="mt-4 list-decimal space-y-3 pl-5 font-serif text-[14px] leading-snug text-[var(--color-ink-2)]">
                    <li>Probe the endpoint unpaid and verify HTTP 402 plus x402 v2 payment requirements.</li>
                    <li>Use a dedicated Arc-testnet buyer key with a client-side cap of 50000 micro-USDC.</li>
                    <li>Sign EIP-3009, retry with PAYMENT-SIGNATURE, and reuse the same signed payment only if settlement is pending.</li>
                    <li>Inspect the redacted artifact and independently verify the Arc transfer before trusting the response.</li>
                  </ol>
                  <div className="mt-5 flex flex-col gap-2">
                    <a href={REFERENCE_BUYER} className="btn-secondary inline-flex" target="_blank" rel="noreferrer">
                      Reference TypeScript buyer →
                    </a>
                  </div>
                </div>
              </FadeIn>

              <FadeIn delay={0.08}>
                <div className="card-surface overflow-hidden">
                  <div className="border-b border-[var(--color-hair)] px-5 py-3">
                    <p className="marketplace-label">Reference client command</p>
                  </div>
                  <pre className="overflow-x-auto p-5 font-mono text-[12px] leading-relaxed text-[var(--color-ink-2)]">
{`X402_BUYER_PRIVATE_KEY=0x... \\
X402_ENDPOINT=${ENDPOINT} \\
X402_CLIENT_OUTPUT=/tmp/versions-x402-client-evidence.json \\
X402_MAX_PRICE_MICRO_USDC=50000 \\
npx tsx scripts/x402-placement-score-client.ts

# No buyer key or spend needed to verify the existing artifact:
npx tsx scripts/x402-verify-evidence.ts \\
  docs/circle-evidence/x402-placement-score-client.json`}
                  </pre>
                  <div className="border-t border-[var(--color-hair)] px-5 py-4">
                    <p className="font-serif text-[14px] leading-snug text-[var(--color-ink-2)]">
                      Arc testnet only. The endpoint sells scoring; it does not reserve a slot,
                      buy a placement, report delivery, or delegate settlement authority.
                    </p>
                  </div>
                </div>
              </FadeIn>
            </div>
          </Container>
        </main>
      </div>
      <SiteFooter />
    </ToastProvider>
  );
}
