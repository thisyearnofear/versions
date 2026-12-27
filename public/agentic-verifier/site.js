import { boot } from "./runtime/index.js";
import { getLatestProof, verifySlotProof, siteUrl } from "./verifier-api.js";

const GREETING = "I can read the latest published proof, verify a placement slot's evidence checks, inspect listing artifacts and explain usage totals with their reporter split. I do not change anything.";

function escapeText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderProof(container, proof, proofPage) {
  if (!proof) {
    container.innerHTML = "<p>No proof was returned.</p>";
    return;
  }
  const rows = proof.checks.map((check) => `
    <tr>
      <td><code>${escapeText(check.id)}</code></td>
      <td class="status ${escapeText(check.status)}">${escapeText(check.status)}</td>
      <td>${escapeText(check.detail)}</td>
    </tr>`).join("");
  container.innerHTML = `
    <div class="proof-card">
      <p><strong>Overall:</strong> <span class="status ${escapeText(proof.overall_status)}">${escapeText(proof.overall_status)}</span>
      · slot <code>${escapeText(proof.slot_id)}</code>
      · ${proofPage ? `<a href="${proofPage}">public proof page</a>` : ""}</p>
      <table>
        <thead><tr><th>Check</th><th>Status</th><th>Evidence detail</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

async function mountDirectVerifier() {
  const form = document.querySelector("#proof-form");
  const input = document.querySelector("#slot-id");
  const result = document.querySelector("#proof-result");
  if (!form || !input || !result) return;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    result.textContent = "Checking public evidence…";
    try {
      let slotId = input.value.trim();
      if (!slotId) {
        const latest = await getLatestProof();
        if (!latest?.slot_id) throw new Error("No published non-mock proof is currently recorded.");
        slotId = latest.slot_id;
      }
      const proof = await verifySlotProof(slotId);
      renderProof(result, proof, siteUrl(`/proof/slots/${encodeURIComponent(slotId)}`));
    } catch (error) {
      result.innerHTML = "";
      const p = document.createElement("p");
      p.className = "error";
      p.textContent = error instanceof Error ? error.message : String(error);
      result.append(p);
    }
  });
}

async function mountAssistant() {
  const status = document.querySelector("#assistant-status");
  try {
    const booted = await boot("#agent-app", {
      originUrl: new URL("./", import.meta.url).href.replace(/\/$/, ""),
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", import.meta.url).href,
    });
    const agentsLabel = document.querySelector(".ns-agents h3");
    if (agentsLabel) agentsLabel.textContent = "Working for you";
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = GREETING;
    const needsKey = !booted.engine.mockLLM && !booted.engine.publisherFundedLLM && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
    status.textContent = needsKey
      ? "Assistant ready. Add your model provider key in AI model settings to chat."
      : "Assistant connected to the evidence service.";
    return booted.engine;
  } catch (error) {
    status.textContent = "The assistant could not load. Direct proof verification above still works.";
    console.error("Verifier assistant startup failed", error);
    return null;
  }
}

mountDirectVerifier();
mountAssistant();
