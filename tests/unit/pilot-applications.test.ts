// MODULAR: founding-pilot intake tests. The table is CRM evidence, so the
// important contracts are normalization, consent timestamping, honeypot
// suppression, and short-window dedupe — not marketplace side effects.

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

const { getTestDb: _getTestDb, initTestDb: _initTestDb, resetTestDb: _resetTestDb } = await import('../helpers/db');
const { vi: _vi } = await import('vitest');
_vi.mock('@/lib/db', () => ({
  get db() { return _getTestDb(); },
}));

const { createPilotApplicationsService } = await import('../../src/services/pilot-applications');
const { pilotApplications } = await import('../../src/lib/schema');
const { PilotApplicationSchema } = await import('../../src/lib/validation');

beforeAll(async () => {
  await _initTestDb();
});

beforeEach(async () => {
  await _resetTestDb();
});

const baseInput = {
  role: 'supplier' as const,
  name: 'Ada Lovelace',
  email: 'ADA@example.com',
  organization: 'Analytical Engines',
  link: 'https://example.com/catalog',
  niche: 'lo-fi study',
  message: 'I have three instrumentals ready to list.',
};

describe('pilot application validation', () => {
  it('requires explicit contact consent', () => {
    const parsed = PilotApplicationSchema.safeParse({ ...baseInput, consent: false });
    expect(parsed.success).toBe(false);
  });

  it('rejects unexpected fields instead of widening the public form silently', () => {
    const parsed = PilotApplicationSchema.safeParse({ ...baseInput, consent: true, wallet: '0x123' });
    expect(parsed.success).toBe(false);
  });
});

describe('pilot application service', () => {
  it('stores a normalized applicant with source and consent timestamp', async () => {
    const svc = createPilotApplicationsService();
    const result = await svc.create({ ...baseInput, website: null });
    expect(result.ok).toBe(true);
    if (!result.ok || !result.application) throw new Error('expected application');
    expect(result.application.email).toBe('ada@example.com');
    expect(result.application.role).toBe('supplier');
    expect(result.application.source).toBe('pilot_page');
    expect(result.application.status).toBe('new');
    expect(result.application.consent_at).toBeTruthy();
  });

  it('dedupes the same role and email inside 24 hours', async () => {
    const svc = createPilotApplicationsService();
    const first = await svc.create({ ...baseInput, website: null });
    const second = await svc.create({ ...baseInput, message: 'Updated note', website: null });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) throw new Error('expected results');
    expect(second.alreadySubmitted).toBe(true);
    expect(second.application?.id).toBe(first.application?.id);
    const rows = await _getTestDb().select().from(pilotApplications);
    expect(rows).toHaveLength(1);
  });

  it('allows the same email to join a different cohort', async () => {
    const svc = createPilotApplicationsService();
    await svc.create({ ...baseInput, website: null });
    const channel = await svc.create({ ...baseInput, role: 'channel', website: null });
    expect(channel.ok).toBe(true);
    if (!channel.ok) throw new Error('expected result');
    expect(channel.alreadySubmitted).toBe(false);
    const rows = await _getTestDb().select().from(pilotApplications);
    expect(rows).toHaveLength(2);
  });

  it('suppresses honeypot submissions without writing a row', async () => {
    const svc = createPilotApplicationsService();
    const result = await svc.create({ ...baseInput, website: 'https://spam.example' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected result');
    expect(result.suppressed).toBe(true);
    expect(result.application).toBeNull();
    const rows = await _getTestDb().select().from(pilotApplications);
    expect(rows).toHaveLength(0);
  });
});
