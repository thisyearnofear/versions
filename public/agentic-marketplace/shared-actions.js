// Read actions shared by the page and by the action bridge. They return only
// information already exposed by VERSIONS public pages and public API reads.

import {
  VERIFIER_NETWORK_URL,
  getListing,
  getMarketplaceCounts,
  getUsageSummary,
  searchMarketplace,
  siteUrl,
  verifierPageUrl,
} from "./marketplace-api.js";

const EVERY_SITE = ["*"];

const kindSchema = { type: "string", enum: ["all", "music", "placement"] };
const tierSchema = { type: "string", enum: ["all", "free", "paid"] };

export function sharedReadActions({ availability = "local-only" } = {}) {
  const definitions = [
    {
      name: "get_site_state",
      description: "Read VERSIONS product facts, live catalog counts, public usage totals, key links and what this assistant can and cannot do. Changes nothing. Call it before answering broad questions about VERSIONS or when you need a link.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async (_args, { signal } = {}) => {
        const [inventory, usage] = await Promise.allSettled([
          getMarketplaceCounts(signal),
          getUsageSummary(signal),
        ]);
        return {
          site: {
            name: "VERSIONS",
            purpose: "A marketplace where distribution channels find music and product placements that fit what they publish.",
            model: "Free listings are used with the exact required credit. Paid placements are bought as slots with disclosure, delivery tracking and 60/30/10 settlement in USDC on Arc.",
            channel_note: "Paid placements require a channel with platform-verified reach. Browsing and free-use discovery do not require sign-in.",
          },
          catalog: inventory.status === "fulfilled" ? inventory.value : { unavailable: true, reason: inventory.reason?.message || "Catalog read failed." },
          usage_summary: usage.status === "fulfilled" ? usage.value : { unavailable: true, reason: usage.reason?.message || "Usage read failed." },
          links: {
            home: siteUrl("/"),
            browse: siteUrl("/discover"),
            supply: siteUrl("/submit"),
            channels: siteUrl("/channels"),
            blanket_agreement: siteUrl("/legal/agreement"),
            proof_verifier: verifierPageUrl(),
            proof_verifier_network: VERIFIER_NETWORK_URL,
            latest_public_proof: siteUrl("/#landing-proof"),
          },
          assistant_capabilities: [
            "search live music and placement inventory",
            "explain fit, pricing, attribution and disclosure from live listings",
            "add or remove listings in the visitor's local kit",
            "read public delivery and usage totals with the reporter split",
            "ask the independent proof verifier about Walrus and Arc evidence after the visitor approves contact",
          ],
          limits: [
            "cannot sign the visitor in or connect a wallet",
            "cannot verify a channel or buy a paid placement inside chat",
            "cannot report where a use ran inside chat",
            "cannot invent supplier, reach, delivery or settlement facts",
          ],
        };
      },
    },
    {
      name: "search_marketplace",
      description: "Search live VERSIONS inventory by vibe, kind, tier and sort. Returns public listing facts, fit explanations, exact prices, budget remaining, disclosure and listing links. Changes nothing. Call it before answering what is available or what fits a channel.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {
          q: { type: "string", minLength: 1, maxLength: 240, description: "Optional vibe or need, such as lo-fi night drive or morning routine product placement." },
          kind: { ...kindSchema, description: "Use all unless the visitor asked for music or a product placement." },
          tier: { ...tierSchema, description: "Use all unless the visitor asked for free or paid supply." },
          sort: { type: "string", enum: ["fit", "newest", "price_asc", "price_desc"], description: "fit keeps the marketplace ranking." },
          limit: { type: "integer", minimum: 1, maximum: 8, description: "Maximum listings to return. Use 6 when unspecified." },
        },
        additionalProperties: false,
      },
      execute: async (args, { signal } = {}) => searchMarketplace({
        q: args.q,
        kind: args.kind ?? "all",
        tier: args.tier ?? "all",
        sort: args.sort ?? "fit",
        limit: args.limit ?? 6,
      }, signal),
    },
    {
      name: "get_listing",
      description: "Read one live listing by id, including exact price, attribution terms, disclosure, campaign budget state, public evidence artifact metadata and links. Changes nothing. Call it before recommending, adding or explaining a specific listing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {
          listingId: { type: "string", minLength: 8, maxLength: 120, description: "The listing id returned by search_marketplace." },
        },
        required: ["listingId"],
        additionalProperties: false,
      },
      execute: async (args, { signal } = {}) => getListing(args.listingId, signal),
    },
    {
      name: "get_usage_summary",
      description: "Read public VERSIONS delivery totals, including impressions, clicks, spend, distinct channels/listings and the required by_reporter split. Changes nothing. Never describe channel-reported rows as platform-verified.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async (_args, { signal } = {}) => ({
        summary: await getUsageSummary(signal),
        claim_note: "The by_reporter split is part of the result. Rows reported by channels are evidence of reporting, not independent platform verification.",
      }),
    },
  ];
  return definitions.map((definition) => ({
    ...definition,
    availability,
    callerOrigins: availability === "bridge" ? definition.callerOrigins : [],
  }));
}
