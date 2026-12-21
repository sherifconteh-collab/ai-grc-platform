'use strict';

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn() }));
jest.mock('../../src/services/webhookService', () => ({}));
jest.mock('../../src/services/scheduledReportService', () => ({ generateReportFile: jest.fn() }));
jest.mock('../../src/services/emailService', () => ({ sendReportEmail: jest.fn() }));
jest.mock('../../src/services/reportRecipientPolicy', () => ({ validateRecipients: jest.fn() }));
jest.mock('../../src/utils/logger', () => ({ log: jest.fn(), serializeError: jest.fn((e) => String(e)) }));
jest.mock('../../src/services/baselineScope', () => ({ BASELINE_SCOPE_PREDICATE: '' }));
jest.mock('../../src/services/complianceMetrics', () => ({ complianceAggregateSql: () => ({ percentage: '0' }) }));

const pool = require('../../src/config/database');
const { generateReportFile } = require('../../src/services/scheduledReportService');
const { sendReportEmail } = require('../../src/services/emailService');
const { validateRecipients } = require('../../src/services/reportRecipientPolicy');
const { runScheduledReport } = require('../../src/services/jobService');

const reportRow = (recipients) => ({
  id: 'sr-1',
  organization_id: 'org-1',
  organization_name: 'Acme',
  name: 'Weekly',
  report_type: 'compliance_summary',
  schedule: 'weekly',
  format: 'pdf',
  recipients
});

describe('runScheduledReport recipient policy (#941)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    generateReportFile.mockResolvedValue({ buffer: Buffer.from('x'), filename: 'r.pdf', mimeType: 'application/pdf' });
    sendReportEmail.mockResolvedValue(true);
    pool.query.mockImplementation(async (sql) => {
      if (/FROM scheduled_reports/.test(sql)) return { rows: [reportRow(['a@example.com'])] };
      return { rows: [] };
    });
  });

  it('sends only to the validated recipients', async () => {
    validateRecipients.mockResolvedValue({ allowed: ['a@example.com'], rejected: [] });
    const result = await runScheduledReport({ scheduledReportId: 'sr-1', organizationId: 'org-1' });
    expect(result.delivered).toBe(true);
    expect(result.delivery_error).toBeNull();
    expect(sendReportEmail).toHaveBeenCalledTimes(1);
    expect(sendReportEmail.mock.calls[0][0].recipients).toEqual(['a@example.com']);
  });

  it('refuses the whole delivery when a stored recipient is now disallowed', async () => {
    validateRecipients.mockResolvedValue({
      allowed: ['a@example.com'],
      rejected: [{ email: 'gone@external.example', reason: 'not an organization user and the domain is not allow-listed for external report recipients' }]
    });
    const result = await runScheduledReport({ scheduledReportId: 'sr-1', organizationId: 'org-1' });
    expect(result.delivered).toBe(false);
    expect(result.delivery_error).toMatch(/gone@external\.example/);
    expect(sendReportEmail).not.toHaveBeenCalled();
    expect(generateReportFile).not.toHaveBeenCalled();
    // The run is still recorded so the next cadence is not stuck.
    expect(pool.query.mock.calls.some(([sql]) => /UPDATE scheduled_reports SET last_run_at/.test(sql))).toBe(true);
  });

  it('refuses delivery when the recipient check itself fails', async () => {
    validateRecipients.mockRejectedValue(new Error('Database schema check unavailable'));
    const result = await runScheduledReport({ scheduledReportId: 'sr-1', organizationId: 'org-1' });
    expect(result.delivered).toBe(false);
    expect(result.delivery_error).toMatch(/Database schema check unavailable/);
    expect(sendReportEmail).not.toHaveBeenCalled();
  });
});
