// Browser-side helpers for VERSIONS public marketplace reads and the guest kit.
// This module is loaded outside the React bundle by the Open Agentic Web runtime,
// so it duplicates the small amount of kit/format logic it needs instead of
// importing TypeScript application modules.

export const PRODUCTION_API_BASE = "https://api.versions.persidian.com";
export const PRODUCTION_SITE_BASE = "https://versions.persidian.com";
export const VERIFIER_NETWORK_URL = "https://api.versions.persidian.com/agentic-verifier/versions_proof_verifier";
export const KIT_STORAGE_KEY = "versions.kit.v1";
export const KIT_CHANGED_EVENT = "versions-kit-changed";
export const KIT_LIMIT = 50;

const MAX_TEXT = 400;
const MAX_URL = 2000;

export function isLoopbackHost(hostname) {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname);
}

export function apiBase() {
  if (typeof location === "undefined") return PRODUCTION_API_BASE;
  const params = new URLSearchParams(location.search);
  const override = params.get("versions_api");
  if (override) {
    try {
      const url = new URL(override);
      if (["https:", "http:"].includes(url.protocol)) return url.origin;
    } catch {
      // Ignore a malformed override and use the normal base.
    }
  }
  return isLoopbackHost(location.hostname) || location.hostname === "versions.persidian.com" ? location.origin : PRODUCTION_API_BASE;
}

export function verifierApiBase() {
  if (typeof location === "undefined") return PRODUCTION_API_BASE;
  return isLoopbackHost(location.hostname) ? location.origin : PRODUCTION_API_BASE;
}

export function siteBase() {
  if (typeof location === "undefined") return PRODUCTION_SITE_BASE;
  return location.origin;
}

export function apiUrl(path) {
  return new URL(path, `${apiBase()}/`).href;
}

export function verifierPageUrl() {
  return new URL("/agentic-verifier/index.html", `${verifierApiBase()}/`).href;
}

export function siteUrl(path) {
  return new URL(path, `${siteBase()}/`).href;
}

export async function getApiData(path, params = {}, signal) {
  const url = new URL(path, `${apiBase()}/`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "omit",
    mode: "cors",
    signal,
  });
  let body = null;
  try {
    body = await response.json();
  } catch {
    throw new Error(`VERSIONS API answered HTTP ${response.status} with non-JSON data.`);
  }
  if (!response.ok || body?.success === false) {
    const message = body?.error?.message || `VERSIONS API answered HTTP ${response.status}.`;
    throw new Error(message);
  }
  return body?.data ?? {};
}

export function priceLabel(listing) {
  if (listing?.tier === "free") return "Free · credit required";
  if (listing?.pricing?.model === "flat" && listing.pricing.flatFeeUsdc) {
    return `${listing.pricing.flatFeeUsdc} USDC flat`;
  }
  if (listing?.pricing?.model === "cpm" && listing.pricing.cpmUsdc) {
    return `${listing.pricing.cpmUsdc} USDC CPM`;
  }
  return "Paid · pricing on request";
}

function cleanText(value, max = MAX_TEXT) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function cleanArray(value, maxItems, maxText = 80) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string").slice(0, maxItems).map((item) => item.slice(0, maxText));
}

export function safeHref(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_URL) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    return new URL(raw).protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}

