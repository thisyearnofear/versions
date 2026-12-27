// Public read actions for the VERSIONS proof verifier. Every action exposes
// data already available through public API reads or public proof pages.

import {
  apiUrl,
  getLatestProof,
  getListingEvidence,
  getUsageSummary,
  siteUrl,
  verifySlotProof,
} from "./verifier-api.js";

const EVERY_SITE = ["*"];

export function sharedReadActions({ availability = "local-only" } = {}) {
  const definitions = [
    {
      name: "get_verifier_state",
      description: "Read what the VERSIONS proof verifier does, its public links, and the latest published proof pointer when available. Changes nothing. Call it for broad questions about this verification service.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async (_args, { signal } = {}) => {
        let latest = null;
        let latestError = null;
        try {
          latest = await getLatestProof(signal);
        } catch (error) {
          latestError = error instanceof Error ? error.message : String(error);
        }
        return {
          service: {
            name: "VERSIONS proof verifier",
            purpose: "Reads public placement evidence and reports whether Walrus artifact bytes, content hashes, listing cross-links, Arc payment receipts, settlement legs and refund evidence check out.",
            claim_boundary: "It verifies evidence and transaction references. It does not prove real-world audience quality, and it does not treat channel-reported delivery as platform-verified delivery.",
          },
          latest_proof: latest,
          latest_proof_error: latestError,
          links: {
            verifier_page: apiUrl("/agentic-verifier/"),
            versions_home: siteUrl("/"),
            versions_browse: siteUrl("/discover"),
            latest_product_proof_section: siteUrl("/#landing-proof"),
          },
          available_reads: [
            "get_latest_proof",
            "verify_slot_proof",
            "get_listing_evidence",
            "get_usage_summary",
          ],
        };
      },
    },
    {
      name: "get_latest_proof",
      description: "Read the latest published non-mock VERSIONS slot receipt pointer: slot id, Walrus entry/revision, network and update time. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async (_args, { signal } = {}) => {
        const proof = await getLatestProof(signal);
        return {
          ok: Boolean(proof),
          proof,
          proof_page: proof?.slot_id ? siteUrl(`/proof/slots/${encodeURIComponent(proof.slot_id)}`) : null,
          reason: proof ? null : "No published non-mock slot proof is currently recorded.",
        };
      },
    },
    {
      name: "verify_slot_proof",
      description: "Verify one VERSIONS placement proof by slot id, or the latest published proof when slotId is omitted. Returns check-by-check pass/fail/pending status, artifact hashes and links, Arc transaction evidence, spend/refund facts and settlement legs. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {
          slotId: { type: "string", minLength: 8, maxLength: 120, description: "Optional placement slot id. Omit it to verify the latest published proof." },
        },
        additionalProperties: false,
      },
      execute: async (args, { signal } = {}) => {
        let slotId = args.slotId;
        let usedLatest = false;
        if (!slotId) {
          const latest = await getLatestProof(signal);
          if (!latest?.slot_id) {
            return { ok: false, reason: "No published non-mock slot proof is currently recorded." };
          }
          slotId = latest.slot_id;
          usedLatest = true;
        }
        const proof = await verifySlotProof(slotId, signal);
        return {
          ok: true,
          used_latest_proof: usedLatest,
          proof,
          proof_page: siteUrl(`/proof/slots/${encodeURIComponent(slotId)}`),
          interpretation_note: "pass means the named evidence check succeeded; pending means evidence is not published or complete yet; fail means the fetched evidence did not match the recorded claim.",
        };
      },
    },
    {
      name: "get_listing_evidence",
      description: "Read public evidence artifact metadata for one VERSIONS listing id: Walrus/Morse status, network, entry, revision, blob id/url and content hash. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {
          listingId: { type: "string", minLength: 8, maxLength: 120, description: "The VERSIONS listing id." },
        },
        required: ["listingId"],
        additionalProperties: false,
      },
      execute: async (args, { signal } = {}) => getListingEvidence(args.listingId, signal),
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
