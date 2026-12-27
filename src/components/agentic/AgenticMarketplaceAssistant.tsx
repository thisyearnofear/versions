"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";

const GREETING =
  "I can search live music and placement inventory, compare exact prices and attribution terms, build your local kit, and ask the separate proof verifier about Walrus and Arc evidence after you approve that contact.";

type RuntimeEngine = {
  mockLLM?: boolean;
  publisherFundedLLM?: boolean;
  byokKey?: string;
  onConsent?: (info: unknown) => Promise<string> | string;
};

type RuntimeBoot = {
  engine: RuntimeEngine;
};

type RuntimeModule = {
  boot: (
    root: string | Element,
    options: { originUrl: string; sandboxWorkerUrl: string },
  ) => Promise<RuntimeBoot>;
};

async function loadRuntime(): Promise<RuntimeModule> {
  const href = new URL("/agentic-marketplace/runtime/index.js", window.location.origin).href;
  // The runtime is a static ES module in public/, not part of the Next bundle.
  // A non-literal specifier keeps Turbopack/webpack from trying to resolve it.
  return (await import(/* webpackIgnore: true */ href)) as RuntimeModule;
}

function keepFocusInChat(root: ParentNode) {
  const input = root.querySelector<HTMLElement>(".ns-input");
  input?.focus({ preventScroll: true });
}

function focusConsentCard(root: ParentNode) {
  const cards = root.querySelectorAll(".ns-consent");
  const card = cards[cards.length - 1];
  const title = card?.querySelector<HTMLElement>(".ns-consent-title");
  if (!card || !title) return;
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", title.textContent ?? "Contact another website");
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest("#agent-app")) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

function installConsentFocus(root: ParentNode, engine: RuntimeEngine) {
  const defaultConsent = engine.onConsent;
  engine.onConsent = async (info: unknown) => {
    const answer = typeof defaultConsent === "function" ? defaultConsent(info) : "allow";
    focusConsentCard(root);
    const decision = await answer;
    keepFocusInChat(root);
    return decision;
  };
}

async function startAssistant(root: HTMLElement, status: HTMLElement | null) {
  try {
    const runtime = await loadRuntime();
    const base = new URL("/agentic-marketplace/", window.location.origin).href;
    const booted = await runtime.boot(root, {
      originUrl: base,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
    });
    installConsentFocus(root, booted.engine);
    const agentsLabel = root.querySelector(".ns-agents h3");
    if (agentsLabel) agentsLabel.textContent = "Working for you";
    const first = root.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = GREETING;
    const needsKey =
      !booted.engine.mockLLM &&
      !booted.engine.publisherFundedLLM &&
      (!booted.engine.byokKey || booted.engine.byokKey === "demo");
    if (status) {
      status.textContent = needsKey
        ? "Assistant ready. Add your model provider key in AI model settings to chat."
        : "Assistant connected to the live marketplace.";
    }
  } catch (error) {
    root.dataset.versionsAssistantBooted = "";
    if (status) {
      status.textContent = "The assistant could not load. You can still browse and use the marketplace directly.";
    }
    console.error("Marketplace assistant startup failed", error);
  }
}

export function AgenticMarketplaceAssistant() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || root.dataset.versionsAssistantBooted === "true") return;
    root.dataset.versionsAssistantBooted = "true";
    void startAssistant(root, statusRef.current);
  }, []);

  return (
    <section
      id="marketplace-assistant"
      className="scroll-mt-24 border-t border-[var(--color-hair-strong)] px-4 py-12 sm:px-6"
      aria-labelledby="marketplace-assistant-title"
    >
      <div className="mx-auto max-w-5xl">
        <p className="kicker kicker--accent">Ask the marketplace</p>
        <h2
          id="marketplace-assistant-title"
          className="mt-2 font-serif text-2xl font-black tracking-tight sm:text-3xl"
        >
          Search, compare, and check the evidence in one conversation.
        </h2>
        <p className="mt-3 max-w-2xl font-serif text-[15px] leading-snug text-[var(--color-ink-2)]">
          The assistant runs in this browser and reads the same public marketplace APIs as the shelf.
          Your messages and the listing data it reads go to the model provider you choose; VERSIONS
          does not pay for or receive those model calls. Purchases, channel verification, and usage
          reporting stay on their own product pages.
        </p>
        <p className="mt-2 max-w-2xl font-serif text-[14px] leading-snug text-[var(--color-ink-3)]">
          It can add listings to your local kit, but it cannot sign you in, connect a wallet, buy a
          placement, or report where a use ran. For evidence questions, it asks the separately hosted
          proof verifier only after you approve that contact.{" "}
          <Link href="/legal/agreement" className="underline decoration-[var(--color-hair-strong)] hover:text-[var(--color-rust)]">
            Read the marketplace terms
          </Link>
          .
        </p>
        <p
          ref={statusRef}
          role="status"
          className="assistant-status mt-5"
        >
          Connecting the assistant… If this message stays, the assistant could not load. You can still use the marketplace directly.
        </p>
        <div id="agent-app" ref={rootRef} className="agentic-marketplace-app">
          <div data-ns-slot="header"></div>
          <div className="assistant-tools">
            <div data-ns-slot="agents"></div>
            <details className="assistant-settings">
              <summary>AI model settings</summary>
              <div data-ns-slot="settings"></div>
            </details>
          </div>
          <div data-ns-slot="chat"></div>
        </div>
      </div>
    </section>
  );
}
