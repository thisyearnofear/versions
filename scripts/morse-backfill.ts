// Backfill/drain Morse evidence rows for existing listings and paid slots.
// Safe to re-run: queue rows are unique per entity+collection.

import { createMorseAdapter } from '../src/adapters/morse';
import { createMorseService } from '../src/services/morse';

async function main() {
  const service = createMorseService({
    adapter: createMorseAdapter({
      network: process.env.MORSE_NETWORK,
      privateKey: process.env.MORSE_PUBLISHER_PRIVATE_KEY,
      publicationId: process.env.MORSE_PUBLICATION_ID,
      publisherCapId: process.env.MORSE_PUBLISHER_CAP_ID,
      epochs: process.env.MORSE_EPOCHS ? Number(process.env.MORSE_EPOCHS) : undefined,
    }),
  });
  const queued = await service.enqueueExistingArtifacts();
  const report = await service.publishPending({ limit: 100, includeFailed: process.argv.includes('--retry-failed') });
  console.log(JSON.stringify({ mock: service.mock, network: service.network, queued, report }, null, 2));
}

main().catch((err) => {
  console.error('Morse backfill failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
