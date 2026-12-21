'use strict';

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
jest.mock('../../src/middleware/auth', () => ({ getRoleFallbackPermissions: () => [] }));
jest.mock('../../src/services/llmService', () => ({
  getOrgDefaultProvider: jest.fn(async () => 'openai'),
  getPlatformDefaultProvider: jest.fn(async () => null),
  resolveApiKey: jest.fn(async () => ({ key: 'synthetic-key', source: 'organization' })),
  getOrgDefaultModel: jest.fn(async () => 'synthetic-model'),
  withAITrackingContext: jest.fn(async (fn) => ({ result: await fn(), tracking: { usedProvider: 'openai', usedModel: 'synthetic-model' } })),
  chat: jest.fn()
}));

const policy = require('../../src/services/monitoringPolicyService');
const worker = require('../../src/services/monitoringReassessmentWorker');
const llm = require('../../src/services/llmService');

const SHA384 = 'a'.repeat(96);
const created = new Date(Date.now() - 60 * 1000).toISOString();
const run = {
  id: 'r1', organization_id: 'org-1', policy_id: 'p1', policy_version: 2,
  evidence_id: 'e1', control_id: 'c1', evidence_digest: SHA384, evidence_size: 10, evidence_created_at: created
};
const inputRow = (overrides = {}) => ({
  enabled: true, version: 2, control_ids: ['c1'], rule_controls: ['c1'], rule_enabled: true, authorized_by: 'u1',
  file_name: 'scan.json', description: 'synthetic', integrity_hash_sha256: SHA384, file_size: '10',
  created_at: created, fresh: true, linked: true, control_code: 'AC-1', title: 'Access policy', current_status: 'not_started',
  ...overrides
});
const db = (row) => ({
  query: jest.fn(async (sql) => {
    if (/FROM users WHERE organization_id/.test(sql)) return { rows: [{ role: 'admin', is_active: true }] };
    if (/FROM monitoring_reassessment_policies p JOIN/.test(sql)) return { rows: row ? [row] : [] };
    return { rows: [] };
  })
});

describe('monitoringPolicyService', () => {
  it('refuses a policy without a rule, controls and freshness window', async () => {
    await expect(policy.savePolicy('org-1', 'u1', { rule_id: 'nope' })).rejects.toMatchObject({ status: 400 });
  });

  it('accepts a SHA-384 evidence digest that still matches the queued run', async () => {
    const input = await policy.inputFor(db(inputRow()), run);
    expect(input.error).toBeUndefined();
    expect(input.control_code).toBe('AC-1');
  });

  it('treats changed evidence as stale', async () => {
    const input = await policy.inputFor(db(inputRow({ integrity_hash_sha256: 'b'.repeat(96) })), run);
    expect(input).toEqual({ error: 'evidence_stale_or_changed' });
  });

  it('treats a disabled policy as revoked', async () => {
    const input = await policy.inputFor(db(inputRow({ enabled: false })), run);
    expect(input).toEqual({ error: 'policy_or_rule_revoked' });
  });
});

describe('monitoringReassessmentWorker.assess', () => {
  const input = inputRow();
  beforeEach(() => jest.clearAllMocks());

  it('turns a provider answer into a suggestion with provenance', async () => {
    llm.chat.mockResolvedValue(JSON.stringify({ should_change: true, suggested_status: 'in_progress', confidence: 0.8, reasoning: 'Needs follow-up.' }));
    await expect(worker.assess('org-1', input)).resolves.toEqual({
      change: true, suggested_status: 'in_progress', confidence: 0.8, reasoning: 'Needs follow-up.', provider: 'openai', model: 'synthetic-model'
    });
  });

  it('refuses to run without an organization key', async () => {
    llm.resolveApiKey.mockResolvedValueOnce({ key: null });
    await expect(worker.assess('org-1', input)).rejects.toMatchObject({ code: 'provider_not_configured' });
  });

  it('fails on malformed provider output instead of inventing an assessment', async () => {
    llm.chat.mockResolvedValue('not json');
    await expect(worker.assess('org-1', input)).rejects.toMatchObject({ code: 'invalid_provider_response' });
  });
});
