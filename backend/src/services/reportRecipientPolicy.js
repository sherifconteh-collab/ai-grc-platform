'use strict';
// @tier: community
// Scheduled-report recipient policy (#941): a recipient address may receive
// organization data by email only if it belongs to a user of the
// organization, or its domain is on the organization's allow-list. The
// allow-list is the organization_settings key `allowed_external_report_domains`
// (a JSON array of domains, not encrypted); no row means an empty allow-list,
// i.e. org users only. Fail closed throughout: an unreadable setting behaves
// as empty, and an unreadable org-user list throws instead of guessing.

const { hashForLookup } = require('../utils/encrypt');
const { hasPublicColumn } = require('../utils/schema');

const ALLOWED_EXTERNAL_REPORT_DOMAINS_KEY = 'allowed_external_report_domains';
const MAX_ALLOWED_DOMAINS = 50;
const MAX_DOMAIN_LENGTH = 253;

const MAX_EMAIL_LENGTH = 254;

// Shape check for one address: local@domain.tld with no whitespace and a
// single '@'. Written as string scans rather than a regex so a crafted value
// cannot cause super-linear backtracking (CodeQL js/polynomial-redos).
function isEmailShape(email) {
  if (typeof email !== 'string' || email.length === 0 || email.length > MAX_EMAIL_LENGTH) return false;
  if (/\s/.test(email)) return false;
  const at = email.indexOf('@');
  if (at <= 0 || at !== email.lastIndexOf('@')) return false;
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
}
// A bare DNS domain: dot-separated labels of letters/digits/hyphens, never
// starting or ending a label with a hyphen; no scheme, port, path or '@'.
const DOMAIN_RE = /^(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : null;
}

function emailDomain(email) {
  const at = email.lastIndexOf('@');
  return at > 0 ? email.slice(at + 1).toLowerCase() : null;
}

function normalizeDomain(value) {
  if (typeof value !== 'string') return null;
  let domain = value.trim().toLowerCase();
  if (domain.endsWith('.')) domain = domain.slice(0, -1);
  return domain || null;
}

function isValidDomain(value) {
  const domain = normalizeDomain(value);
  return Boolean(domain) && domain.length <= MAX_DOMAIN_LENGTH && DOMAIN_RE.test(domain);
}

// Parse a stored setting value into a clean array of domains. Anything
// unparseable is treated as an empty allow-list: a corrupt setting can
// never open the gate.
function parseAllowedDomains(raw) {
  if (raw === null || raw === undefined || raw === '') return [];
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const domains = [];
  for (const entry of parsed) {
    const domain = normalizeDomain(entry);
    if (domain && isValidDomain(domain) && !domains.includes(domain)) {
      domains.push(domain);
    }
    if (domains.length >= MAX_ALLOWED_DOMAINS) break;
  }
  return domains;
}

async function getAllowedExternalReportDomains(pool, organizationId) {
  try {
    const result = await pool.query(
      `SELECT setting_value FROM organization_settings
        WHERE organization_id = $1 AND setting_key = $2 LIMIT 1`,
      [organizationId, ALLOWED_EXTERNAL_REPORT_DOMAINS_KEY]
    );
    if (result.rows.length === 0) return [];
    return parseAllowedDomains(result.rows[0].setting_value);
  } catch (err) {
    // Fail closed: an unreadable setting behaves as an empty allow-list.
    return [];
  }
}

// Org users store email in two forms (see routes/users.js): plaintext in
// `users.email`, or — where the email_hash column exists — AES-encrypted in
// `users.email` with an HMAC lookup hash in `users.email_hash`. Match both,
// including legacy plaintext rows (email_hash IS NULL) on hashed deployments.
async function getOrgUserEmails(pool, organizationId, candidateEmails) {
  if (await hasPublicColumn('users', 'email_hash')) {
    const hashes = candidateEmails.map((email) => hashForLookup(email));
    const hashed = await pool.query(
      'SELECT email_hash FROM users WHERE organization_id = $1 AND email_hash = ANY($2)',
      [organizationId, hashes]
    );
    const matchedHashes = new Set(hashed.rows.map((row) => row.email_hash));
    const legacy = await pool.query(
      `SELECT LOWER(email) AS email FROM users
        WHERE organization_id = $1 AND email_hash IS NULL AND LOWER(email) = ANY($2)`,
      [organizationId, candidateEmails]
    );
    const matchedPlain = new Set(legacy.rows.map((row) => row.email).filter(Boolean));
    return new Set(candidateEmails.filter(
      (email, index) => matchedHashes.has(hashes[index]) || matchedPlain.has(email)
    ));
  }
  const result = await pool.query(
    'SELECT LOWER(email) AS email FROM users WHERE organization_id = $1 AND LOWER(email) = ANY($2)',
    [organizationId, candidateEmails]
  );
  return new Set(result.rows.map((row) => row.email).filter(Boolean));
}

// Recipient entries are strings or { email } objects (the shape
// emailService.sendReportEmail already accepts).
function extractRecipientEmail(entry) {
  if (typeof entry === 'string') return normalizeEmail(entry);
  if (entry && typeof entry.email === 'string') return normalizeEmail(entry.email);
  return null;
}

// Validate a recipient list for one organization. Returns the normalized
// addresses that may receive the report plus every rejected address with
// its reason. Throws when the org-user list cannot be read: refusing the
// write/send is safer than delivering on a guessed membership list.
async function validateRecipients(pool, organizationId, recipients) {
  if (!Array.isArray(recipients)) {
    return {
      allowed: [],
      rejected: [{ email: null, reason: 'recipients must be an array of email addresses' }]
    };
  }
  const allowedDomains = await getAllowedExternalReportDomains(pool, organizationId);
  const candidates = [];
  for (const entry of recipients) {
    const email = extractRecipientEmail(entry);
    if (email && isEmailShape(email) && !candidates.includes(email)) candidates.push(email);
  }
  const orgEmails = candidates.length > 0
    ? await getOrgUserEmails(pool, organizationId, candidates)
    : new Set();
  const allowed = [];
  const rejected = [];
  for (const entry of recipients) {
    const email = extractRecipientEmail(entry);
    if (!email || !isEmailShape(email)) {
      rejected.push({
        email: typeof entry === 'string' ? entry : null,
        reason: 'not a valid email address'
      });
      continue;
    }
    if (orgEmails.has(email)) {
      if (!allowed.includes(email)) allowed.push(email);
      continue;
    }
    const domain = emailDomain(email);
    if (domain && allowedDomains.includes(domain)) {
      if (!allowed.includes(email)) allowed.push(email);
      continue;
    }
    rejected.push({
      email,
      reason: 'not an organization user and the domain is not allow-listed for external report recipients'
    });
  }
  return { allowed, rejected };
}

module.exports = {
  ALLOWED_EXTERNAL_REPORT_DOMAINS_KEY,
  MAX_ALLOWED_DOMAINS,
  normalizeEmail,
  emailDomain,
  normalizeDomain,
  isValidDomain,
  parseAllowedDomains,
  getAllowedExternalReportDomains,
  validateRecipients
};
