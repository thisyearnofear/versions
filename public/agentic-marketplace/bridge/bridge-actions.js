// The public reads VERSIONS shares with every Open Agentic Web site.
// They expose only facts already available from public pages/API reads. Kit
// operations are deliberately absent: they belong to one visitor's browser.

import { sharedReadActions } from "../shared-actions.js";

export function registerActions(actions) {
  for (const definition of sharedReadActions({ availability: "bridge" })) actions.register(definition);
}
