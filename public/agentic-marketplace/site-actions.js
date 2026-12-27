// Actions available to the assistant mounted in the VERSIONS React UI.
// Shared public reads also power the bridge; kit actions stay local because
// they operate on this visitor's browser-local kit.

import { sharedReadActions } from "./shared-actions.js";
import {
  KIT_LIMIT,
  getApiData,
  kitItemFromListing,
  readKit,
  summarizeKit,
  writeKit,
} from "./marketplace-api.js";

function getKitAction() {
  return {
    name: "get_kit",
    description: "Read the visitor's local VERSIONS kit: shortlisted listings, free credit lines, media links, counts and the claim note. Changes nothing. Call it before discussing or changing the kit.",
    effect: "read",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => summarizeKit(readKit()),
  };
}

function addToKitAction() {
  return {
    name: "add_to_kit",
    description: "Add one live listing to the visitor's browser-local kit, refreshing it if already present. Free listings keep the exact credit and media links; paid listings are only a purchase shortlist and carry no credit. This is reversible and does not buy, report or publish anything.",
    effect: "write",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        listingId: { type: "string", minLength: 8, maxLength: 120, description: "The listing id returned by search_marketplace or get_listing." },
        channelId: { type: "string", minLength: 8, maxLength: 120, description: "Optional channel id the visitor was browsing with." },
      },
      required: ["listingId"],
      additionalProperties: false,
    },
    execute: async (args, { signal } = {}) => {
      const data = await getApiData(`/api/v1/listings/${encodeURIComponent(args.listingId)}`, {}, signal);
      const item = kitItemFromListing(data.listing, args.channelId ?? null);
      if (!item.listingId || !item.title) throw new Error("The listing could not be added because its id or title was missing.");
      const current = readKit();
      const alreadyPresent = current.some((entry) => entry.listingId === item.listingId);
      const next = [item, ...current.filter((entry) => entry.listingId !== item.listingId)].slice(0, KIT_LIMIT);
      const saved = writeKit(next);
      return {
        ok: true,
        changed: true,
        already_present: alreadyPresent,
        item,
        kit: summarizeKit(saved),
        note: item.tier === "paid"
          ? "This paid placement is shortlisted only. Buying a slot issues its disclosure and tracking terms."
          : "This free listing is in the kit with its exact credit. Copying the credit does not log a use.",
      };
    },
  };
}

function removeFromKitAction() {
  return {
    name: "remove_from_kit",
    description: "Remove one listing from the visitor's browser-local kit. This is reversible by adding the listing again and does not affect any purchase, usage report or publication.",
    effect: "write",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        listingId: { type: "string", minLength: 8, maxLength: 120, description: "The listing id to remove." },
      },
      required: ["listingId"],
      additionalProperties: false,
    },
    execute: async (args) => {
      const current = readKit();
      const item = current.find((entry) => entry.listingId === args.listingId);
      if (!item) {
        return {
          ok: false,
          changed: false,
          reason: "That listing is not in the kit.",
          kit: summarizeKit(current),
        };
      }
      const saved = writeKit(current.filter((entry) => entry.listingId !== args.listingId));
      return {
        ok: true,
        changed: true,
        removed: { listingId: item.listingId, title: item.title },
        kit: summarizeKit(saved),
      };
    },
  };
}

export function registerActions(actions) {
  for (const definition of sharedReadActions()) actions.register(definition);
  actions.register(getKitAction());
  actions.register(addToKitAction());
  actions.register(removeFromKitAction());
}
