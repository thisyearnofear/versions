// The verifier exposes the same public reads on its own page and through its
// action bridge. It has no visitor-local state and no write actions.

import { sharedReadActions } from "./shared-actions.js";

export function registerActions(actions) {
  for (const definition of sharedReadActions()) actions.register(definition);
}