export function mediaHref(raw) {
  if (typeof raw !== "string") return null;
  if (raw.startsWith("lens://")) return `https://api.grove.storage/${raw.slice("lens://".length)}`;
  if (raw.startsWith("ipfs://")) return `https://gateway.pinata.cloud/ipfs/${raw.slice("ipfs://".length)}`;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function uploadAudioHref(audioPath) {
  const leaf = typeof audioPath === "string" ? audioPath.split("/").pop() : "";
  return leaf ? apiUrl(`/api/v1/uploads/${encodeURIComponent(leaf)}`) : null;
}

export function summarizeListing(row) {
  const id = cleanText(row?.id, 120);
  return {
    id,
    kind: row?.kind === "placement" ? "placement" : "music",
    tier: row?.tier === "paid" ? "paid" : "free",
    title: cleanText(row?.title, 200),
    supplier_name: cleanText(row?.supplier_name, 160),
    summary: cleanText(row?.summary, 520),
    tags: cleanArray(row?.tags, 12, 60),
    price_label: priceLabel(row),
    pricing: row?.pricing ?? null,
    budget_cap_usdc: row?.budget_cap_usdc ?? null,
    budget_remaining_usdc: row?.budget_remaining_usdc ?? null,
    budget_spent_usdc: row?.budget_spent_usdc ?? null,
    disclosure: row?.disclosure ?? null,
    status: cleanText(row?.status, 40),
    fit_score: typeof row?.fit_score === "number" ? row.fit_score : null,
    why_fits: Array.isArray(row?.why_fits) ? row.why_fits.slice(0, 6) : [],
    similarity: typeof row?.similarity === "number" ? row.similarity : null,
    attribution_text: cleanText(row?.attribution_text, 900),
    attribution_url: safeHref(row?.attribution_url) || "",
    listing_url: siteUrl(`/listings/${encodeURIComponent(id)}`),
    created_at: row?.created_at ?? null,
  };
}

export async function searchMarketplace(args = {}, signal) {
  const data = await getApiData("/api/v1/marketplace/search", {
    q: args.q,
    kind: args.kind && args.kind !== "all" ? args.kind : undefined,
    tier: args.tier && args.tier !== "all" ? args.tier : undefined,
    sort: args.sort,
    limit: args.limit ?? 6,
    offset: 0,
  }, signal);
  return {
    total: data.total ?? 0,
    counts: data.counts ?? null,
    mode: data.mode ?? "unknown",
    sort: data.sort ?? args.sort ?? "fit",
    degraded: data.degraded === true,
    rows: Array.isArray(data.rows) ? data.rows.slice(0, args.limit ?? 6).map(summarizeListing) : [],
  };
}

export async function getMarketplaceCounts(signal) {
  const data = await getApiData("/api/v1/marketplace/search", { limit: 1, offset: 0 }, signal);
  return {
    total: data.total ?? 0,
    counts: data.counts ?? null,
    degraded: data.degraded === true,
  };
}

export async function getListing(listingId, signal) {
  const data = await getApiData(`/api/v1/listings/${encodeURIComponent(listingId)}`, {}, signal);
  const listing = summarizeListing(data.listing ?? {});
  const morse = Array.isArray(data.morse) ? data.morse.slice(0, 4).map((entry) => ({
    entity_type: entry.entity_type ?? null,
    status: entry.status ?? null,
    network: entry.network ?? null,
    publication_id: entry.publication_id ?? null,
    entry_id: entry.entry_id ?? null,
    revision_id: entry.revision_id ?? null,
    blob_id: entry.blob_id ?? null,
    blob_url: entry.blob_url ?? null,
    content_sha256: entry.content_sha256 ?? null,
    mock: entry.mock === true,
    published_at: entry.published_at ?? null,
  })) : [];
  return {
    listing,
    evidence: {
      morse_artifacts: morse,
      agreement_version: data.listing?.agreement_version ?? null,
      public_listing_page: siteUrl(`/listings/${encodeURIComponent(listingId)}`),
      blanket_agreement_page: siteUrl("/legal/agreement"),
    },
  };
}

export async function getUsageSummary(signal) {
  const data = await getApiData("/api/v1/usage", {}, signal);
  return data.summary ?? {};
}

export function kitItemFromListing(raw, channelId = null, now = new Date()) {
  const source = raw?.listing ?? raw;
  const paid = source?.tier === "paid";
  const media = [];
  if (!paid && source?.audio_path) {
    const href = uploadAudioHref(source.audio_path);
    if (href) media.push({ label: "Audio file", href });
  }
  if (!paid) {
    for (const rawImage of Array.isArray(source?.images) ? source.images : []) {
      const href = mediaHref(rawImage);
      if (href) media.push({ label: `Image ${media.length + 1}`, href });
      if (media.length >= 8) break;
    }
  }
  return {
    listingId: cleanText(source?.id, 120),
    kind: source?.kind === "placement" ? "placement" : "music",
    tier: paid ? "paid" : "free",
    title: cleanText(source?.title, 200),
    supplierName: cleanText(source?.supplier_name, 200),
    priceLabel: priceLabel(source),
    attributionText: paid ? "" : cleanText(source?.attribution_text, 800),
    attributionUrl: safeHref(source?.attribution_url) ?? "",
    disclosure: paid && source?.disclosure ? {
      label: cleanText(source.disclosure.label, 40) || "#ad",
      statement: cleanText(source.disclosure.statement, 300),
    } : null,
    media,
    addedAt: now.toISOString(),
    channelId: typeof channelId === "string" && channelId ? channelId.slice(0, 120) : null,
  };
}

function sanitizeMedia(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    const href = safeHref(entry?.href);
    if (!href) continue;
    out.push({ label: cleanText(entry?.label, 40) || "Media", href });
    if (out.length >= 8) break;
  }
  return out;
}

export function sanitizeKitItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const listingId = cleanText(raw.listingId, 120);
  const title = cleanText(raw.title, 200);
  if (!listingId || !title) return null;
  const tier = raw.tier === "paid" ? "paid" : "free";
  return {
    listingId,
    kind: raw.kind === "placement" ? "placement" : "music",
    tier,
    title,
    supplierName: cleanText(raw.supplierName, 200),
    priceLabel: cleanText(raw.priceLabel, 80),
    attributionText: tier === "paid" ? "" : cleanText(raw.attributionText, 800),
    attributionUrl: safeHref(raw.attributionUrl) ?? "",
    disclosure: tier === "paid" && raw.disclosure ? {
      label: cleanText(raw.disclosure.label, 40) || "#ad",
      statement: cleanText(raw.disclosure.statement, 300),
    } : null,
    media: sanitizeMedia(raw.media),
    addedAt: cleanText(raw.addedAt, 40) || new Date(0).toISOString(),
    channelId: typeof raw.channelId === "string" && raw.channelId ? raw.channelId.slice(0, 120) : null,
  };
}

export function readKit() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KIT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of parsed) {
      const item = sanitizeKitItem(entry);
      if (!item || seen.has(item.listingId)) continue;
      seen.add(item.listingId);
      out.push(item);
      if (out.length >= KIT_LIMIT) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function writeKit(items) {
  const clean = items.map(sanitizeKitItem).filter(Boolean).slice(0, KIT_LIMIT);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(KIT_STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent(KIT_CHANGED_EVENT));
  }
  return clean;
}

export function summarizeKit(items) {
  const free = items.filter((item) => item.tier === "free").length;
  const paid = items.filter((item) => item.tier === "paid").length;
  return {
    count: items.length,
    free_count: free,
    paid_count: paid,
    items: items.map((item) => ({
      listingId: item.listingId,
      kind: item.kind,
      tier: item.tier,
      title: item.title,
      supplierName: item.supplierName,
      priceLabel: item.priceLabel,
      attributionText: item.attributionText,
      attributionUrl: item.attributionUrl,
      disclosure: item.disclosure,
      media: item.media,
      listing_url: siteUrl(`/listings/${encodeURIComponent(item.listingId)}`),
      addedAt: item.addedAt,
      channelId: item.channelId,
    })),
    claim_note: "Copying a credit does not log a use. Paid placements carry no credit in the kit until a slot is bought.",
  };
}
