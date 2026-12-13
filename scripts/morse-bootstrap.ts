import './load-env';
// One-time Morse publication bootstrap. Writes a publication plus the two
// collections Versions uses, then prints the server env values to store.
// Requires a funded Sui key (gas) and WAL for storage on the target network.

import { bootstrapMorsePublication } from '../src/adapters/morse';

async function main() {
  const privateKey = process.env.MORSE_PUBLISHER_PRIVATE_KEY;
  if (!privateKey) {
    console.error('MORSE_PUBLISHER_PRIVATE_KEY is required (suiprivkey1… key with testnet SUI + WAL).');
    process.exit(1);
  }
  const network = process.env.MORSE_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
  const slug = process.env.MORSE_PUBLICATION_SLUG || 'versions-marketplace';
  const name = process.env.MORSE_PUBLICATION_NAME || 'Versions Marketplace';
  const result = await bootstrapMorsePublication({
    privateKey,
    network,
    name,
    slug,
    collections: ['listings', 'slot-receipts'],
  });
  console.log('Morse publication bootstrapped.');
  console.log(`network=${result.network}`);
  console.log(`publicationDigest=${result.publicationDigest}`);
  console.log('\nStore these server-side env values (never expose the private key publicly):');
  console.log(`MORSE_NETWORK=${result.network}`);
  console.log(`MORSE_PUBLICATION_ID=${result.publicationId}`);
  console.log(`MORSE_PUBLISHER_CAP_ID=${result.publisherCapId}`);
  if (result.ownerCapId) console.log(`# owner cap (keep for administration): ${result.ownerCapId}`);
}

main().catch((err) => {
  console.error('Morse bootstrap failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
