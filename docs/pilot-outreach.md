# Founding pilot outreach assets

**Goal:** recruit the first real external cohort for the Circle grant pilot —
not generic signups. Every outreach should end in one of three actions:

- supplier → apply at <https://versions.persidian.com/pilot> or list supply at <https://versions.persidian.com/submit>
- channel → apply at <https://versions.persidian.com/pilot> or preview matches at <https://versions.persidian.com/channels>
- agent/developer → apply at <https://versions.persidian.com/pilot> or inspect <https://versions.persidian.com/x402>

## Positioning

### One-liner

> VERSIONS matches music and product placements to distribution channels, uses
> them free with credit or paid with disclosure/tracking, settles paid placements
> in USDC on Arc, and publishes independently verifiable delivery/settlement proof.

### What makes the ask credible

- Live catalog and live proof already exist; this is not a deck.
- The pilot is small and concierge-onboarded; we do the listing/channel setup.
- Free use is the wedge; paid placement terms are confirmed before anything sells.
- The proof page and verifier are public, so participants can inspect the record.

### What not to say

- Do not promise guaranteed placements, revenue, or audience quality.
- Do not call channel-reported usage “verified”; verified means platform API.
- Do not describe the x402 endpoint as mainnet; it is Arc testnet evidence.
- Do not imply the pilot is a grant deliverable owed to participants; it is early
  product validation with founding terms.

## Where to find the first cohort

### Suppliers — easiest first

Target 20–30 people, not 300:

- indie lo-fi / study / ambient / night-drive artists on Bandcamp, SoundCloud,
  YouTube Music, Spotify artist pages, and smaller labels;
- producers with 3–10 released tracks who already post “music for videos”;
- small aesthetic brands that could plausibly appear in study/night-drive/
  productivity content: coffee, stationery, candles, apps, creator tools.

Best angle: “list once, get matched to niche channels, keep 60% on paid uses,
carry required credit on free uses.”

### Channels — highest-value proof

Target 10–20 people:

- YouTube channels roughly 10k–500k subscribers;
- formats with repeatable intro/outro/sponsor/ambient slots: lo-fi streams,
  study-with-me, night-drive mixes, productivity, ambient, true crime, tech
  essays, indie-game/dev logs;
- channels that already run newsletter sponsors, affiliate reads, or “music by”
  credits.

Best angle: “your catalog fit is already ranked; verify reach and you can use
free listings or buy paid slots while keeping 30%. We help report the first use.”

### Agents / developers — Circle-specific proof

Target 10–20 builders:

- x402 service sellers and agent-payment projects;
- agent-commerce directories and demos;
- developers building channel-planning, creator-economy, ad-tech, or media
  marketplace agents.

Best angle: “call the public marketplace reads for free; pay $0.05 USDC for
ranked placement scoring on Arc testnet through the x402 endpoint and help us
shape the buyer/evidence boundary.”

Developer proof asset: [x402-buyer-recipe.md](./x402-buyer-recipe.md) gives
buyer-agent builders a concrete probe, reference TypeScript client, safe retry
rules, and no-spend verifier command.

## Email / DM templates

### Supplier — short cold email

Subject: `A niche placement rail for your next release`

> Hi {{name}},
>
> I’m building VERSIONS, a small marketplace that matches music and product
> placements to niche distribution channels. We’re onboarding a founding cohort
> of suppliers for lo-fi/study/night-drive and adjacent formats.
>
> You can list tracks free with the required credit attached, or offer paid
> placements where you keep 60% of channel spend. We handle the first listings
> concierge-style and show you exactly where uses are reported.
>
> If you have 3–5 tracks or products that could fit that world, apply here:
> https://versions.persidian.com/pilot
>
> Either way, you can inspect the live catalog first:
> https://versions.persidian.com/discover
>
> — {{sender}}

### Channel — short cold email / DM

Subject: `Placements matched to {{channel_name}}`

> Hi {{name}},
>
> I run VERSIONS, a marketplace for music and product placements matched to a
> channel’s actual format. We’re onboarding a small founding cohort of channel
> operators.
>
> For {{channel_name}}, the useful part is simple: paste the channel, see which
> tracks/products fit, use free listings with credit, or buy paid placements
> with tracking and disclosure. Verified channels keep 30% on paid placements;
> self-reported reach is never accepted.
>
> We’ll help verify the channel and report the first use. Preview the catalog:
> https://versions.persidian.com/channels
>
> Apply for the founding cohort:
> https://versions.persidian.com/pilot
>
> — {{sender}}

### Agent / developer — short cold email / DM

Subject: `A payable placement-scoring endpoint for agent-commerce demos`

> Hi {{name}},
>
> I’m looking for a few agent builders to exercise VERSIONS’ x402 payment rail.
>
> The public marketplace reads are free. The paid endpoint,
> `POST /api/v1/x402/placement-score`, returns ranked music/product-placement
> recommendations after a $0.05 USDC x402 exact payment settles through Circle
> Facilitator on Arc testnet. There is already a paid production-call artifact
> and an independent verifier.
>
> If you’re building channel planning, creator economy, ad-tech, or agentic
> commerce tooling, I’d value a real call and feedback:
> https://versions.persidian.com/x402
>
> Pilot applications:
> https://versions.persidian.com/pilot
>
> — {{sender}}

### Follow-up after 4–5 days

> Hi {{name}}, quick bump — the founding pilot is intentionally small, so I’m
> prioritizing people who can list real inventory or verify a real channel in
> the next two weeks. If the timing is wrong, no worries; if you know one artist
> or channel that fits, a forward would help a lot.
>
> {{link}}

## Pilot pipeline tracker

Copy this table into the grant memo or a local sheet:

| Prospect | Cohort | Fit | Contact | Status | Ask | Next step | Evidence |
|---|---|---|---|---|---|---|---|
| {{name}} | supplier/channel/agent | niche, size, format | email/DM/date | new/replied/qualified/committed | list/verify/pay/call | specific action | public URL or note |

Suggested statuses: `new` → `replied` → `qualified` → `committed` →
`listed/verified/called` → `used/paid`.

## Success criteria for the first week

- 10 personalized supplier touches
- 10 personalized channel touches
- 5 agent/developer touches
- 3 pilot applications submitted
- 1 external listing created or 1 external channel connected

Quality beats volume. One verified channel plus three supplier listings is
stronger evidence than fifty homepage visits.
