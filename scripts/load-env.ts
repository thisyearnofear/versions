// Side-effect module: loads .env.local then .env before any src/ module
// initializes. Import this FIRST in scripts — plain `source .env` in bash
// truncates values containing '&' (Neon URLs), which is how DATABASE_URL
// went missing on the VPS during the mainnet run.
import { config as dotenvConfig } from 'dotenv';
dotenvConfig({ path: '.env.local' });
dotenvConfig();
