// MODULAR: founding-pilot intake. Public applicants are CRM evidence only —
// this service never creates listings, channels, usage, or payments. It stores
// who raised a hand, which cohort they belong to, and when they consented to
// pilot follow-up.

import { randomUUID } from 'crypto';
import { and, eq, gte } from 'drizzle-orm';
import { db } from '../lib/db';
import { pilotApplications as pilotApplicationsTable } from '../lib/schema';
import type { PilotApplicationRole, PilotApplicationStatus } from '../lib/types';

export interface PilotApplicationRecord {
  id: string;
  role: PilotApplicationRole;
  name: string;
  email: string;
  organization: string | null;
  link: string | null;
  niche: string | null;
  message: string | null;
  source: string;
  status: PilotApplicationStatus;
  consent_at: string;
  created_at: string;
  updated_at: string;
}

export interface CreatePilotApplicationInput {
  role: PilotApplicationRole;
  name: string;
  email: string;
  organization?: string | null;
  link?: string | null;
  niche?: string | null;
  message?: string | null;
  source?: string | null;
  /** Honeypot value; any non-empty value is suppressed without a DB write. */
  website?: string | null;
}

export type PilotApplicationResult = {
  ok: true;
  application: PilotApplicationRecord | null;
  alreadySubmitted: boolean;
  suppressed: boolean;
};

export interface PilotApplicationsService {
  create(input: CreatePilotApplicationInput): Promise<PilotApplicationResult>;
}

type PilotApplicationRow = typeof pilotApplicationsTable.$inferSelect;

function toIso(value: Date | null | undefined): string {
  return (value ?? new Date(0)).toISOString();
}

function toRecord(row: PilotApplicationRow): PilotApplicationRecord {
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    email: row.email,
    organization: row.organization,
    link: row.link,
    niche: row.niche,
    message: row.message,
    source: row.source,
    status: row.status,
    consent_at: toIso(row.consentAt),
    created_at: toIso(row.createdAt),
    updated_at: toIso(row.updatedAt),
  };
}

const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function createPilotApplicationsService(): PilotApplicationsService {
  return {
    async create(input) {
      if (input.website?.trim()) {
        return { ok: true, application: null, alreadySubmitted: false, suppressed: true };
      }

      const now = new Date();
      const email = input.email.trim().toLowerCase();
      const since = new Date(now.getTime() - DEDUPE_WINDOW_MS);
      const [existing] = await db
        .select()
        .from(pilotApplicationsTable)
        .where(and(
          eq(pilotApplicationsTable.email, email),
          eq(pilotApplicationsTable.role, input.role),
          gte(pilotApplicationsTable.createdAt, since),
        ))
        .limit(1);
      if (existing) {
        return { ok: true, application: toRecord(existing), alreadySubmitted: true, suppressed: false };
      }

      const [row] = await db
        .insert(pilotApplicationsTable)
        .values({
          id: randomUUID(),
          role: input.role,
          name: input.name.trim(),
          email,
          organization: input.organization?.trim() || null,
          link: input.link?.trim() || null,
          niche: input.niche?.trim() || null,
          message: input.message?.trim() || null,
          source: input.source?.trim() || 'pilot_page',
          status: 'new',
          consentAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return { ok: true, application: toRecord(row), alreadySubmitted: false, suppressed: false };
    },
  };
}
