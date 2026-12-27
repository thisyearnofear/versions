// Browser-side helpers for the public VERSIONS proof-verification API.
// The verifier is intentionally hosted on the API origin so marketplace visitors
// contact a separately addressable service after explicit consent.

export const PRODUCTION_API_BASE = "https://api.versions.persidian.com";
export const PRODUCTION_SITE_BASE = "https://versions.persidian.com";

export function isLoopbackHost(hostname) {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname);
}

export function apiBase() {
  if (typeof location === "undefined") return PRODUCTION_API_BASE;
  const override = new URLSearchParams(location.search).get("versions_api");
  if (override) {
    try {
      const url = new URL(override);
      if (["https:", "http:"].includes(url.protocol)) return url.origin;
    } catch {
    }
  }
  if (isLoopbackHost(location.hostname) || location.hostname === "api.versions.persidian.com") {
    return location.origin;
  }
  return PRODUCTION_API_BASE;
}

export function siteBase() {
  if (typeof location !== "undefined" && isLoopbackHost(location.hostname)) return location.origin;
  return PRODUCTION_SITE_BASE;
}

export function apiUrl(path) {
  return new URL(path, `${apiBase()}/`).href;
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
    throw new Error(body?.error?.message || `VERSIONS API answered HTTP ${response.status}.`);
  }
  return body?.data ?? {};
}

export async function getLatestProof(signal) {
  const data = await getApiData("/api/v1/proof/latest", {}, signal);
  return data.proof ?? null;
}

function summarizeCheck(check) {
  return {
    id: check?.id ?? "",
    label: check?.label ?? "",
    status: check?.status ?? "unknown",
    detail: typeof check?.detail === "string" ? check.detail.slice(0, 500) : "",
  };
}

function summarizeArtifact(artifact) {
  if (!artifact) return null;
  return {
    status: artifact.status ?? null,
    entry_id: artifact.entry_id ?? null,
    revision_id: artifact.revision_id ?? null,
    blob_id: artifact.blob_id ?? null,
    blob_url: artifact.blob_url ?? null,
    content_sha256: artifact.content_sha256 ?? null,
    mock: artifact.mock === true,
    network: artifact.network ?? null,
  };
}

export function summarizeProof(proof) {
  return {
    slot_id: proof?.slot_id ?? null,
    listing_id: proof?.listing_id ?? null,
    generated_at: proof?.generated_at ?? null,
    overall_status: proof?.overall_status ?? null,
    slot_status: proof?.slot_status ?? null,
    receipt_type: proof?.receipt_type ?? null,
    checks: Array.isArray(proof?.checks) ? proof.checks.map(summarizeCheck) : [],
    artifacts: {
      receipt: summarizeArtifact(proof?.artifacts?.receipt),
      listing: summarizeArtifact(proof?.artifacts?.listing),
    },
    arc: {
      network: proof?.arc?.network ?? null,
      payment_tx_hash: proof?.arc?.payment_tx_hash ?? null,
      payment_mock: proof?.arc?.payment_mock === true,
      explorer_urls: Array.isArray(proof?.arc?.explorer_urls) ? proof.arc.explorer_urls.slice(0, 12) : [],
    },
    facts: proof?.facts ?? null,
  };
}

export async function verifySlotProof(slotId, signal) {
  const data = await getApiData(`/api/v1/proof/slots/${encodeURIComponent(slotId)}/verify`, {}, signal);
  return summarizeProof(data.proof ?? {});
}

export async function getUsageSummary(signal) {
  const data = await getApiData("/api/v1/usage", {}, signal);
  return data.summary ?? {};
}

export async function getListingEvidence(listingId, signal) {
  const data = await getApiData(`/api/v1/listings/${encodeURIComponent(listingId)}`, {}, signal);
  const listing = data.listing ?? {};
  return {
    listing: {
      id: listing.id ?? null,
      kind: listing.kind ?? null,
      tier: listing.tier ?? null,
      title: listing.title ?? null,
      supplier_name: listing.supplier_name ?? null,
      status: listing.status ?? null,
      agreement_version: listing.agreement_version ?? null,
      attribution_url: listing.attribution_url ?? null,
      public_page: listing.id ? siteUrl(`/listings/${encodeURIComponent(listing.id)}`) : null,
    },
    morse_artifacts: Array.isArray(data.morse) ? data.morse.slice(0, 4).map((entry) => ({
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
    })) : [],
  };
}
