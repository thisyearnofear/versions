import { boot } from "./runtime/index.js";
import { getListing, searchMarketplace, siteUrl } from "./marketplace-api.js";

const GREETING = "I can search live music and placement inventory, compare exact prices and attribution terms, build your local kit, and ask the separate proof verifier about Walrus and Arc evidence after you approve that contact.";

function escapeText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const EXAMPLES = {
  "free-study": {
    label: "Free lo-fi for late-night study",
    run: () => searchMarketplace({ q: "lo-fi late-night study", tier: "free", sort: "fit", limit: 3 }),
  },
  "night-drive": {
    label: "Night-drive placements",
    run: () => searchMarketplace({ q: "night drive", kind: "placement", sort: "fit", limit: 3 }),
  },
  "paid-proof": {
    label: "Paid placement evidence",
    run: async () => {
      const search = await searchMarketplace({ q: "night drive sponsor", tier: "paid", sort: "fit", limit: 3 });
      const first = search.rows[0]?.id ? await getListing(search.rows[0].id) : null;
      return { ...search, evidence: first?.evidence ?? null, evidenceListing: first?.listing ?? null };
    },
  },
};

function renderListing(row) {
  const fits = [...(row.why_fits || []), ...(row.tags || []).slice(0, 4)].slice(0, 5);
  const budget = row.tier === "paid"
    ? `<p class="listing-budget">${row.budget_remaining_usdc != null ? `Campaign remaining: ${escapeText(row.budget_remaining_usdc)} USDC` : "Uncapped campaign"}</p>`
    : "";
  return `
    <article class="listing-card">
      <div class="listing-topline">
        <span class="price-pill">${escapeText(row.price_label)}</span>
        <span>${escapeText(row.kind === "music" ? "Music" : "Product")}</span>
      </div>
      <h3><a href="${escapeText(row.listing_url)}">${escapeText(row.title)}</a></h3>
      <p class="supplier">${escapeText(row.supplier_name)}</p>
      ${row.summary ? `<p class="summary">${escapeText(row.summary)}</p>` : ""}
      ${fits.length ? `<p class="fits">${fits.map((item) => `<span>${escapeText(item)}</span>`).join("")}</p>` : ""}
      ${budget}
      <p class="listing-action"><a href="${escapeText(row.listing_url)}">Open listing →</a></p>
    </article>`;
}

function renderEvidence(result) {
  if (!result.evidence || !result.evidenceListing) return "";
  const artifacts = result.evidence.morse_artifacts || [];
  const published = artifacts.filter((artifact) => artifact.status === "published").length;
  const network = artifacts.find((artifact) => artifact.network)?.network || "public evidence";
  return `
    <aside class="evidence-note">
      <strong>Evidence read:</strong> ${escapeText(result.evidenceListing.title)} has ${published}/${artifacts.length || 0} published artifact${artifacts.length === 1 ? "" : "s"} on ${escapeText(network)}.
      <a href="${escapeText(result.evidence.public_listing_page)}">Inspect the listing evidence →</a>
    </aside>`;
}

function renderExamples(container, key, result) {
  const rows = result.rows || [];
  const summary = rows.length
    ? `${rows.length} live result${rows.length === 1 ? "" : "s"} shown · ${result.total ?? rows.length} in this slice · ranked by ${escapeText(result.mode || "marketplace order")}`
    : "No live listings matched this read.";
  container.innerHTML = `
    <div class="example-summary">
      <strong>${escapeText(EXAMPLES[key].label)}</strong>
      <span>${escapeText(summary)}</span>
    </div>
    ${rows.length ? `<div class="listing-grid">${rows.map(renderListing).join("")}</div>` : ""}
    ${renderEvidence(result)}
    <p class="muted small">Deterministic public read, not an AI answer. <a href="${escapeText(siteUrl("/discover"))}">Continue in the marketplace →</a></p>`;
}

function mountLiveExamples() {
  const container = document.querySelector("#examples-result");
  const buttons = [...document.querySelectorAll("[data-example]")];
  if (!container || !buttons.length) return;
  let activeRun = 0;

  async function runExample(key) {
    const runId = ++activeRun;
    for (const button of buttons) {
      button.disabled = true;
      button.setAttribute("aria-pressed", String(button.dataset.example === key));
    }
    container.innerHTML = `<p class="loading"><span aria-hidden="true"></span>Reading live marketplace inventory…</p>`;
    try {
      const result = await EXAMPLES[key].run();
      if (runId !== activeRun) return;
      renderExamples(container, key, result);
    } catch (error) {
      if (runId !== activeRun) return;
      container.innerHTML = "";
      const p = document.createElement("p");
      p.className = "error";
      p.textContent = error instanceof Error ? error.message : String(error);
      container.append(p);
    } finally {
      if (runId === activeRun) for (const button of buttons) button.disabled = false;
    }
  }

  for (const button of buttons) {
    button.addEventListener("click", () => void runExample(button.dataset.example));
  }
  void runExample("free-study");
}

function keepFocusInChat(root) {
  root.querySelector(".ns-input")?.focus({ preventScroll: true });
}

function focusConsentCard(root) {
  const cards = root.querySelectorAll(".ns-consent");
  const card = cards[cards.length - 1];
  const title = card?.querySelector(".ns-consent-title");
  if (!card || !title) return;
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", title.textContent || "Contact another website");
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest("#agent-app")) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

function installConsentFocus(root, engine) {
  const defaultConsent = engine.onConsent;
  engine.onConsent = async (info) => {
    const answer = typeof defaultConsent === "function" ? defaultConsent(info) : "allow";
    focusConsentCard(root);
    const decision = await answer;
    keepFocusInChat(root);
    return decision;
  };
}

async function mountAssistant() {
  const status = document.querySelector("#assistant-status");
  try {
    const root = document.querySelector("#agent-app");
    const booted = await boot("#agent-app", {
      originUrl: new URL("./", import.meta.url).href.replace(/\/$/, ""),
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", import.meta.url).href,
    });
    installConsentFocus(root, booted.engine);
    const agentsLabel = document.querySelector(".ns-agents h3");
    if (agentsLabel) agentsLabel.textContent = "Working for you";
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = GREETING;
    const needsKey = !booted.engine.mockLLM && !booted.engine.publisherFundedLLM && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
    status.textContent = needsKey
      ? "Live examples above work now. Connect a provider below to ask your own question."
      : "Assistant connected to the live marketplace.";
    return booted.engine;
  } catch (error) {
    status.textContent = "The assistant could not load. The live examples above still work.";
    console.error("Marketplace assistant startup failed", error);
    return null;
  }
}

mountLiveExamples();
mountAssistant();
