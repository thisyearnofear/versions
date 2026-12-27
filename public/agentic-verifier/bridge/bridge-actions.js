// Public proof-verification reads shared with every Open Agentic Web site.

import { sharedReadActions } from "../shared-actions.js";

export function registerActions(actions) {
  for (const definition of sharedReadActions({ availability: "bridge" })) actions.register(definition);
}
