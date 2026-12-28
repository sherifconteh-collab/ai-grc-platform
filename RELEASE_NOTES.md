# Release Notes

> ControlWeave is fully open source. Every feature is available in this build —
> there are no tier-gated or premium-only capabilities.

---

## [Unreleased]

> Changes staged but not yet released to production.

### Security
- chore(backend)(deps): Bump the npm-backend-monthly group across 1 directory with 7 updates ([#498](https://github.com/sherifconteh-collab/ai-grc-platform/pull/498)) — @dependabot[bot]
- chore(frontend)(deps): Bump the npm-frontend-monthly group across 1 directory with 2 updates ([#497](https://github.com/sherifconteh-collab/ai-grc-platform/pull/497)) — @dependabot[bot]

- Webhook signing secrets are now encrypted at rest. Existing plaintext rows keep working; after all server instances are upgraded, encrypt them with `npm run backfill:webhook-secrets` (preview with `-- --dry-run`) using the server's `ENCRYPTION_KEY`. Rolling back to an earlier version after encryption would sign deliveries with the wrong value.

### Changed
- fix(security): encrypt webhook signing secrets at rest ([#496](https://github.com/sherifconteh-collab/ai-grc-platform/pull/496)) — @sherifconteh-collab

- chore(deps): update backend, frontend and desktop dependencies ([#472](https://github.com/sherifconteh-collab/ai-grc-platform/pull/472)) — @sherifconteh-collab

## [2026.11.0] — 2026-11-30

### Changed
- fix(core): port ControlWeaver community-tier security and correctness fixes ([#448](https://github.com/sherifconteh-collab/ai-grc-platform/pull/448)) — @sherifconteh-collab

- chore(deps): clear npm audit findings in backend, frontend and electron ([#449](https://github.com/sherifconteh-collab/ai-grc-platform/pull/449)) — @sherifconteh-collab

## [2026.10.3] — 2026-10-26

### Changed
- chore(ci): Bump the github-actions-monthly group with 3 updates ([#435](https://github.com/sherifconteh-collab/ai-grc-platform/pull/435)) — @dependabot[bot]
- fix(deps): clear body-parser, multer, fast-uri, ip-address, zod and undici advisories ([#425](https://github.com/sherifconteh-collab/ai-grc-platform/pull/425)) — @sherifconteh-collab
- chore(deps): group Dependabot updates into one monthly PR per ecosystem ([#426](https://github.com/sherifconteh-collab/ai-grc-platform/pull/426)) — @sherifconteh-collab
- **Desktop: backups apply only in On this computer only mode.** A desktop connected to an organization's server keeps no data and makes no backups; the server's backups (`BACKUP_ENABLED=true`) cover it. ([#393](https://github.com/sherifconteh-collab/ai-grc-platform/pull/393))
- security(notifications): restrict notification links to in-app paths ([#417](https://github.com/sherifconteh-collab/ai-grc-platform/pull/417)) — @sherifconteh-collab
- security(rbac): stop users.manage holders from reaching admin ([#413](https://github.com/sherifconteh-collab/ai-grc-platform/pull/413)) — @sherifconteh-collab
- security(tenancy): reject ids from another organization on write paths ([#415](https://github.com/sherifconteh-collab/ai-grc-platform/pull/415)) — @sherifconteh-collab
- security(netguard): block IPv4-mapped and embedded IPv6 literals ([#412](https://github.com/sherifconteh-collab/ai-grc-platform/pull/412)) — @sherifconteh-collab
- security(auth): reject refresh tokens used as access tokens ([#414](https://github.com/sherifconteh-collab/ai-grc-platform/pull/414)) — @sherifconteh-collab
- security(auth): lock the account after repeated wrong authenticator codes ([#411](https://github.com/sherifconteh-collab/ai-grc-platform/pull/411)) — @sherifconteh-collab
- security(privacy): scope copilot history and cached AI answers to the user ([#418](https://github.com/sherifconteh-collab/ai-grc-platform/pull/418)) — @sherifconteh-collab
- fix(policies): let GET /policies/uploads reach its handler instead of the :id route ([#408](https://github.com/sherifconteh-collab/ai-grc-platform/pull/408)) — @sherifconteh-collab
- chore(deps): weekly dependency batch 2026-10-19 ([#401](https://github.com/sherifconteh-collab/ai-grc-platform/pull/401)) — @sherifconteh-collab

- test(api): cover passkey and pending-evidence routes ([#403](https://github.com/sherifconteh-collab/ai-grc-platform/pull/403)) — @sherifconteh-collab

### Documentation

- docs(setup): correct Node and PostgreSQL floors in the setup guides ([#404](https://github.com/sherifconteh-collab/ai-grc-platform/pull/404)) — @sherifconteh-collab

### Security
- chore(desktop)(deps): Bump the npm-electron-monthly group in /electron with 3 updates ([#437](https://github.com/sherifconteh-collab/ai-grc-platform/pull/437)) — @dependabot[bot]
- chore(backend)(deps): Bump the npm-backend-monthly group across 1 directory with 4 updates ([#438](https://github.com/sherifconteh-collab/ai-grc-platform/pull/438)) — @dependabot[bot]
- chore(frontend)(deps): Bump lucide-react from 1.60.0 to 1.61.0 in /frontend in the npm-frontend-monthly group across 1 directory ([#436](https://github.com/sherifconteh-collab/ai-grc-platform/pull/436)) — @dependabot[bot]
- security(privacy): key the copilot conversation and cached AI answers by user instead of organization, and remove them when the session is cleared on logout (port of ControlWeaver-Pro#933) — @sherifconteh-collab

- security(desktop): lock an exported backup to the current Windows user ([#410](https://github.com/sherifconteh-collab/ai-grc-platform/pull/410)) — @sherifconteh-collab

- security(health): drop memory, uptime and platform ids from the public /health ([#409](https://github.com/sherifconteh-collab/ai-grc-platform/pull/409)) — @sherifconteh-collab

## [2026.10.2] — 2026-10-19

### Added

- **Desktop: connect to your organization's server.** The first launch asks whether ControlWeave runs on this computer only or connects to a company ControlWeave server, where each person signs in with their own account and the server's administrators manage access. Server addresses must be HTTPS and are checked before use; IT can preset one with `--server=<url>` or `CONTROLWEAVE_SERVER_URL`, which fixes the app to that server. Otherwise, switch from the **File** menu. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- **Desktop: backups.** A backup is made on every quit (one per day, last 7 kept), plus **File → Back Up Now**, **Export Latest Backup** and **Restore from Backup**. A restore keeps the data it replaces in `backups/pre-restore-*`. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- **Invite-only registration.** `REGISTRATION_MODE=invite_only` closes self-sign-up for company servers; people join only when an administrator invites or creates them. The default stays `open`. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- **`GET /ready`** for load balancers and failover monitors: 503 when the database is unreachable or read-only, or a required Redis is down. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- **Rebuilt desktop launcher.** A startup window shows each step and names the one that failed, with logs and a copyable report. Installed apps are booted end to end in CI on Windows, macOS and Linux before release. ([#380](https://github.com/sherifconteh-collab/ai-grc-platform/pull/380))

### Fixed

- Server backups never ran: `scripts/db-backup.js` was missing, so every scheduled and manual backup failed. The Platform Admin → Backups page also failed to load. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- With several backend servers, reminders, retention and nightly backups ran once per server. Each run is now claimed in the database, so one server runs it. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- SMTP settings saved through one server now reach the others within 5 minutes. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- Desktop: restoring a backup on Windows failed when the app ran as administrator. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))
- Desktop: fresh installs could fail migrations, uploads were written into the install folder, live updates were not proxied, and a crashed session could leave servers holding port 3001. ([#380](https://github.com/sherifconteh-collab/ai-grc-platform/pull/380))
- Release workflow: a manual run with no version published the macOS and Linux installers to a release and tag named `main`. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))

### Security

- Backup output no longer contains the database password from `DATABASE_URL`; it was stored in `backup_logs`. ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381))

### Upgrade notes

- Run `npm run migrate` for migration 165 (`scheduler_leases`). Until it is applied, background jobs run as before.
- Behind a load balancer: route health checks to `/ready` (not `/health`), set `REDIS_URL` with `REDIS_REQUIRED=true`, and mount one shared uploads volume on every server. See `docs/SELF_HOSTED_INSTALL.md`, "Load balancer and disaster recovery".
- `@sentry/node` stays on 10.x: every 11.x release adds a dependency under the Functional Source License, which the licence check does not allow (Dependabot PR #371 closed).

### Changed
- docs(release): release notes and README for #380/#381; keep @sentry/node on 10.x ([#382](https://github.com/sherifconteh-collab/ai-grc-platform/pull/382)) — @sherifconteh-collab
- feat(desktop): backups with restore, team server mode, load-balancer-safe backend ([#381](https://github.com/sherifconteh-collab/ai-grc-platform/pull/381)) — @sherifconteh-collab
- refactor(desktop): rebuild the desktop launcher and boot it for real in CI ([#380](https://github.com/sherifconteh-collab/ai-grc-platform/pull/380)) — @sherifconteh-collab
- chore(deps): bump stripe to 23.0.0 and js-yaml to 5.4.3 in backend ([#379](https://github.com/sherifconteh-collab/ai-grc-platform/pull/379)) — @sherifconteh-collab
- ci(release): retry the Windows installer build on transient failures ([#378](https://github.com/sherifconteh-collab/ai-grc-platform/pull/378)) — @sherifconteh-collab
- docs(ui): sync platform counts and Node floor, render help articles with MarkdownContent ([#377](https://github.com/sherifconteh-collab/ai-grc-platform/pull/377)) — @sherifconteh-collab
- security(auth): closed service account scopes, reject suspended accounts, sanitize vendor prompt labels ([#376](https://github.com/sherifconteh-collab/ai-grc-platform/pull/376)) — @sherifconteh-collab
- fix(api): put legacy /api mounts behind the API rate limiter ([#375](https://github.com/sherifconteh-collab/ai-grc-platform/pull/375)) — @sherifconteh-collab
- chore(deps): drop unused ioredis, follow hono in overrides, fix Node step names ([#374](https://github.com/sherifconteh-collab/ai-grc-platform/pull/374)) — @sherifconteh-collab
- security(evidence): scope evidence unlink to the caller organization ([#373](https://github.com/sherifconteh-collab/ai-grc-platform/pull/373)) — @sherifconteh-collab
- fix(ai): retry and fall back on provider HTTP status, not message text ([#364](https://github.com/sherifconteh-collab/ai-grc-platform/pull/364)) — @sherifconteh-collab
- fix(ai): omit temperature for Claude 4.7+ models and refresh stale model IDs ([#363](https://github.com/sherifconteh-collab/ai-grc-platform/pull/363)) — @sherifconteh-collab

- chore(deps): weekly dependency batch 2026-10-12 ([#361](https://github.com/sherifconteh-collab/ai-grc-platform/pull/361)) — @sherifconteh-collab

### Security

- security(auth): enforce scope and revocation for service account tokens ([#362](https://github.com/sherifconteh-collab/ai-grc-platform/pull/362)) — @sherifconteh-collab

## [2026.10.1] — 2026-10-12

### Changed
- chore(deps): bump dotenv to 18 and ioredis to 6 ([#353](https://github.com/sherifconteh-collab/ai-grc-platform/pull/353)) — @sherifconteh-collab
- chore(deps): weekly dependency batch 2026-10-05 ([#352](https://github.com/sherifconteh-collab/ai-grc-platform/pull/352)) — @sherifconteh-collab
- security(deps): make js-yaml override follow the direct dependency, raise electron floor to 4.3.2 ([#354](https://github.com/sherifconteh-collab/ai-grc-platform/pull/354)) — @sherifconteh-collab
- security(auth): bind service account tokens to an owner in the caller's organization ([#355](https://github.com/sherifconteh-collab/ai-grc-platform/pull/355)) — @sherifconteh-collab
- feat(policies): port the Policies UI and acknowledgments endpoint ([#360](https://github.com/sherifconteh-collab/ai-grc-platform/pull/360)) — @sherifconteh-collab
- feat(stig): port Oracle DB 19c, Oracle Linux 9 and sunset WebLogic 12c STIGs ([#349](https://github.com/sherifconteh-collab/ai-grc-platform/pull/349)) — @sherifconteh-collab
- feat(financial-audit): port financial audit readiness from ControlWeaver-Pro ([#348](https://github.com/sherifconteh-collab/ai-grc-platform/pull/348)) — @sherifconteh-collab

- feat(stig): import DISA STIG XCCDF benchmarks crosswalked to 800-53 via CCIs (port of Pro #864) ([#347](https://github.com/sherifconteh-collab/ai-grc-platform/pull/347)) — @sherifconteh-collab

## [2026.10.0] — 2026-10-05

### Changed
- feat(frameworks): seed FedRAMP Rev 5 baselines and the full SP 800-171 Rev 3 set (port of Pro #851) ([#341](https://github.com/sherifconteh-collab/ai-grc-platform/pull/341)) — @sherifconteh-collab
- chore(deps): weekly dependency batch 2026-10-04 ([#340](https://github.com/sherifconteh-collab/ai-grc-platform/pull/340)) — @sherifconteh-collab
- security(deps): fix critical Next.js RCE and 3 high-severity CVEs ([#339](https://github.com/sherifconteh-collab/ai-grc-platform/pull/339)) — @sherifconteh-collab
- fix(release): document unsigned Windows build, make no-cert path deterministic ([#336](https://github.com/sherifconteh-collab/ai-grc-platform/pull/336)) — @sherifconteh-collab

- fix(security): send real dual HMAC signatures on outbound webhooks ([#335](https://github.com/sherifconteh-collab/ai-grc-platform/pull/335)) — @sherifconteh-collab

## [2026.9.0] — 2026-09-28

### Documentation
- **README refresh.** The "Current Status" header was still pinned to v4.4.0 while the shipped
  version had moved to v4.9.0; it now names the current version and points to this file for the
  full versioned history instead of re-describing every release inline. Added an "editions" note
  up top cross-linking `ControlWeaver-Pro` (the sibling commercial product built on the same
  core) and its `FEATURE_GATES.md` — the authoritative policy for what stays free here versus
  what's exclusive to the paid edition. No functional change; this repo's actual behavior (no
  tier gating, every feature free) is unchanged and was already accurately described elsewhere
  in the README.

### Changed
- feat(release): switch to calendar versioning and automate release cutting ([#333](https://github.com/sherifconteh-collab/ai-grc-platform/pull/333)) — @sherifconteh-collab
- docs(architecture-lifecycle): PR-review cross-reference to ControlWeaver-Pro's report ([#332](https://github.com/sherifconteh-collab/ai-grc-platform/pull/332)) — @sherifconteh-collab
- docs: note the new architecture lifecycle tracking Routine ([#321](https://github.com/sherifconteh-collab/ai-grc-platform/pull/321)) — @sherifconteh-collab
- chore(deps): bump Node.js baseline to 24 across CI and backend engines ([#320](https://github.com/sherifconteh-collab/ai-grc-platform/pull/320)) — @sherifconteh-collab
- docs(readme): correct stale counts and add a mermaid architecture diagram ([#318](https://github.com/sherifconteh-collab/ai-grc-platform/pull/318)) — @sherifconteh-collab
- chore(backend)(deps): bump @simplewebauthn/server from 13.3.2 to 14.0.2 in /backend ([#311](https://github.com/sherifconteh-collab/ai-grc-platform/pull/311)) — @dependabot[bot]
- chore(frontend)(deps): bump @simplewebauthn/browser from 13.3.0 to 14.0.0 in /frontend ([#308](https://github.com/sherifconteh-collab/ai-grc-platform/pull/308)) — @dependabot[bot]
- fix(search): add express-rate-limit import so CodeQL recognizes coverage ([#319](https://github.com/sherifconteh-collab/ai-grc-platform/pull/319)) — @sherifconteh-collab
- chore(frontend)(deps): bump react-dom and @types/react-dom in /frontend ([#310](https://github.com/sherifconteh-collab/ai-grc-platform/pull/310)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump @playwright/test from 1.62.1 to 1.63.0 in /frontend ([#313](https://github.com/sherifconteh-collab/ai-grc-platform/pull/313)) — @dependabot[bot]
- chore(backend)(deps-dev): bump eslint from 10.4.0 to 10.10.0 in /backend ([#309](https://github.com/sherifconteh-collab/ai-grc-platform/pull/309)) — @dependabot[bot]
- chore(backend)(deps): bump pg from 8.22.0 to 8.23.0 in /backend ([#307](https://github.com/sherifconteh-collab/ai-grc-platform/pull/307)) — @dependabot[bot]
- feat(ui): My Work home, Ctrl+K search, + New, and links that land on their screen ([#316](https://github.com/sherifconteh-collab/ai-grc-platform/pull/316)) — @sherifconteh-collab
- docs: refresh README status header, cross-link ControlWeaver-Pro's editions and feature gates ([#317](https://github.com/sherifconteh-collab/ai-grc-platform/pull/317)) — @sherifconteh-collab
- security: port production-readiness auth hardening and integrity fixes ([#315](https://github.com/sherifconteh-collab/ai-grc-platform/pull/315)) — @sherifconteh-collab
- fix(security): explicit JWT algorithm allow-list on WebSocket auth ([#301](https://github.com/sherifconteh-collab/ai-grc-platform/pull/301)) — @sherifconteh-collab
- chore(frontend)(deps): bump lucide-react from 1.24.0 to 1.31.0 in /frontend ([#279](https://github.com/sherifconteh-collab/ai-grc-platform/pull/279)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump eslint from 10.8.1 to 10.10.0 in /frontend ([#295](https://github.com/sherifconteh-collab/ai-grc-platform/pull/295)) — @dependabot[bot]
- chore(deps-dev): bump fast-uri from 3.1.5 to 3.1.7 in /electron in the npm_and_yarn group across 1 directory ([#298](https://github.com/sherifconteh-collab/ai-grc-platform/pull/298)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump eslint-config-next from 16.2.12 to 16.3.3 in /frontend ([#297](https://github.com/sherifconteh-collab/ai-grc-platform/pull/297)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump browserslist from 4.28.6 to 4.28.9 in /frontend in the npm_and_yarn group across 1 directory ([#300](https://github.com/sherifconteh-collab/ai-grc-platform/pull/300)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump @types/node from 26.2.0 to 26.4.0 in /frontend ([#296](https://github.com/sherifconteh-collab/ai-grc-platform/pull/296)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump @types/react-dom from 19.2.3 to 19.2.5 in /frontend ([#294](https://github.com/sherifconteh-collab/ai-grc-platform/pull/294)) — @dependabot[bot]
- chore(backend)(deps): bump openai from 6.38.0 to 7.5.0 in /backend ([#293](https://github.com/sherifconteh-collab/ai-grc-platform/pull/293)) — @dependabot[bot]
- chore(backend)(deps-dev): bump eslint-plugin-security from 4.0.0 to 4.0.1 in /backend ([#292](https://github.com/sherifconteh-collab/ai-grc-platform/pull/292)) — @dependabot[bot]
- fix(ci): ensure target-arch embedded-postgres binaries for macOS DMG builds ([#287](https://github.com/sherifconteh-collab/ai-grc-platform/pull/287)) — @sherifconteh-collab
- chore(backend)(deps-dev): bump globals from 17.6.0 to 17.11.0 in /backend ([#284](https://github.com/sherifconteh-collab/ai-grc-platform/pull/284)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump @types/node from 26.1.2 to 26.2.0 in /frontend ([#277](https://github.com/sherifconteh-collab/ai-grc-platform/pull/277)) — @dependabot[bot]
- chore(frontend)(deps): bump next from 16.2.12 to 16.3.1 in /frontend ([#286](https://github.com/sherifconteh-collab/ai-grc-platform/pull/286)) — @dependabot[bot]
- chore(backend)(deps): bump axios from 1.18.1 to 1.19.0 in /backend ([#282](https://github.com/sherifconteh-collab/ai-grc-platform/pull/282)) — @dependabot[bot]

- chore(backend)(deps): bump @simplewebauthn/server from 13.3.1 to 13.3.2 in /backend ([#285](https://github.com/sherifconteh-collab/ai-grc-platform/pull/285)) — @dependabot[bot]

## [4.9.0] — 2026-08-11

### Added
- feat(catalog): port CMMC and PCI catalogs, fix dead family breakdown ([#276](https://github.com/sherifconteh-collab/ai-grc-platform/pull/276)) — @sherifconteh-collab
- feat(catalog): crosswalk and assessment coverage for 800-53 enhancements ([#275](https://github.com/sherifconteh-collab/ai-grc-platform/pull/275)) — @sherifconteh-collab
- feat(catalog): import 714 NIST 800-53 enhancements with baseline membership ([#274](https://github.com/sherifconteh-collab/ai-grc-platform/pull/274)) — @sherifconteh-collab
- **Risk register, incidents, obligations, objectives, indicators, and departments** (migrations `139`–`143`): the README claimed a "unified risk register" and documented `risks` / `risk_treatments` tables that did not exist. What existed was `risk_scores` (migration `057`), a single computed 0-100 posture number per organization — a metric, not a register. Six modules now close that gap, modeled on the standards rather than invented:
  - `departments` (hierarchical business units) and `business_objectives` (COSO's four categories), the organizational spine every other register hangs off. ISO 31000 defines risk as the effect of uncertainty *on objectives*; without recorded objectives a register is a list of bad things with nothing to be bad for.
  - `risks` / `risk_treatments` / `risk_reviews` plus control, asset and objective link tables (ISO 31000 / ISO 27005 / NIST SP 800-30). Inherent **and** residual assessment as likelihood x impact on 1–5 scales, with the product a stored generated column so 5x5 heat-map queries cannot drift from their inputs. Acceptance is a named decision with a rationale and an optional expiry — a lapsed acceptance is surfaced as such rather than left reading "accepted". Reviews snapshot the assessment as it stood, so history survives later edits.
  - `incidents` / `incident_timeline` plus risk, control and asset link tables (NIST SP 800-61r2). Per-phase timestamps rather than a status history, because the intervals *are* the metrics — dwell time, time to contain, time to resolve. Transitions are validated against an explicit graph: an incident cannot be eradicated before it is contained. Breach notification is first class, with the GDPR Art. 33 style clock tracked and overdue reported as how far past, not a generic flag.
  - `compliance_obligations` / `obligation_attestations` / `obligation_control_links`: what the organization is bound to, by whom, by when. Distinct from controls because obligations have a source with authority and they expire. Recurring due dates advance from the *due date*, never from the attestation date, so a repeatedly-late annual obligation cannot drift its own deadline out of the period the regulator expects.
  - `indicators` / `indicator_measurements`: KRI / KPI / KCI with amber and red thresholds and an explicit `direction`, so "higher is worse" and "higher is better" indicators are both handled instead of whichever case the author had in mind. `breach_level` is persisted at write time, so retuning a threshold does not silently rewrite historic breaches.

  Twelve permissions (`risks.*`, `incidents.*`, `obligations.*`, `objectives.*`, `indicators.*`, `departments.*`) are seeded and granted in the same migrations that introduce the routes using them. Incident *write* goes to `user` as well as `admin`: incident reporting has to be available to whoever noticed the problem, or it gets reported by email and never reaches the register. Six new dashboard pages (`/dashboard/risks` with the 5x5 residual heat map, `/dashboard/incidents`, `/dashboard/obligations`, `/dashboard/indicators`, `/dashboard/objectives`, `/dashboard/departments`). — @sherifconteh-collab
- **Access Governance module**: entitlement reporting (who-has-what across users, roles, and effective permissions, with over-privileged and dormant-access flags), separation-of-duties (SoD) toxic-combination rules with a live violations report, access review certification campaigns (draft → active → completed, generating an AC-2 evidence record on completion), and a role/permission simulator for positive/negative access testing before assigning a role. New `sod_rules`, `access_review_campaigns`, and `access_review_items` tables (migration `132`), gated by new `access_governance.read`/`.manage` permissions. New `/dashboard/access-governance` page. — @sherifconteh-collab
- **AI-assisted RBAC document import**: upload an existing role definition spreadsheet, SoD matrix, or roles & responsibilities document (PDF/DOCX/TXT/MD/CSV) and have AI map its roles onto the platform's permission catalog, flag SoD conflicts (including contradictions with the document's own matrix), and suggest platform roles and SoD rules — each suggestion applied only via an explicit, reviewed action, never automatically. New `rbac_documents` table (migration `133`) and `rbac_analysis` AI feature (`POST /api/v1/ai/rbac-analysis`). — @sherifconteh-collab
- **Nine-organization demo roster** — one per industry vertical (financial services, healthcare, defense, technology, energy, retail, biotech, higher education) plus an external audit firm with a seeded three-engagement workbench. Industry-addressed logins (`admin@financial.com` and so on), with the legacy tier logins kept as working aliases. A config-level guard fails the seed if any organization would ship without AI-governance framework coverage. — @sherifconteh-collab
- **SOC 2: all five Trust Services Criteria** (migration `135`): the framework shipped with 27 controls, every one a `CC*` — the Security category alone, so an engagement scoped to anything else had no controls to assess. Adds the 28 missing criteria across Availability (A1), Confidentiality (C1), Processing Integrity (PI1), and Privacy (P1–P8), each with the same examine / interview / test program the existing controls carry, and moves `coverage_status` to `comprehensive`. Descriptions are ControlWeave's own paraphrase; the AICPA text is copyrighted and is not reproduced. — @sherifconteh-collab
- **Control function classification** (migration `136`): `framework_controls.control_functions text[]` carrying `preventive` / `detective` / `corrective`, backfilled from control titles using word-boundary matching (matching descriptions too produced false positives such as "unauthorized" reading as "authoriz"). 415 of 1,072 controls are classified; the rest are deliberately left blank rather than guessed at. — @sherifconteh-collab
- **Framework-neutral evidence type taxonomy** (migration `137`): a 14-value `evidence_types` vocabulary, an `evidence.evidence_type` foreign key, and `assessment_procedures.expected_evidence_types`, so evidence is labelled consistently regardless of framework — all 1,128 procedures across 33 frameworks now carry expected types. Pre-existing evidence stays untyped rather than being guessed at. New `GET /evidence/types` and an `?evidence_type=` list filter. — @sherifconteh-collab
- **Crosswalk credit ledger, provenance, and automatic withdrawal** (migration `138`, `control_crosswalk_credits`): auto-crosswalk already credited mapped controls forward, but the credit was permanent and unexplained. Every credit is now recorded per (organization, credited control, source control) with the similarity score, mapping type, and the status the control held beforehand. `GET /controls/:id` returns that provenance on any control sitting at `satisfied_via_crosswalk`, including whether the crediting source is still implemented. When a source control leaves `implemented`/`verified` — through `PUT /controls/:id/implementation` or `PATCH /implementations/:id/status` — its credits are withdrawn and each credited control is restored to its recorded prior status, unless another still-implemented source justifies it or someone has since implemented the control themselves. Both directions are audit-logged (`crosswalk_credit_applied` / `crosswalk_credit_withdrawn`) as AU-2 posture changes. — @sherifconteh-collab

### Changed
- chore(frontend)(deps-dev): bump @types/react from 19.2.17 to 19.2.18 in /frontend ([#258](https://github.com/sherifconteh-collab/ai-grc-platform/pull/258)) — @dependabot[bot]
- chore(backend)(deps): bump firebase-admin from 13.10.0 to 14.2.0 in /backend ([#257](https://github.com/sherifconteh-collab/ai-grc-platform/pull/257)) — @dependabot[bot]
- chore(deps-dev): bump electron from 41.1.0 to 41.10.3 in /electron in the npm_and_yarn group across 1 directory ([#265](https://github.com/sherifconteh-collab/ai-grc-platform/pull/265)) — @dependabot[bot]
- chore(backend)(deps): bump geoip-lite from 2.0.2 to 2.0.3 in /backend ([#253](https://github.com/sherifconteh-collab/ai-grc-platform/pull/253)) — @dependabot[bot]
- chore(backend)(deps): bump @sentry/node from 10.53.1 to 10.69.0 in /backend ([#262](https://github.com/sherifconteh-collab/ai-grc-platform/pull/262)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump eslint from 10.7.0 to 10.8.0 in /frontend ([#256](https://github.com/sherifconteh-collab/ai-grc-platform/pull/256)) — @dependabot[bot]
- chore(frontend)(deps-dev): bump @types/node from 26.1.1 to 26.1.2 in /frontend ([#259](https://github.com/sherifconteh-collab/ai-grc-platform/pull/259)) — @dependabot[bot]
- feat(catalog): control hierarchy, baseline scoping, and read-path bounds ([#273](https://github.com/sherifconteh-collab/ai-grc-platform/pull/273)) — @sherifconteh-collab
- security(audit): hash-chain audit records and stop cascade deletion ([#272](https://github.com/sherifconteh-collab/ai-grc-platform/pull/272)) — @sherifconteh-collab
- refactor(audit): route audit writes through auditService for AU-3 coverage ([#271](https://github.com/sherifconteh-collab/ai-grc-platform/pull/271)) — @sherifconteh-collab
- feat(audit): implement AU-5 failure response, AU-7 export, AU-11 retention ([#270](https://github.com/sherifconteh-collab/ai-grc-platform/pull/270)) — @sherifconteh-collab
- security(audit): add append-only enforcement, timestamptz, outcome integrity ([#269](https://github.com/sherifconteh-collab/ai-grc-platform/pull/269)) — @sherifconteh-collab
- security(evidence): org-scope evidence_control_links, add the guides tree, document the new endpoints ([#264](https://github.com/sherifconteh-collab/ai-grc-platform/pull/264)) — @sherifconteh-collab
- fix(db): reconcile 17 tables whose columns never existed after a shadowed migration ([#266](https://github.com/sherifconteh-collab/ai-grc-platform/pull/266)) — @sherifconteh-collab
- feat(poam): port the remediation UI and its integrations from ControlWeaver-Pro ([#252](https://github.com/sherifconteh-collab/ai-grc-platform/pull/252)) — @sherifconteh-collab
- feat(registers): risk register, incidents, obligations, objectives, indicators and departments ([#250](https://github.com/sherifconteh-collab/ai-grc-platform/pull/250)) — @sherifconteh-collab
- **Departments and Business Objectives merged into one page.** Both were thin org-configuration lists with no lifecycle of their own, and they are read together — you assign an objective to a department, and a department's open-risk count only means something next to the objectives it owns. Now `/dashboard/structure` with a tab each, permission-gated per tab. `/dashboard/departments` and `/dashboard/objectives` redirect to the matching tab rather than 404, so bookmarks keep working. Sidebar drops from 48 entries to 47. — @sherifconteh-collab
- **Sidebar regrouped into collapsible sections with subsections.** It was four flat lists totalling 48 links, "Compliance" alone holding sixteen. Now seven sections (plus a gated eighth for platform admins) following the GRC domains — Compliance, Risk, Regulatory, Assets & Security, Insights & Reporting, Organization, Learn & Support — with subsection headings inside the larger ones. Only the section containing the current route is expanded; collapse state persists per section; navigating to a URL expands whichever section contains it. Active highlighting now takes the longest matching href, so `/dashboard/controls/pending-assessments` no longer lights up "Controls" as well. No destination was added or removed in the regrouping itself. — @sherifconteh-collab
- feat(access-governance): add access governance module + AI-assisted RBAC import ([#237](https://github.com/sherifconteh-collab/ai-grc-platform/pull/237)) — @sherifconteh-collab
- Complete NIST SP 800-53 Rev 5 base-control set (issue #217 Wave 1) ([#236](https://github.com/sherifconteh-collab/ai-grc-platform/pull/236)) — @sherifconteh-collab
- **Auto-crosswalk now only credits frameworks the organization has activated.** Previously any mapped control could be credited, including controls in frameworks the organization was not pursuing, which inflated the compliance percentage the dashboard reports. Organizations with no rows in `organization_frameworks` have declared no scope, so the previous unrestricted behavior still applies to them. — @sherifconteh-collab

### Removed
- **Three unreachable AI dashboard pages deleted** (`ai-analysis`, `ai-governance`, `ai-monitoring` — 1,109 lines). None appeared in the sidebar, and the `ai-security` hub that aggregates their statistics did not link to them either; the only inbound link was `ai-analysis` → `ai-governance`, and `ai-analysis` was itself orphaned. All three were read-only, so no capability is lost beyond the detail views. The sibling ControlWeaver-Pro repository had already removed exactly these three and kept `ai-security` as the consolidated hub; this repository had been carrying them as dead weight. Both are now at parity on `ai-insights`, `ai-laws`, `ai-security`. — @sherifconteh-collab

### Fixed
- **The IP hygiene check read several short quotations as one long one.** `scripts/ip-hygiene-check.js` rule 3 (`standards.possible-verbatim.long-quote`) matched a quote character, 120 or more characters of anything, then the same quote character again — measuring the distance from the first quotation mark on a line to any later one rather than the length of a quotation. A sentence naming several terms of art, or one carrying two ordinary possessive apostrophes, therefore read as a single 120-character quotation of a standard. Four of this repository's seven flags were that mistake, three of them prose in `RELEASE_NOTES.md` itself. Delimiters are now paired in order of appearance, and an apostrophe with word characters on both sides is treated as punctuation; the three genuine flags, all long framework descriptions in the `db/seed_*.sql` files, still fire. The mirror of this check in the sibling repository is wired into CI, where the same defect was failing two jobs on content no pull request had touched. — @sherifconteh-collab
- **Seventeen tables had columns that had never existed in any database built from this schema.** Each is declared by `CREATE TABLE IF NOT EXISTS` in two different migration files; whichever sorts first wins, and the loser's column list becomes a silent no-op. Found by building a database from the full migration set and diffing every table declared more than once against its own source. Confirmed as live breakage, not just latent risk, by executing the application's own queries against the result: SSO login configuration (`ssoService.getOrgSsoConfig` — `column "enabled" does not exist`), SIEM export configuration (`siemService.listSiemConfigs` — `column "name" does not exist`), the background job runner's retry counter (`jobService`'s `attempts = attempts + 1` — `column "attempts" does not exist`), and creating a data retention policy (`routes/dataGovernance.js` — `column "policy_name" does not exist`) were all completely broken. The remaining thirteen were reconciled on the same evidence standard migration `125` already used for `audit_pbc_requests` / `audit_findings` / `auditor_workspace_links`: the live column set was missing columns the application's own code reads, writes, or updates by name. Migration `150` adds every orphaned column via `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, safe to run against a database in either shape. `backend/scripts/check-migration-schema-drift.js` (`npm run check:migration-drift`, wired into CI) now fails any future migration that reintroduces this shape — verified by temporarily reverting migration `150` and confirming the check catches all seventeen. — @sherifconteh-collab
- **Corrected eleven wrong table names in the README's schema reference.** Nine were naming drift that had been wrong for several releases: `evidence_items` → `evidence`, `control_evidence` → `evidence_control_links`, `audit_events` → `audit_logs`, `assessments` → `assessment_plans`, `assessment_findings` → `audit_findings`, `policies` → `organization_policies`, `ai_systems` → `assets` (category `AI Agent`), `ai_system_controls` → `asset_control_mappings`, and `webhooks` → `webhook_subscriptions` / `webhook_deliveries`. The remaining two, `risks` and `risk_treatments`, were documented but genuinely absent — this release makes them real rather than deleting the claim. Every corrected name was verified against a live database. — @sherifconteh-collab

### Security
- **`js-yaml` bumped to 4.3.1 and `nanoid` overridden to ≥3.3.17 across all three packages** (backend, frontend, electron), closing a quadratic-CPU-consumption DoS in `js-yaml`'s `!!omap` resolution (CVE-2026-59870, transitive via `jest`/`electron-builder`/`electron-updater`) and an infinite-loop generator bug in `nanoid` (GHSA-2v37-7h3g-55p8, transitive via `sanitize-html` → `postcss`). Neither is reachable from untrusted input in this codebase today, but both are pulled in by tooling that runs on every build. — @sherifconteh-collab
- **Rate limits on the control and implementation routes crosswalk propagation made expensive**: `PUT /controls/:id/implementation` and `PATCH /implementations/:id/status` (60/min — one status change now fans out into a mapping query plus a read-modify-write per credited control, or a withdrawal walk over everything the control was holding up), `POST /controls/:id/inherit` (20/min — several queries per mapped control, and a control can carry dozens of mappings), and `GET /controls/:id` (120/min). Neither route file had any rate limiting before. — @sherifconteh-collab
- **Rate limits on seven previously unlimited evidence routes**: `GET /evidence/:id/download` and `GET /evidence/:id/integrity-check` (30/min each — the download path is the bulk-exfiltration route for files that may carry PII, and integrity-check re-hashes the stored file on every call), `DELETE /evidence/:id` (30/min, destructive and irreversible), `PUT /evidence/:id`, `POST /evidence/:id/link`, `DELETE /evidence/:evidenceId/unlink/:controlId` (60/min each), and `GET /evidence/:id` (120/min). — @sherifconteh-collab
- **`express-rate-limit` router bound on `controls.js`, `evidence.js`, and `implementations.js`**, applied ahead of `authenticate` so a cheap IP-based limit exists before any JWT verification or database lookup runs. The custom `createRateLimiter` keys on the authenticated user and therefore cannot protect that work. Caps sit above the per-route limits so those remain the binding constraint in normal use. — @sherifconteh-collab
- **Eight high-severity advisories cleared in the desktop wrapper, and `electron/` added to the audit in CI.** The directory had never been audited — `security.yml` covered `backend/` and `frontend/` only — so the advisories had accumulated unseen: a credential leak in `builder-util-runtime` (<9.7.0) that forwards `PRIVATE-TOKEN` and mixed-case `Authorization` headers across an origin redirect, an uncontrolled search path in AppImage builds in `app-builder-lib` (<26.15.0), and an unbounded-expansion DoS in `brace-expansion` (<5.0.8, where the existing `>=5.0.6` override was one patch short). Fixed by moving `electron-builder` to 26.15.3 and tightening the override. `electron-builder` is a devDependency, so the production-only `--omit=dev` gate could never have caught this — it is nonetheless the tool that builds the installer users download, which is why the new step audits the full tree. — @sherifconteh-collab
- **`sanitize-html` pinned to 2.17.5, closing GHSA-vccv-cmxp-4j9h.** Incomplete URI-scheme validation let `javascript:` URIs through the `action`, `formaction`, `data`, `poster` and `background` attributes on every version up to and including 2.17.4. This sits directly under `middleware/validate.js`'s `sanitizeText`, so it is in the path of the same input this release hardened against double-escaping. **Pinned exactly rather than `^2.17.5`:** 2.17.6 moves to `htmlparser2@^12`, which dropped its `require` export condition and is ESM-only, so a caret range floats onto a version that cannot be `require()`d from this CommonJS backend on the Node 20 that CI runs — it fails the Jest suite outright and would throw `ERR_REQUIRE_ESM` at boot. 2.17.5 stays on `htmlparser2@10`, which still ships a dual CJS/ESM build. — @sherifconteh-collab

### Documentation

- docs(fedramp): correct AU-2 through AU-12 and immutability claims ([#268](https://github.com/sherifconteh-collab/ai-grc-platform/pull/268)) — @sherifconteh-collab

## [4.8.0] — 2026-08-02

> **Numbering note**: there is no `[4.7.0]` section. The three `package.json`
> files were already at 4.7.0 while the newest heading here was `[4.6.1]`, and
> the work in that gap is the content still sitting under `[Unreleased]` above.
> This entry does not retitle someone else's section to close the gap; it
> records what this release adds and leaves the earlier drift visible.

### Added

- **CMDB: asset-to-control mapping and risk exposure.** `asset_control_mappings`
  (migration 005) and `risk_asset_links` (migration 140) both existed with no
  reachable API. Adds `GET`/`POST`/`PUT`/`DELETE /cmdb/assets/:assetId/controls`,
  `GET /cmdb/controls/:controlId/assets`, `GET /cmdb/assets/:assetId/risks` and
  `GET /cmdb/risk-exposure`.
- **Risk register: vendor linkage.** Migration 148 adds `risk_vendor_links`, the
  fourth link table alongside controls, assets and objectives. `tprm_vendors`
  carried a `risk_tier`, but that is a static onboarding classification rather
  than a scored, treated and reviewed risk, so vendor concentration was
  invisible to the register and the register invisible during a vendor review.
  `POST`/`DELETE /risks/:id/vendors/:vendorId`, vendors in `GET /risks/:id`, and
  `risks` / `open_risk_count` / `max_residual_score` on the TPRM vendor detail
  response.
- **Risk register: evidence linkage.** Migration 149 adds `risk_evidence_links`,
  the last of the register's unconnected edges. Evidence has been linkable to
  controls since migration 009/014, so a risk's evidence was only reachable
  transitively — via its controls, and only when those controls happened to
  carry the document. "Show me you are managing this exposure" is a different
  question from "show me these controls exist". The link carries a `relevance`
  (`assessment` / `treatment` / `monitoring` / `acceptance`) because the same
  document supports different risks for different reasons. `POST`/`DELETE
  /risks/:id/evidence/:evidenceId`, evidence in `GET /risks/:id`, and the
  reverse read `GET /evidence/:id/risks`. The row carries this repo's
  `retention_until` rather than the sibling repo's `expires_at`, which here
  belongs to `legal_holds`.

- **Link UIs for the CMDB, vendor and evidence edges.** `AssetControlLinks`
  (writable — the only place in the product that creates an
  `asset_control_mappings` row), `AssetRiskLinks`, `RiskVendorLinks`,
  `RiskEvidenceLinks`, `VendorRiskLinks`, and a Risks tab on the evidence
  drawer. Wired into `/dashboard/assets`, `/dashboard/risks/[id]`,
  `/dashboard/tprm` and `/dashboard/evidence`. Adapted to this repo rather than
  copied: the controls picker reads `organizationAPI.getControls` scoped to the
  organization's activated frameworks, the `cmdb` router takes snake_case
  bodies while the `risks` router next door takes camelCase, evidence expiry
  renders `retention_until`, and the compliance vocabulary is this repo's
  (`partial`, with an unassessed mapping represented as NULL) rather than the
  sibling's.
- **End-to-end verification harness** — `scripts/qa-link-routes-e2e.sh`
  (`npm run qa:e2e:links`), shared with ControlWeaver-Pro. 35 assertions against
  a running API covering both directions of every link in 146–149, the
  migration 005 mapping, generated-column arithmetic, `relevance` validation
  returning a 400 that names the options rather than a 500 from the CHECK
  constraint, `ON CONFLICT` idempotency, unlink, and cross-organization
  isolation on all three new read paths. `DEMO_PASSWORD` comes from the
  environment; the cross-tenant checks skip when it is unset rather than
  silently passing.

- **Evidence version history** (migration `144`, issue #570): "versioning" was an integer counter. `PUT /evidence/:id` incremented `evidence_version` and overwrote the row, so a prior version's file, hash or PII classification could not be retrieved — the number went up and nothing was kept. `evidence_versions` now holds an immutable snapshot of the row as it stood *before* each update, taken inside the update's own transaction. Integrity stays demonstrable across a re-upload because the superseded file and its hash are both retained, and a reclassification no longer destroys the record of what the evidence was classified as while it was being relied on. New `GET/POST /evidence/:id/versions` and `GET /evidence/:id/versions/:versionNumber/download`. Hashing is SHA-384 throughout, per this repo's CNSA Suite 1.0 floor. — @sherifconteh-collab
- **Federal POA&M structure** (migration `145`, issue #569): `poam_milestones` (a federal POA&M is a list of discrete milestones with their own target dates, not one overall `due_date`), `resources_required`, and `scheduled_completion_date` separated from `due_date` so slippage is visible rather than silently erased when a date is revised. — @sherifconteh-collab
- **POA&M CSV and PDF export** — `GET /poam/export?format=csv|pdf`, carrying every linked control, the framework type, both dates with computed slippage in days, milestone counts, resources required, and any linked risks and treatment. — @sherifconteh-collab
- **Risk register ↔ POA&M linkage** (migration `146`): migration `140` tied risks to controls (what treats the risk), assets (what is exposed) and objectives (what is threatened) — but not to the remediation work itself, so the register recorded the decision to treat a risk and had no link to what was being done about it. Adds `risk_poam_links` (many-to-many; one remediation routinely addresses several risks) plus `poam_items.treatment_id` for the tighter case where a POA&M executes one specific treatment. `POST /poam/from-risk/:riskId` sets priority from the residual score. Closing remediation deliberately does **not** move a residual score: inherent and residual are stored separately so an assessor can see what the controls achieved, and a score that moved on its own would destroy that evidence — the risk is flagged review-due instead. — @sherifconteh-collab
- **Many-to-many POA&M ↔ control linkage** (migration `147`): `poam_items.control_id` was a single nullable FK, so one remediation could not span several controls even though evidence (`evidence_control_links`) and risks (`risk_control_links`) both could. One access-review remediation commonly closes findings against AC-2, AC-3 and AC-6 at once. Existing `control_id` values are backfilled and the column is retained as the originating control. — @sherifconteh-collab
- **POA&M register and detail pages** (`/dashboard/poam`, `/dashboard/poam/[id]`) with a sidebar entry at `controls.read`, matching what the endpoints require. Fields, milestones, progress timeline, submit-for-review, approval history, the auditor decision panel with its separation-of-duties guard, control and risk links, and export. The control detail page has linked to `/dashboard/poam` for as long as it has had a POA&M panel; the route did not exist, so the link 404'd. — @sherifconteh-collab
- **Evidence detail drawer** — metadata editing with a change note, version history showing each version's PII classification as it was, prior-version download, file replacement, and the integrity check. `GET /evidence/:id/integrity-check` existed and was absent from the API client entirely. — @sherifconteh-collab
- **Risk detail page** (`/dashboard/risks/[id]`) — the page `GET /risks/:id` never had. Inherent vs residual assessment, treatments, reviews, acceptance, control/asset/objective links, and the new remediation panel. The register was a list and a heat map; clicking a row did nothing. — @sherifconteh-collab
- **Framework-appropriate terminology** — an ISO 27001 organization sees "Corrective Action Request", SOC 2 "Deficiency", FISCAM and HIPAA "Corrective Action Plan", PCI DSS "Risk Assessment & Validation", NIST and FedRAMP "POA&M". The seven vocabularies have shipped in `frameworkPoamService.js` since the feature was built and were unreachable (see Fixed). Labels only — URLs, tables and API paths are unchanged. — @sherifconteh-collab

### Fixed

- **The backend did not boot.** `routes/assessments.js` requires
  `./assessments/_shared`, and the earlier dead-code cleanup deleted that whole
  directory — including `_shared.js`, a legitimate extraction from the
  3366-line monolith rather than one of the copied sub-routers. `server.js`
  requires `assessments.js` at startup, so the tree could not start a server at
  all. `check:syntax` parses each file without ever resolving a `require`, and
  `npm run build` is a stub that prints a line, so both gates passed on it.
- **`GET /risks/:id` returned 500 for every risk.** The vendors query added with
  migration 148 selected `v.name`; the column is `vendor_name`. The six link
  queries share one `Promise.all`, so that single wrong column took down the
  whole endpoint — controls, assets, objectives, POA&Ms, vendors and evidence
  all unreachable, not just vendors.
- **The asset-control picker offered values the server rejects.**
  `MAPPING_COMPLIANCE_STATUS` here is `compliant` / `non_compliant` / `partial`
  / `not_applicable`; the first version of the component used
  `partially_compliant` plus a `not_assessed` value that does not exist. Every
  status change would have returned 400. There is no CHECK constraint on that
  column, so only the route's own validation would have caught it.
- **The evidence drawer described its integrity check as recomputing SHA-256.**
  This repo hashes evidence with SHA-384 per the CNSA Suite 1.0 floor in
  `.claude/rules/security.md`; only the column name is legacy.

- **The compliance gate was enforced on a code path the product does not use.** `PUT /controls/:id` demanded a `poam_justification`, created the POA&M and filed an approval request. The dashboard calls `PATCH /implementations/:id/status` and `PATCH /implementations/:id/test-result`, and neither had a single POA&M reference — so a control could be marked compliant from the UI with no justification and nothing produced for an auditor. The rule now lives in `services/poamGateService.js` and is applied on all three paths, preserving the `requires_poam_submission` 400 contract for existing API clients. — @sherifconteh-collab
- **Nothing that found a gap raised remediation.** Recording a control test or an assessment procedure as `other_than_satisfied` — NIST SP 800-53A for "this control has gaps" — produced nothing, and the finding-creation handler in `routes/assessments.js` had no POA&M references at all. Across every `INSERT INTO poam_items` site only `'control'` and `'vulnerability'` were ever written; `'audit_finding'` and `'assessment'` were declared in `ALLOWED_SOURCE_TYPE` and dead. Those three events now raise a draft POA&M against the control, idempotent per (control, source), with owner, dates and remediation plan deliberately left blank for a human. Nothing is auto-closed, auto-approved or auto-assigned. — @sherifconteh-collab
- **`GET /poam/framework-types` was unreachable.** Declared after `/:id`, so Express bound `id="framework-types"` and returned "POA&M item not found". The entire multi-framework vocabulary was dead code behind it, which is why every screen said "POA&M" regardless of framework. It now resolves and is scoped to the organization's activated frameworks. — @sherifconteh-collab
- **`routes/poam.js` had no rate limiter at all**, unlike its sibling `routes/poamMilestones.js`. — @sherifconteh-collab
- **`routes/assessments.js` had no rate limiting either.** It carries the entire assessment surface — procedures, results, engagements, PBC, workpapers, findings and sign-offs — behind `authenticate` and nothing else. Surfaced by CodeQL while reviewing this change, and closed the same way the six route files in v4.6.0 were: an explicit per-router limiter, because CodeQL cannot trace the app-wide `apiRateLimiter` mounted on `/api/v1`. 1500 per 15 minutes, above `risks.js`'s 400 because an auditor working through an engagement legitimately makes many calls in one session. — @sherifconteh-collab
- The control detail page's Risk & Compliance panel rendered only when a POA&M or vulnerability already existed, so a control with neither showed nothing, offered no way to raise one, and its empty state was unreachable code. — @sherifconteh-collab

### Security

- **`express-rate-limit` was undeclared in `package.json`.** It resolved only as
  a transitive dependency of `@modelcontextprotocol/sdk` while **29 route files
  require it directly** — if that SDK dropped or relocated it, none of those
  routers would load and the backend would stop booting. Declared at `^8.5.2`
  rather than the `^8.2.2` that was resolved, because 8.2.2 pins
  `ip-address@10.1.0`, inside the range flagged for decoding leading-zero octets
  as decimal and bypassing SSRF checks. The pre-existing exact-version override
  became `$express-rate-limit` so it follows the declared range instead of
  conflicting with it.
- **Five advisories cleared across both dependency trees**, each a pin that was
  correct when written and had fallen one patch short: `brace-expansion`
  `>=5.0.9`, `hono` `^4.12.34`, `socket.io-parser` `>=4.2.7`, `fast-uri`
  `>=4.1.2`, `ip-address` `>=10.4.0`. `fast-uri` resolves on the 4.x line here
  and on 3.x in the sibling repo, so the fixed version genuinely differs between
  them — checked rather than copied. Backend and frontend both report zero
  vulnerabilities under the flags CI uses.

### Changed

- `csvEscape` extracted from `routes/rmfInheritance.js` into `utils/csv.js` and shared with the POA&M export, so two compliance exporters cannot drift into subtly different field escaping. — @sherifconteh-collab

---

## [4.6.1] — 2026-07-21

### Changed

- **`seed-frameworks.js` refactor** ([#234](https://github.com/sherifconteh-collab/ai-grc-platform/pull/234)): split the ~1,400-line single array literal into one data module per framework under `backend/scripts/lib/frameworks/`, with an `expected-counts.js` manifest the seed run verifies against.
- Dependency bumps: `actions/checkout` and `actions/setup-node` to v7 in CI ([#225](https://github.com/sherifconteh-collab/ai-grc-platform/pull/225), [#226](https://github.com/sherifconteh-collab/ai-grc-platform/pull/226)), `next` 16.2.7→16.2.10 ([#228](https://github.com/sherifconteh-collab/ai-grc-platform/pull/228)), `@types/node` 25.9.5→26.1.1 ([#227](https://github.com/sherifconteh-collab/ai-grc-platform/pull/227)), `@tailwindcss/postcss` 4.3.2→4.3.3 ([#231](https://github.com/sherifconteh-collab/ai-grc-platform/pull/231)), `recharts` 2.15.4→3.9.2 ([#233](https://github.com/sherifconteh-collab/ai-grc-platform/pull/233)).

### Fixed

- **Reverted TypeScript 7.0.2** back to 6.0.3 ([#232](https://github.com/sherifconteh-collab/ai-grc-platform/pull/232)): the bump had passed `tsc --noEmit` CI but broke `npm run build` and `npm run lint` in practice (`typescript-estree` incompatibility) — CI's typecheck-only gate didn't exercise either.

## [4.6.0] — 2026-07-20

### Added

- **Connector-to-control AI auto-assessment with approval workflow** ([#222](https://github.com/sherifconteh-collab/ai-grc-platform/pull/222)): when a connector rule produces new evidence linked to a control, an AI assessment pass can suggest a status change (forward progress or regression), staged as a pending assessment for human approval before `control_implementations` is ever touched — mirroring the established "AI proposes, human approves" pattern from pending evidence. Ships migration `130` (`pending_control_assessments`).
- **Framework catalog completion plan (waves 0–4)** ([#216](https://github.com/sherifconteh-collab/ai-grc-platform/pull/216)): the per-framework roadmap referenced by migration `123_framework_coverage_status.sql` — NIST 800-53 base controls, FedRAMP/CMMC baseline derivation, ISO family, PCI DSS v4, CIS v8, DISA STIG + CCI.
- **Working QA/test script suite** ([#220](https://github.com/sherifconteh-collab/ai-grc-platform/pull/220)): ported ControlWeaver-Pro's QA scripts (`qa-dynamic.js`, `qa-auditor-workflow.js`, mega-QA, demo-account helpers, and more) — the 11+ `qa:*`/`test:*` npm scripts that previously failed with "Cannot find module" now run, and the bugs they surfaced were fixed in the same PR.

### Fixed

- **Scheduled reports now actually generate and deliver** ([#221](https://github.com/sherifconteh-collab/ai-grc-platform/pull/221)): `scheduled_reports` had CRUD and a job-runner that only ever touched `last_run_at`. New `scheduledReportService` generates a real PDF/CSV/JSON file from live data per report type, `emailService.sendReportEmail()` delivers it over the org's existing SMTP transport, and the runner is invoked on schedule.
- **Control test-result history is recorded and displayed** ([#219](https://github.com/sherifconteh-collab/ai-grc-platform/pull/219)): the Control Testing card's Save button silently overwrote prior verdicts with no audit trail, and the Status History timeline rendered assessment-outcome entries as "Not Started → Not Started". Test-result changes now write a `test_result_changed` audit event and render in a dedicated Test Result History timeline (history is only guaranteed going forward — pre-fix changes were never recorded).
- **Every framework now has crosswalk mappings** ([#224](https://github.com/sherifconteh-collab/ai-grc-platform/pull/224)): a live audit found 14 of 33 frameworks had zero crosswalk mappings (HITECH, five ISO 27000-family standards, ISO 42005, FISCAM, FFIEC, SR 11-7, SEC/FINRA AI catalogs, both AI Governance Law catalogs). The ISO 27001:2022 seed script existed but was never wired into any npm script; it and the other gaps are now seeded and verified.

### Changed

- Release hygiene: the `[Unreleased]` section had accumulated every merged-PR bullet since v3.5.0 without ever being cleared when releases were cut, and sat buried mid-file. It now lives at the top and is emptied at each release; entries above are the post-4.5.1 changes it contained.

## [4.5.1] — 2026-07-14

### Changed

- **Documentation accuracy pass**: `docs/SELF_HOSTED_INSTALL.md` and `STAGING_ENVIRONMENT.md` described a defunct "community mirror vs. commercial Docker image" distribution model with paid license-key feature unlocks, contradicting the actual fully open source, no-tier-gating reality already documented in `.claude/rules/tier-system.md` and this repo's own `CLAUDE.md`. Rewrote both to describe the real single-build, dual-license (AGPL v3 / commercial) model.
- Mirrors the equivalent cleanup done in the sibling `ControlWeaver-Pro` repo, where the same stale tier/billing language was scattered across dozens of `docs/guides/*.md` files, the GitHub Wiki source tree, and the Settings page itself.

---

## [4.5.0] — 2026-07-14

### Added

- **Claude-triggered PR documentation review** (`claude-doc-review.yml`): runs `anthropics/claude-code-action@v1` on every non-draft PR with a fixed doc-focused prompt, alongside the existing Copilot code-review bot. Requires a one-time manual setup by a repo admin (install the Claude GitHub App, add `ANTHROPIC_API_KEY`) before it can run.
- **`roles.manage` and `users.manage` now check the caller's own permissions before granting new ones**: `POST/PUT /roles` and `POST /roles/assign` reject any permission (direct or via an assigned role) the requester doesn't already hold; `PATCH /users/:userId` requires the caller to already be an admin before granting the `admin` role, and blocks self role-changes outright. Role/permission changes are now audit-logged (`role.created`, `role.updated`, `role.assigned`, `user.role_changed`).
- Seeded `ai.read`, `ai.write`, `organizations.write`, and `reports.manage` permissions (migration) — used in route gates since these features shipped but never seeded, so every non-admin user was silently 403'd on all AI-governance/monitoring endpoints and most of the Organizations write surface.

### Changed

- **`ROLE_FALLBACK_PERMISSIONS` fallback is now a true fallback**: it only applies when a user has zero rows in `role_permissions` (accounts never migrated onto the roles system). Previously it was unconditionally unioned on top of real custom-role permissions, which meant a custom role could only ever add permissions on top of the legacy `admin`/`auditor`/`user` floor — never restrict below it. This silently defeated the shipped `auditor_observer` role's `assessments.write` restriction; it now actually restricts.
- **`DELETE /ai/reasoning-memory`** (bulk-wipes org-wide AI memory) now requires `assessments.write` instead of the low-bar router-wide `ai.use` gate, matching every other mutating action in that file.
- **`performance.js`** now uses `requireAdmin` instead of `requirePermission('admin')` — the latter checked a string that was never a real seeded permission, so it only ever worked by coincidentally matching the `'*'` wildcard.

### Fixed

- **Login timing oracle**: the "no such user" branch of `POST /auth/login` now runs a dummy `bcrypt.compare` against a fixed hash so it costs the same as a real wrong-password check, closing an email-enumeration timing side-channel.
- **Password complexity was only enforced on invite acceptance**, not on self-registration or password reset (both only checked length). All three paths now require the same complexity policy.
- **Failed logins and account lockouts were never audit-logged** — only successful logins were. Both now write `user.login_failed` / `user.login_blocked_locked` audit events.
- **Registration/invite-acceptance email races returned a misleading 500** instead of 409 when two concurrent requests for the same email both passed the initial existence check (the DB unique constraint still prevented the duplicate — only the response code was wrong).
- `organization_name` is now sanitized the same way `email`/`full_name` already were on registration.

## [4.4.0] — 2026-07-13

### Added

- **UI for ten previously headless backend features**: a platform-wide audit found these routes had working APIs but no way to reach them from the app. All now have full UI:
  - **Scheduled Reports** — new tab in `dashboard/reports`: create/edit schedules (name, report type, cadence, format, recipients) and trigger a manual run.
  - **Exceptions** — new `dashboard/exceptions` page: status-filtered list, create/approve/revoke workflow for time-boxed control exceptions.
  - **Control Health** — new "Health" view in `dashboard/controls`: a deterministic 0–100 score per control (evidence freshness, assessment outcome, open vulnerabilities/POA&M items, active exceptions) with a KPI summary row and a per-control factor breakdown.
  - **Contacts** — new tab in `dashboard/organization`: a simple directory (name, email, title, team, notes) for people referenced elsewhere in the platform but never manageable directly.
  - **Vendor Security Ratings** — new tab in `dashboard/tprm`: manual risk scoring (always available) plus optional SecurityScorecard/BitSight refresh for orgs that supply their own API key.
  - **Data Sovereignty** — new `dashboard/data-sovereignty` page with Config / Jurisdictions / Regulatory Changes / Gap Analysis tabs.
  - **AI Insights (Phase 6)** — new tabs in `dashboard/ai-insights`: a deterministic Predictive Risk Score (no AI provider required), plus AI-generated Regulatory Impact analysis and Smart Remediation Plans (gracefully prompt for a BYOK provider when none is configured).
  - **AI Laws** — new `dashboard/ai-laws` page with US State and International tabs, surfacing the jurisdiction frameworks that previously had no dedicated view.
  - **Dashboard Views** — new `dashboard/views` page: saved-view CRUD with per-view widgets (MVP — form-based add/edit, no drag-and-drop grid yet).
- **Framework coverage honesty labeling**: every framework now carries a `coverage_status` (`comprehensive` / `core_controls` / `representative`) surfaced as a badge on framework cards, so a partially-seeded catalog (e.g. NIST 800-53's base-only control set) is never presented as if it were complete.
- **CI guard against a repeat of the broken `.exe` release** (see Fixed below): `build-release.yml` now runs a `lockfile-integrity` job before any platform build starts, failing fast with a clear message if `frontend/package-lock.json` is ever missing a required cross-platform native-binding entry again.

### Changed

- **`implementations.js`/`organizations.js` priority filtering**: `?priority=high` now matches NIST's numeric priority values (`1`/`P1`) as well as the UI's word-based ones, via an equivalence-set lookup instead of an exact string match.
- **Pagination added** to `GET /implementations` and `GET /organizations/:orgId/controls` (opt-in `page`/`limit`, `LIMIT 2000` safety cap when omitted) — previously unbounded.
- **`GET /organizations/:orgId/controls`** now returns a real `mapping_count` (source + target crosswalk counts) instead of always `0`.
- **`seed-missing-controls.js` is now wired in**: chained into the `seed:frameworks` npm script and run automatically at startup (`ensureFrameworkCatalogCompleteness()`) if the NIST 800-53 catalog is missing its MA/MP/PE/PS/PT/SA/SR families — previously it existed but was never invoked by anything.
- **`/bump-version` playbook**: the frontend lockfile regeneration step now uses a full `npm install` instead of `--package-lock-only`, which is what silently produced the broken v4.3.0 release lockfile in the first place.

### Fixed

- **The v4.3.0 GitHub Release shipped with zero installer assets.** `frontend/package-lock.json` had been pruned down to only its generating platform's entries for every native multi-platform dependency (`lightningcss`, `@tailwindcss/oxide`, `sharp`, `unrs-resolver`), so the Windows job crashed at `next build` with `Cannot find module '../lightningcss.win32-x64-msvc.node'` and the macOS/Linux jobs never ran (gated on the same matrix). Regenerated the lockfile with a full `npm install`, which restores every platform variant; verified against a real test build via `workflow_dispatch`.
- **Encrypted assignee email returned as ciphertext**: `GET /implementations`, `GET /implementations/:id`, and the org-controls export all now decrypt `assigned_to_email` before returning it (migration-098 field encryption had never been applied to these three read paths).
- **Control-answer CSV import silently dropped every assignee**: the import's email→user lookup map was built from the still-encrypted `email` column, which could never match the plaintext email in the uploaded file; now decrypts per row before building the map.
- **`due_date` was aliased to `implementation_date`**, so marking a control implemented silently wiped the due date set at assignment time. Added a dedicated `due_date` column (migration) and updated every read/write path (`implementations.js`, `controls.js`, org-controls export/import) to use it.
- **Audit-log `resource_id` inconsistency broke control history and the activity feed**: `PATCH /implementations/:id/status` logged the *implementation* id while every other control-audit write logged the *framework_control* id, so `GET /controls/:id/history` silently missed all UI-driven status changes and the activity feed showed blank control names for them. Unified on framework_control id going forward, with legacy-id fallback joins so older rows still resolve (no audit-log rows were rewritten — AU-2 immutability).
- **"Control Verified" notification linked to a 404**: the deep-link builder referenced a column (`ctrl.rows[0]?.id`) that was never selected by the query, so it always fell back to a broken URL. Now selects and links to the real framework_control id.
- **`controlHealth.js` inflated open-item counts**: a flat 5-table `LEFT JOIN` + `GROUP BY` cross-multiplied rows whenever a control had more than one row in more than one joined table, artificially depressing health scores. Rewritten with a `LEFT JOIN LATERAL` per related table so each aggregate is computed independently.
- **Auditor Workspace public share link was unreachable**: the "copy link" button generated a URL for a frontend page (`/auditor-workspace/shared/[token]`) that didn't exist. Built it — a public, unauthenticated page rendering the workspace summary, engagement, findings, PBC requests, and recent evidence.
- **`PATCH /implementations/:id/status` update was not org-scoped** at the UPDATE statement itself (only guarded by a prior SELECT) — added `AND organization_id = $n` for defense in depth.

### Security

- **Auditor share-link management required only `audit.read`**, letting a read-only auditor mint or deactivate public tokens exposing org compliance data. `POST /links` and `PATCH /links/:id` now require `audit.write` (newly seeded permission, granted to `admin` and `auditor` roles).
- **Auditor Workspace public share page passed an unencoded URL token directly into a `fetch()` request URL** (`fetch(\`.../public/${token}\`)`), letting a crafted share-link token manipulate the resulting request path/query instead of being treated as an opaque segment. Fixed with `encodeURIComponent(token)`.
- **`compliance.read`/`compliance.manage` permissions were referenced by `phase6.js` but never seeded anywhere**, so every non-admin user was silently 403'd on all AI risk-scoring, regulatory-impact, and remediation-plan endpoints. Seeded and granted to `admin`/`user` roles.

---

## [4.3.0] — 2026-07-08

### Added

- **RMF Leveraged Authorizations**: RMF packages can now inherit controls and authorization posture from COTS/SaaS products, following the FedRAMP-style leveraged-authorization model. New table `rmf_leveraged_authorizations` (migration 116) links `rmf_packages` to `cots_products` with inheritance type (full/partial/hybrid), an inherited-control list, shared-responsibility notes, and expiration tracking. New route module `routes/rmfInheritance.js` provides CRUD, an eligible-products lookup, and at-risk flagging when the underlying COTS product is deprecated/retired or its authorization has lapsed.
- **Customer Responsibility Matrix (CRM) export**: generate a CRM as JSON, CSV, or PDF directly from a package's leveraged authorizations (`GET /rmf/packages/:id/crm-report`, `/crm-report/pdf`).
- **OSCAL SSP export**: export an RMF package as a NIST OSCAL 1.1.2 System Security Plan (`GET /rmf/packages/:id/oscal`), including leveraged authorizations and per-control shared-responsibility annotations. New pure serializer `services/oscalService.js`.
- **Trust Center**: organizations can publish an opt-in, token-gated public page showing aggregate framework compliance and active-authorization counts (migration 117, `routes/trustCenter.js`, public page at `/trust/[token]`). Nothing beyond the enabled toggles is ever exposed.
- **Classroom mode**: guided, step-by-step training scenarios (migration 118, `routes/training.js`, `dashboard/training`) with three built-in templates (internal audit engagement, taking a system to ATO, vendor risk review) plus an instructor progress view for org-authored scenarios.
- **Anonymized industry benchmarking**: compare an organization's framework compliance against a k-anonymity-guarded peer aggregate (minimum 5 participating organizations), with an org-level opt-out (`routes/benchmarks.js`, `dashboard/reports`).
- **Compliance-as-code CI gate**: `GET /compliance/gate` returns HTTP 200/412 based on whether framework compliance meets a threshold, for direct use in CI pipelines with a service-account token. See `docs/COMPLIANCE_AS_CODE.md`.
- **Cyber Resilience module**: BC/DR, incident-response, and ransomware-playbook plan tracking with tabletop/functional/full-scale exercise logging and RTO/RPO attainment (migration 119, `routes/cyberResilience.js`, `dashboard/resilience`). A computed Cyber Resilience Score blends plan coverage, test cadence, RTO/RPO attainment, and existing backup-log health.
- COTS products gained `authorization_status`, `authorization_impact_level`, and `external_authorization_id` fields to support leveraged-authorization eligibility.

### Changed

- `GET /rmf/packages`, `/rmf/packages/:id`, and `/rmf/summary` now include leveraged-authorization counts and at-risk entries alongside existing fields.
- **LLM provider/model catalog refreshed**: `providerConfig.js`'s `PROVIDERS` and `TASK_PROFILES`, plus every other place in the codebase that independently hardcoded a copy of the same model list (routing/fallback logic in `modelRouter.js` and `llmService.js`, quota-downgrade paths in `multiAgentOrchestrator.js`, API-key connectivity-check pings in `orgSettings.js`/`platformAdmin.js`, and the BYOK provider-picker UI in four frontend settings pages/components), now reference current model IDs across all six providers. Groq's entire prior lineup (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `mixtral-8x7b-32768`, `gemma2-9b-it`, `deepseek-r1-distill-llama-70b`) had been fully deprecated/decommissioned upstream and is replaced with `openai/gpt-oss-120b`/`20b`, `groq/compound`, `groq/compound-mini`, and `meta-llama/llama-4-scout-17b-16e-instruct`.
- **CI guard for duplicate migration numbers**: `security.yml` now fails the build on any *new* duplicate-numbered migration file, grandfathering the 17 pre-existing collisions from parallel-branch merges.
- **ControlWeaver-Pro's TEVV-DB-6/7 checks made real**: (companion-repo change, noted here for context) the "syntactically valid SQL" and "unclosed DO block" checks previously never failed the build regardless of what they found, due to an uninitialized `FAILED` flag and a POSIX-regex quirk that made the dollar-quote detection never match a real `DO $$`/`END $$;` line.

### Fixed

- **macOS release build — EMFILE during code-signing**: `build-release.yml`'s macOS jobs now bump the runner's open-file-descriptor `ulimit` before packaging, fixing an `EMFILE: too many open files` failure that occurred while copying/signing the large, un-`asar`-packed `node_modules` tree.
- **macOS release build — xmldom/plist crash**: scoped the `@xmldom/xmldom` dependency override so electron-builder's bundled `plist` package still resolves a pre-0.9 version, fixing a `DOMParser.parseFromString` crash during packaging on both macOS architectures.
- **Linux release build — smoke-test hang**: `electron/main.js`'s smoke-test branch now calls `app.exit(0)` instead of `app.quit()`, so the process actually terminates instead of hanging until the CI step timeout.
- **CI never ran real database migrations**: added a `migration-integrity` job to `security.yml` that runs every migration against a fresh `postgres:16` service container on every push/PR — previously nothing in CI touched a real database, which is how the row-level-security syntax bug below shipped undetected.
- **Row-Level Security was silently broken**: migration `105_row_level_security.sql` used invalid `ROW SECURITY` syntax (should be `ROW LEVEL SECURITY`) and had a dollar-quoting bug that broke policy creation for `evidence`/`audit_engagements`/`controls` — found and fixed by actually executing the full migration chain against a real Postgres instance for the first time.
- **Migration 024/068 schema collision**: `068_regulatory_news.sql` now defensively backfills its enrichment columns with `ADD COLUMN IF NOT EXISTS`, since migration 024's older, narrower `regulatory_news_items` definition wins the table-creation race on a from-scratch install.
- **AIBOM now genuinely derived from code**: `sbom.yml`'s AI Bill of Materials generation was a hardcoded Python provider list; replaced with `backend/scripts/generate-aibom.js`, a real Node script that reads the live `PROVIDERS` object so the AIBOM can no longer drift from the actual LLM integration.
- **Doc-scanner glob was checking the wrong path**: `update-docs-on-merge.yml`'s migration-documentation check globbed a non-existent `db/migrations/` path and had been silently matching zero files (always reporting "all migrations documented") since it was written; fixed to `backend/migrations/`.
- **CodeQL `js/missing-rate-limiting` (37 alerts)**: all 37 findings traced to one CodeQL blind spot — flagged routes were already covered by the app-wide `apiRateLimiter` mounted on `/api/v1` in `server.js`, which CodeQL's cross-file analysis can't trace. Added an explicit per-router rate limiter to each of the six new route files (matching the existing `trustCenter.js` pattern) to close the detection gap and add a real second layer of defense.
- **Per-router rate limiter ran before `authenticate`**: the six new route files applied their org-scoped rate limiter ahead of `authenticate`, so `req.user` was always unset when the limiter's key was built and every request silently fell back to a shared IP-based bucket instead of an org-scoped one. Fixed with a 3-way order — a cheap IP-based limiter first (bounds unauthenticated request volume before `authenticate`'s own DB/JWT work runs, and is what CodeQL's static analysis traces as covering the router), then `authenticate`, then the org-scoped limiter last, since it needs `req.user` for its key.
- **AIBOM listed unused-capability providers as bundled dependencies**: the AI Bill of Materials treated all six BYOK LLM providers as `machine-learning-model` components regardless of whether they have any real, shipped code dependency — misrepresenting supported integration surface as embedded material. Only `claude`/`openai` have actual npm SDK dependencies; `gemini`/`grok`/`groq`/`ollama` are called over plain HTTP only if an operator configures a key, with zero shipped SDK. Moved the latter into CycloneDX's dedicated `services` array and added metadata clarifying that every provider reflects supported integration surface, not per-deployment runtime usage.
- **Controls list page mislabeled `verified` controls as "Not Started"**: `getStatusBadgeClass`/`getStatusLabel` only handled `implemented`/`satisfied_via_crosswalk`/`in_progress`, falling through to a gray "Not Started" badge for `verified`, `needs_review`, and `not_applicable` — so a control an auditor had verified rendered as if untouched. The control detail page already handled `verified` correctly; brought the list page in line with it and added the missing statuses to the status filter and both inline status-edit dropdowns.
- **Compliance gate undercounted `verified` controls**: `GET /compliance/gate` only treated `implemented`/`satisfied_via_crosswalk` as compliant, omitting `verified`, which every other progress query (`frameworks.js`, `dashboard.js`, `controls.js`) already counts as compliant — could return a false 412 even when the dashboard showed the threshold met.
- **Reverted migration idempotency edits on already-numbered files**: an earlier pass added `IF NOT EXISTS` guards to `001`, `005`, `113`, `114`, `115`, but editing an already-numbered (and likely already-deployed) migration changes its stored checksum, which makes `scripts/migrate-all.js` hard-fail with "Checksum mismatch" on any existing database — blocking the deploy of this PR's real new migrations. Reverted those five files to their original content; the RLS syntax fix (`105_row_level_security.sql`) and the 024/068 race-condition fix are unaffected since they fix genuine bugs rather than being purely defensive.
- **`migration-integrity` CI job had a Postgres password mismatch**: the service container's `POSTGRES_PASSWORD` didn't match the `DATABASE_URL` used to connect, so the new migration-integrity job failed authentication before running a single migration.
- **Cyber Resilience test date silently defaulted on malformed input**: `POST /resilience/plans/:id/tests` treated an invalid `test_date` (e.g. `not-a-date`) the same as an omitted one, silently recording the test against today's date instead of rejecting the request with 400 like every other date field in this route.
- **Dependency vulnerabilities**: resolved all 16 backend + 6 frontend `npm audit` findings (`hono`, `multer`, `nodemailer`, `js-yaml`, `protobufjs`, `ws`, `@babel/core`, `@grpc/grpc-js`, `@opentelemetry/core`, `form-data` chain) — all but one via non-breaking `npm audit fix`; `nodemailer` bumped to `9.0.3` (the only breaking change flagged, limited to stricter default TLS certificate validation, which this project's SMTP usage doesn't rely on bypassing).

---

## [4.2.2] — 2026-05-27

### Changed

- **Build workflow performance**: macOS and Linux installer builds are now scoped to tag pushes and `workflow_dispatch` only. Previously all four platform builds ran on every merge to `main`, competing for scarce macOS runner slots and causing queued jobs to wait 20+ hours. Windows builds still run on every version-bump merge as the primary release artifact.
- **npm caching**: all build jobs now pass `cache: 'npm'` with `cache-dependency-path` to `actions/setup-node`, eliminating cold `npm ci` downloads for backend and frontend on repeat runs.
- **Step-level timeouts**: `npm run build` (Next.js), `dist:win/mac/linux` (electron-builder), and each platform's smoke test now have explicit `timeout-minutes` so a hung step fails fast instead of consuming the entire job budget.
- **Realistic job timeouts**: macOS job-level timeout raised from 20 → 60 minutes; Windows raised from 30 → 45 minutes to account for actual runner and build time.

---

## [4.2.1] — 2026-05-27

### Fixed

- **CI version-sync gate**: added a fast, no-install job (`check-version-sync` in `security.yml`) that reads all three `package.json` files and fails the PR immediately if any version is out of step. Previously a missed bump caused `build-release.yml`'s `check-release` gate to silently skip all installer builds.

### Changed

- **GitHub Release changelogs**: releases now include the full matching `RELEASE_NOTES.md` section as the release body, so the entry is rendered on the GitHub Explore/Activity feed with a rich card instead of appearing blank. A new `create-release` job in `build-release.yml` extracts and publishes the notes before the platform-specific build jobs run.

---

## [4.2.0] — 2026-05-24

### Added

#### Custom Compliance Framework Builder
- Organizations can now create fully custom compliance frameworks with org-defined controls.
- New database tables: `custom_frameworks` and `custom_framework_controls` with full Row-Level Security (migration 113).
- New API: `GET/POST /api/v1/frameworks/custom`, `GET/PUT/DELETE /api/v1/frameworks/custom/:id`, `POST /api/v1/frameworks/custom/:id/controls`, `POST /api/v1/frameworks/custom/:id/publish`, `POST /api/v1/frameworks/custom/clone/:sourceCode`.
- New frontend page: `/dashboard/frameworks/custom` — full builder UI with create, edit, delete, publish, and clone workflows.

#### Advanced Analytics & Scheduled Reporting
- New `compliance_snapshots` table records per-org, per-framework compliance percentages daily (migration 114).
- New `scheduled_reports` table enables configuring recurring report delivery (migration 114).
- New API: `GET /api/v1/reports/executive` — cross-framework executive summary with trend data from snapshots.
- New API: `GET /api/v1/reports/trend/framework/:frameworkId` — per-framework historical compliance trend.
- New API: `GET/POST/PATCH/DELETE /api/v1/reports/scheduled` — manage scheduled report configurations.
- New API: `POST /api/v1/reports/scheduled/:id/run` — manually trigger a scheduled report.
- New `backend/scripts/snapshot-compliance.js` — enqueues `compliance_snapshot` job; designed for daily cron `0 2 * * *`.
- New frontend page: `/dashboard/reports/executive` — executive analytics dashboard with 30/90/180/365-day period selector and compliance sparklines.
- New job types: `compliance_snapshot` (runs `runComplianceSnapshot`) and `scheduled_report_run` (runs `runScheduledReport`) added to `jobService.js`.
- `GET /api/v1/reports/types` updated to include `executive` and `scheduled` entries.

#### MSP Multi-Tenant Org Hierarchy
- Organizations can now have parent–child relationships via new `parent_org_id` column (migration 115).
- New `org_delegated_admins` table enables parent org admins to delegate access to child orgs.
- New API: `GET/POST /api/v1/organizations/children` — list and create child organizations.
- New API: `GET /api/v1/organizations/children/:childId/summary` — latest compliance snapshots for a child org (verifies parent or delegated access).
- New API: `POST /api/v1/organizations/children/:childId/delegate` — grant delegated admin to a parent-org user.
- New API: `DELETE /api/v1/organizations/children/:childId/delegate/:userId` — revoke delegation.
- New frontend page: `/dashboard/platform/managed-orgs` — MSP dashboard showing child org list, compliance summary, and delegated admin management.

#### Continuous Monitoring Connectors
- New `aws_security_hub` connector service (`backend/src/services/awsSecurityHubService.js`): AWS SDK v3 Security Hub integration mapping findings to NIST/CIS controls.
- New `qualys_vmdr` connector service (`backend/src/services/qualysService.js`): Qualys VMDR vulnerability scan import mapped to CIS Controls v8 and NIST 800-53.
- New `servicenow` connector service (`backend/src/services/serviceNowService.js`): ITSM incident and change record integration for control implementation evidence.
- Three new connector template entries added to `GET /api/v1/integrations-hub/templates` (total: 15 templates, was 12).

#### New Compliance Frameworks (via seed script)
- **CIS Controls v8** (`cis_controls_v8`) — 18 top-level Implementation Groups with crosswalk mappings to NIST 800-53 Rev 5 and NIST CSF 2.0.
- **FedRAMP High Baseline** (`fedramp_high`) — 25 High-only additions (AC, AU, IA, SC, SI, SA, CP, IR, PE, PS, RA, PL families) with crosswalk to NIST 800-53 Rev 5.
- **203 additional crosswalk mappings** across CMMC 2.0, NIST 800-171, PCI DSS v4, HIPAA, ISO 27701, GDPR, CCPA/CPRA, NERC CIP, and others.

#### FedRAMP Deployment Guide
- New `docs/FEDRAMP_DEPLOYMENT_GUIDE.md` covering FedRAMP Moderate and High impact levels, architecture requirements, required environment variables, pre-flight security checklist, audit log mapping, backup/recovery objectives (RTO 4h / RPO 1h), and ConMon deliverables checklist.

### Fixed

- **Compliance snapshot accuracy**: `satisfied_via_crosswalk` controls are now correctly counted as implemented in `compliance_snapshots` (both `implemented` column and `compliance_pct` calculation). Previously these controls were classified as `not_implemented`, causing executive dashboards to under-report compliance posture.
- **SSO OIDC token handling**: `tokens.claims()?.sub` now uses optional chaining so OIDC providers that omit an ID token do not cause a runtime crash during the authorization code exchange.
- **Qualys VMDR connector hardening**: added 30 s socket timeout, HTTP non-2xx rejection, and parse-error throw (was silently resolving with a `_parseError` sentinel that callers did not check).
- **ServiceNow ITSM connector hardening**: added 30 s socket timeout, HTTP non-2xx rejection, and parse-error throw to match Qualys connector behaviour.
- **Scheduled report validation**: `POST /api/v1/reports/scheduled` now validates `report_type` and `format` against allow-lists before writing to the database, returning HTTP 400 with a descriptive message instead of an unhandled DB constraint error.

### Changed

- Dependency bumps (frontend): `@tailwindcss/postcss` → 4.3.0, `lucide-react` → 1.16.0, `@playwright/test` → 1.60.0.
- Dependency bumps (backend): `@anthropic-ai/sdk` → 0.98.0, `node-cron` → 4.2.1, `globals` → 17.6.0.
- `openid-client` upgraded to v6; SSO service (`ssoService.js`) migrated to the v6 function-based API (`discovery`, `buildAuthorizationUrl`, `authorizationCodeGrant`, `fetchUserInfo`).

---

## [4.0.1] — 2026-05-23

### Fixed

- **macOS build restored.** The v4.0.0 CI run produced no `.dmg` because the
  single `macos-latest` (ARM64) runner attempted to cross-compile both `x64`
  and `arm64` targets; `embedded-postgres` can only download binaries for the
  runner's native architecture, so the build failed silently. The `build-macos`
  job is now split into two native jobs: `build-macos-arm64` (`macos-latest`)
  and `build-macos-x64` (`macos-13` / Intel). Each builds only its own
  architecture. Both DMGs are uploaded to the GitHub Release; `latest-mac.yml`
  is published by the arm64 job.
- Added `CSC_IDENTITY_AUTO_DISCOVERY: false` to both macOS build steps to
  suppress unsigned-build warnings when no signing certificate is configured.
- Added `dist:mac:arm64` and `dist:mac:x64` scripts to `electron/package.json`.

### Changed

- README framework section fully rewritten. GDPR, CCPA/CPRA, FINRA, SEC AI,
  SR 11-7, NIST Privacy Framework, ISO 27002/27005/27017/27018/27701/31000,
  and all other seeded frameworks are now listed as shipped. Only PCI DSS 4.0,
  CIS Controls v8, COBIT 2019, and FedRAMP remain as roadmap items. Framework
  count updated to 35+.
- `PROJECT_STATUS.md` rewritten from the stale "15% Complete (Jan 2026)"
  placeholder to a full v4.0.0 feature inventory.
- `QUICKSTART.md` rewritten around three paths (desktop app / dev from source /
  self-hosted) with optional Redis, Sentry, and SSO configuration notes.
- `PHASE_2_ROADMAP.md` updated: Phase 1 & 2 marked complete, Phase 3 items
  documented.

---

## [4.0.0] — 2026-05-22

### Added

- Full feature parity with upstream ControlWeave 4.0: CMDB (configuration items, baselines,
  change control, audits, dependency map, hardware/software/service-accounts/password-vaults/
  AI-agents/environments), Asset inventory, Vulnerability management, Threat Intelligence,
  Third-Party Risk Management, SBOM, Vendor Security, RMF, Reports, Evidence auto-collection &
  pending review, Data Governance, AI Monitoring compliance layer, SSO, Integrations Hub, and
  the platform administration suite.
- Backend services for threat-intel feeds (NVD, CISA KEV, MITRE, AlienVault), realtime events,
  SSO, passkeys, push notifications, RAG, SBOM, SIEM/Splunk, and multi-agent orchestration.
- Public auth flows: forgot-password / reset-password.

### Changed

- **Open source release:** all tier-based feature gating removed. Every organization has full
  access to all features; `requireTier`/`requireProEdition`/`hasTierAtLeast` are no-ops and the
  edition reports as `open`.
- Billing is removed: checkout returns `410 Gone` and the dashboard no longer redirects to
  billing resolution.

### Security

- **CNSA cryptographic alignment.** Classical CNSA Suite 1.0: integrity/token
  hashing moved SHA-256 → **SHA-384** (`utils/encrypt.js` `sha384`/`hashToken`);
  JWT session tokens signed **HS384** (verify allow-list `['HS384','HS256']`
  during rotation so existing sessions are not invalidated); community license
  keygen RSA-2048 → **RSA-3072**; bcrypt cost standardized to 14; webhook HMAC
  signatures upgraded to **HMAC-SHA-384**; WebAuthn prefers ES384 (P-384) with
  ES256 fallback.
- **CNSA Suite 2.0 (post-quantum).** License signing is now **hybrid
  RSA-3072 + ML-DSA-65** (FIPS-204) via `@noble/post-quantum`; verification
  enforces the ML-DSA-65 signature when a PQC public key
  (`CONTROLWEAVE_LICENSE_PQC_PUBKEY`) is configured. The `encrypt.js` self-audit
  reports CNSA 1.0 + 2.0 posture.
- **Breaking (webhooks):** outbound webhook signatures now use the `sha384=`
  prefix (HMAC-SHA-384). Receivers that validate signatures must update; inbound
  verification still accepts legacy SHA-256 during transition.
- **JWT algorithm-confusion hardening.** `middleware/auth.js` now passes the
  explicit `JWT_VERIFY_OPTIONS` (`algorithms: ['HS384','HS256']`) to every
  `jwt.verify` call, closing the implicit-algorithm path. Additional routes
  (`autoEvidenceCollection.js`, `dataGovernance.js`, `externalAi.js`,
  `externalAiKeys.js`) had their lingering SHA-256 hashes upgraded to SHA-384.
- **Dependency advisories pinned.** Added overrides to clear the moderate
  `qs` DoS advisory (GHSA-q8mj-m7cp-5q26 — `qs >=6.15.2`), the low-severity
  `@tootallnate/once` AbortSignal hang (`>=2.0.1`), and a moderate
  `brace-expansion` DoS in the Electron tree (`>=5.0.6`). All three
  `npm audit --audit-level=moderate` gates (backend / frontend / electron)
  exit clean.

### Fixed

- **README restored.** The parity-port commit had collapsed the project
  README to a 7-line stub with three broken relative links. The full README is
  back, re-flowed for 4.0 (no tier markers, dual-license badge, CNSA badge,
  documented Security section, expanded feature list including the newly
  unlocked CMDB / Service Accounts / SBOM / Vendor / Splunk / Realtime
  surfaces).

### Dependencies

- `frontend`: `react` / `react-dom` 19.2.5 → 19.2.6 (absorbs Dependabot PRs
  #166, #170).
- `electron`: `ip-address` 10.1.0 → 10.2.0 (absorbs Dependabot PR #162).
- `backend`: `@tootallnate/once >=2.0.1` override (absorbs Dependabot PR #175).

### Migrations

- `107` AI monitoring compliance layer, `108` configuration management tables, `109` control
  response depth, `110` findings↔controls junction, `111` open-source de-tier data backfill,
  `112` widen integrity-hash columns to hold SHA-384 (CNSA 1.0).

### Licensing

- Relicensed to the ControlWeave dual license (AGPL-3.0 + commercial).

## [3.5.0] — 2026-05-18

> **Released:** 2026-05-18

### Added
- AI model catalog expansion: Claude 4.x (`claude-opus-4-7`, `claude-sonnet-4-6`), GPT-4.1 family (`gpt-4.1`, `gpt-4.1-mini`, `o3`, `o4-mini`), Gemini 2.0 Flash Lite, and additional Groq models.
- BYOK-required enforcement: AI routes now require each organization to supply their own API key via Settings → LLM Configuration. No platform-shared keys; community and free-tier usage goes through org-owned Gemini, Groq, or Ollama keys.
- `AiProviderSetupModal` frontend component: surfaced automatically (via `ai:no-provider` browser event) when a 422 `NO_PROVIDER_CONFIGURED` response is received, directing users to configure a free provider.
- `AiQuotaModal` frontend component: surfaced automatically (via `ai:quota-exceeded` browser event) when a 429 `upgradeRequired` response is received, showing usage vs. limit and offering upgrade/BYOK CTAs.
- Global Axios interceptors dispatch `ai:quota-exceeded` (429+upgradeRequired) and `ai:no-provider` (422+NO_PROVIDER_CONFIGURED) browser CustomEvents for decoupled modal triggering.

### Changed
- TASK_PROFILES defaults updated: reasoning/chat/ideation → `claude-sonnet-4-6` / `gpt-4.1`; extraction → `claude-3-5-haiku-20241022` / `gpt-4.1-mini`.
- `checkAIUsage` middleware simplified: removes tier/quota counting; resolves org API key via `llm.resolveApiKey` and returns 422 with `freeProviders` hint when no key is found.
- `DashboardLayout` wires AI event listeners and renders quota/provider modals at the layout level.
- Billing pending-plan guard uses `getStoredPendingBillingPlan()` (validated against known SKUs, auto-clears stale values).

---

## [3.4.0] — 2026-05-16

> **Released:** 2026-05-16

### Added
- **Redis distributed rate limiting**: `middleware/rateLimit.js` rewritten with Lua atomic INCR+EXPIRE; falls back transparently to in-memory Map when Redis is unavailable. Both `createRateLimiter` and `createOrgRateLimiter` API unchanged.
- **Redis response cache**: new `utils/redisCache.js` with `getCached(key, ttlSeconds, fn)`, `invalidateCached(key)`, `invalidateCachedPattern(pattern)`. Silently no-ops when Redis is not configured.
- **PostgreSQL Row-Level Security** (migration `105_row_level_security.sql`): enables `FORCE ROW SECURITY` on `controls`, `control_implementations`, `evidence`, `audit_engagements`, `audit_logs`, and `users`. Policy is permissive when `app.org_id` is unset; restricts rows to matching `organization_id` when set.
- **`withOrgContext(orgId, fn)`** in `config/database.js`: wraps a callback in a transaction with `SET LOCAL app.org_id = $1` for defense-in-depth multi-tenant isolation.
- **Automated DB backup scheduler** (`services/backupScheduler.js`): uses `node-cron` to spawn `db-backup.js` on a configurable cron schedule (`BACKUP_CRON_SCHEDULE`, default `0 2 * * *`). Audit trail written to new `backup_logs` table (migration `106_backup_logs.sql`). PM2-cluster-aware — only runs on primary worker.
- **Sentry integration**: optional `@sentry/node` init in `server.js` when `SENTRY_DSN` is set; `utils/logger.js` forwards error-level events via `captureException`/`captureMessage`.
- **Refresh token rotation**: `POST /auth/refresh` issues a new `{ accessToken, refreshToken }` pair and updates the session row in-place, invalidating the previous refresh token.
- **Concurrent session limits**: after successful login, sessions exceeding `MAX_CONCURRENT_SESSIONS` (default 10) are evicted oldest-first.
- Incoming webhook signature verification: `webhookService.verifyIncomingWebhook(secret, signature, body)` using HMAC-SHA256 + `crypto.timingSafeEqual`.
- `isDatabaseConfigured`, `pool.isConfigured`, `pool.missingConfig` exports from `config/database.js` for startup health checks.

### Changed
- `server.js` activates backup scheduler after DB confirmation; adds graceful-shutdown hook.
- `backend/package.json` adds `@sentry/node ^8.55.0` and `node-cron ^3.0.3` to `dependencies`.

### Security
- RLS policies provide row-level org isolation at the PostgreSQL layer, complementing application-level `WHERE organization_id = $1` guards.
- Refresh token rotation prevents replay attacks on stolen refresh tokens.
- Concurrent session cap limits credential-stuffing blast radius.
- Timing-safe webhook signature comparison prevents timing-oracle attacks.

---

## [3.3.0] — 2026-05-02

> **Released:** 2026-05-02

### Added
- Local DB-backed integration harness at `backend/scripts/qa-local-integration.js` for exact postcondition checks across framework adoption, control implementation, notifications, audit writes, org LLM settings, and cross-org isolation.

### Changed
- Hardened legacy backend QA scripts so they assert persisted behavior and current route contracts instead of allowing ambiguous `200 or 403` outcomes.
- RBAC QA now verifies evidence upload behavior, control-write persistence, audit-log access via `/api/v1/audit/logs`, and org LLM setting persistence.
- Endpoint smoke tests now derive tier-gating expectations from the authenticated org tier rather than treating both blocked and allowed responses as passing.
- Hardened the backend migration toolchain by rejecting unsupported migration files, rejecting duplicate SQL bodies, and defaulting checksum drift plus automatic baseline-on-error to off.
- Replaced the broken configuration-management migration with a UUID-safe SQL migration and removed duplicated TPRM schema replays from fresh installs.
- Backend startup now skips license DB lookup, reminder sweeps, AI-monitoring sync, and seed jobs when database config is intentionally absent in development, and `/health` reports a fast degraded `database:not_configured` status instead of cascading connection/auth errors.
- Passkey and SSO session rows now honor the configured refresh-token lifetime instead of hardcoding seven days, and the SSO callback now returns tokens in the URL fragment so they do not leak through query-string logging or referrers.
- Platform-admin overview now requires platform-owner authentication, audit log responses decrypt stored user emails before returning them to the UI, and QA coverage now asserts passkey email lookup, org switching session rotation, and the SSO callback fragment contract.
- Dependency updates: `@anthropic-ai/sdk` → 0.91.1, `dotenv` → 17.4.2, `openid-client` → 6.8.3, `stripe` → 22.1.0, `axios` → 1.15.2, `eslint` → 10.2.1, `lucide-react` → 1.11.0, `tailwindcss` → 4.2.4, `typescript` → 6.0.3. Added `uuid ^14.0.0` and `postcss ^8.5.10` overrides to clear moderate advisories. GitHub Actions: `softprops/action-gh-release` v3, `actions/github-script` v9.

## [3.1.0] — 2026-04-18

> **Released:** 2026-04-18
>
> Mobile push backend (Community-safe subset), Claude DX upgrades, and Playwright e2e scaffolding. Builds on the v3.0.0 security + AI quality foundation in the same PR.

### Added
- **Mobile push token lifecycle.** `POST /api/v1/push-tokens` and `DELETE /api/v1/push-tokens/:token` for iOS/Android device registration. Backed by migration `104_device_push_tokens.sql` with `UNIQUE(token)` and ownership-reassignment UPSERT semantics (security: prevents stale cross-account push delivery on shared devices).
- **Optional push provider deps.** `apn` and `firebase-admin` declared as `optionalDependencies` so the routes work in deployments where iOS or Android push is configured. Native iOS / Android source remains excluded (Pro-only).
- **Claude DX bundle.** New `CLAUDE.md` operating manual, 10 conventions in `.github/../.claude/rules/`, and 8 reusable playbooks in `.claude/commands/` (add-ai-feature, bump-version, add-migration, add-route, update-deps, investigate-ci-failure, verify-release-build, security-review).
- **Playwright e2e scaffold.** `frontend/playwright.config.ts`, `frontend/e2e/auth.spec.ts`, and `frontend/e2e/download.spec.ts` (post-release `.exe` download verification with `MZ` magic-byte check). Manual `workflow_dispatch` job in `.github/workflows/e2e.yml`.

### Security
- Pin `apn → jsonwebtoken ^9.0.2` via nested override to keep the optional push dep clear of GHSA-qwph-4952-7xr6 (algorithm-confusion in `jwt.verify`).
- Pin `node-forge >= 1.4.0` via override to clear GHSA-5m6q-g25r-mvwx and GHSA-ppp5-5v6c-4jwp from the `firebase-admin` transitive chain.

### Excluded (Pro-only)
- RevenueCat IAP, AdMob, native iOS/Android source (Info.plist, PrivacyInfo.xcprivacy), `/billing/mobile-upgrade`, and the four Pro dashboard pages remain out of this Community fork.

---

## [3.0.0] — 2026-04-18

> **Released:** 2026-04-18
>
> **MAJOR — breaking changes.** bcrypt cost increase, JWT algorithm pin, and a new `data.structured` field in every AI response envelope.

### Security (BREAKING)
- **bcrypt cost 12 → 14** at all three hash sites in `backend/src/routes/auth.js` (registration, password reset, password change). Existing user hashes are upgraded **lazily on next successful login** via `maybeUpgradePasswordHash()` — no forced password reset required, no admin action required. Migration `103_bcrypt_cost_tracking.sql` adds an optional `users.password_cost` column for observability.
- **JWT algorithm pin to HS256** at all three `jwt.verify(...)` call sites: `middleware/auth.js`, `routes/auth.js`, `services/websocketService.js`. Eliminates the algorithm-confusion attack class (none / RS256 forgery against an HMAC verifier).

### Added — AI output quality overhaul
- `services/llmSchemas.js` — 5 JSON Schemas (gap_analysis, remediation_playbook, evidence_suggestion, test_procedures, finding) with a recursive `validate()` walker that descends into nested objects and array items. Feature-key aliases registered: `evidence_suggest → evidence_suggestion`, `audit_finding_draft → finding`.
- `services/aiQualityGate.js` — `runQualityGate()` scores responses on length, control citations, framework IDs, and PII presence. Citation regex correctly handles `§` (HIPAA) and `Art.` (GDPR) prefixes (no `\b` anchor, which previously dropped these entirely).
- `services/aiExemplars/` — 5 curated `{input, output}` JSON exemplar files plus `buildFewShotBlock()` with a 5-step chain-of-thought instruction (scope → assumptions → key controls → evidence expectations → final output). `loadExemplars()` filters scanner-directive entries that lack an `output` field.
- `TASK_PROFILES` (reasoning / extraction / ideation / chat) and `FEATURE_TASK_PROFILE` (25 keys) in `llmService.js`. Resolution order: explicit caller override → org BYOK default → profile default. Exposed via `resolveModelAndTemperature()`.
- Resolved temperature now flows through `chat()` / `chatStream()` and into every provider (Claude, OpenAI, Grok, Gemini, Groq, Ollama) for both streaming and non-streaming calls.
- One-shot retry with Ajv-style error injection in `aiHandler()`. On schema validation failure the formatted error list is exposed to the feature function via `req._aiCorrectionHint` and the call is retried once.
- Forced provider JSON mode when a feature has a registered schema: OpenAI / Grok / Groq use `response_format: { type: 'json_object' }`; Gemini uses `responseMimeType: 'application/json'`; Ollama uses `format: 'json'`. Claude stays on the schema+retry guard.

### Changed (BREAKING)
- AI response envelope now includes `data.structured` (the validated JSON object, or `null` when the response failed schema validation), `data.taskProfile`, and `data.qualityErrors`. Existing `data.result` and `data.feature` / `data.provider` / `data.model` fields are unchanged.

### Added — Frontend safe rendering
- `frontend/src/components/ai/MarkdownContent.tsx` — pure-JSX markdown renderer. **Never** uses `dangerouslySetInnerHTML`. URL allow-list restricted to `http`, `https`, `mailto`, `tel`; other schemes render as plain text. Supports headings, bold/italic/code, ordered + unordered lists, fenced code blocks, and links.
- `frontend/src/components/ai/StructuredOutput.tsx` — semantic, accessible renderer for the new `data.structured` field. Readiness progress bar (a11y `role="progressbar"`), severity-chipped gap cards, numbered playbook steps, interactive test-procedure checklist, structured finding (criteria/condition/cause/effect/recommendation). Uses `<ul role="list">` / `<li role="listitem">` so screen readers announce row counts.
- Migrated `AICopilot.tsx` to render assistant messages via `MarkdownContent`.

### Added — Database migrations
- `102_ai_response_structured.sql` — adds `ai_decision_log.structured JSONB` for persisting the validated structured envelope alongside the raw result hash.
- `103_bcrypt_cost_tracking.sql` — adds `users.password_cost SMALLINT` for observability of the lazy bcrypt rehash rollout.
- `104_device_push_tokens.sql` — `device_push_tokens` table with `UNIQUE(token)` from the start (security: prevents the `(user_id, token)` dual-key class of cross-account leak).

### Added — Test scaffolding
- Backend Jest scaffold (`jest.config.js`, `__tests__/`). Initial 23-test suite covers schema validator, quality gate (with the §/Art. regex bug fix), exemplar loader, JWT HS256 pin, and bcrypt cost detection. The full upstream 62-test suite will be ported in batches.

### Migration guide for v3.0.0
- **bcrypt cost** — no admin action required. Hashes upgrade on login. The first 90 days of CPU usage will tick up by ~2–3% on the auth path; this is expected.
- **JWT pin** — no client changes required. Tokens issued by this server have always been HS256; the pin only affects accept-side behavior.
- **Response envelope** — clients that destructure `data.result` continue to work. Clients that want structured rendering should switch to `data.structured` and fall back to `data.result` when it is `null`.

---

## [2.8.6] — 2026-04-18

> **Released:** 2026-04-18

### Security
- Bump `hono` to ^4.12.14 in backend dependencies and overrides to address GHSA-458j-xx4x-4375 (improper JSX attribute name handling allowing HTML injection in `hono/jsx` SSR).
- Bump `sanitize-html` to ^2.17.3 in backend to address GHSA-9mrh-v2v3-xpfm (allowedTags bypass via entity-decoded text in nonTextTags elements).

### Changed
- Bump `pdfkit` to ^0.18.0 in backend.
- Bump `@anthropic-ai/sdk` to ^0.90.0 in backend (verified against existing `Anthropic`/`messages.create` usage in `services/llmService.js`).
- Bump `next` to 16.2.4 and `eslint-config-next` to ^16.2.4 in frontend.
- Fix Linux AppImage smoke test, consolidate safe dependency PR updates, and clear security audit failures ([#128](https://github.com/sherifconteh-collab/ai-grc-platform/pull/128)) — @Copilot
- Update code based on latest release notes, sync with main, and apply all open dependency PRs ([#116](https://github.com/sherifconteh-collab/ai-grc-platform/pull/116)) — @Copilot
- chore(deps): apply all open dependency PRs — Express 4→5, stripe 21→22, zod 3→4, @modelcontextprotocol/sdk 1.28→1.29, next 16.2.1→16.2.2, eslint-config-next 16.2.1→16.2.2, @types/node ^22→^25.5.2, eslint 9→10, @xmldom/xmldom 0.8.11→0.8.12 ([#107](https://github.com/sherifconteh-collab/ai-grc-platform/pull/107), [#119](https://github.com/sherifconteh-collab/ai-grc-platform/pull/119), [#120](https://github.com/sherifconteh-collab/ai-grc-platform/pull/120), [#121](https://github.com/sherifconteh-collab/ai-grc-platform/pull/121), [#122](https://github.com/sherifconteh-collab/ai-grc-platform/pull/122), [#123](https://github.com/sherifconteh-collab/ai-grc-platform/pull/123), [#124](https://github.com/sherifconteh-collab/ai-grc-platform/pull/124), [#125](https://github.com/sherifconteh-collab/ai-grc-platform/pull/125), [#126](https://github.com/sherifconteh-collab/ai-grc-platform/pull/126)) — @Copilot
- chore: incorporate dependency PRs, fix security vulnerabilities, add CI code quality ([#117](https://github.com/sherifconteh-collab/ai-grc-platform/pull/117)) — @Copilot
- chore(deps): resolve dependabot PRs and sync ControlWeave upstream fixes ([#115](https://github.com/sherifconteh-collab/ai-grc-platform/pull/115)) — @Copilot
- Sync ControlWeave dashboard overview support into the community backend so the existing dashboard page can load its combined stats/activity/trend payload.
- Decrypt middleware-hydrated user email values so authenticated backend code paths and dashboard activity responses no longer surface encrypted email envelopes.

### Removed
- Delete duplicate documentation files `QUICK_START.md` and `GITHUB_SETUP.md` (consolidated into `QUICKSTART.md` and `GITHUB_SETUP_GUIDE.md` respectively); update README links accordingly.

## [2.8.5] — 2026-03-30

> **Released:** 2026-03-30

### Changed
- Bump axios to ^1.14.0 in both backend and frontend ([#106](https://github.com/sherifconteh-collab/ai-grc-platform/pull/106), [#113](https://github.com/sherifconteh-collab/ai-grc-platform/pull/113))
- Bump @modelcontextprotocol/sdk to ^1.28.0 in backend ([#112](https://github.com/sherifconteh-collab/ai-grc-platform/pull/112))
- Bump stripe to ^21.0.1 in backend ([#110](https://github.com/sherifconteh-collab/ai-grc-platform/pull/110))
- Remove unused geoip-lite dependency from backend (was incompatible with Node >=20 target)
- Bump lucide-react to ^1.7.0 in frontend ([#111](https://github.com/sherifconteh-collab/ai-grc-platform/pull/111))
- Bump recharts to ^3.8.1 in frontend with DashboardCharts type fixes ([#114](https://github.com/sherifconteh-collab/ai-grc-platform/pull/114))
- Bump TypeScript to 6.0.2 in frontend ([#109](https://github.com/sherifconteh-collab/ai-grc-platform/pull/109))
- Wire dashboard `getRecentActivity` client to pass query params to the existing `/dashboard/recent-activity` endpoint (backend supports `limit` only)

### Fixed
- Fix auth `getUserById` not decrypting encrypted email fields, causing ciphertext to appear in `/me` responses when PII encryption is active (synced from ControlWeave 2.8.10)
- Harden health endpoint to return generic "Database unavailable" instead of raw error messages (synced from ControlWeave)
- Fix platform admin provisioning to preserve existing passwords on restart when `PLATFORM_ADMIN_PASSWORD` env var is not set, instead of overwriting with a generated password (synced from ControlWeave)

## [2.8.4] — 2026-03-29

> **Released:** 2026-03-29

### Fixed
- Fix self-hosted installs defaulting to Pro by making Community Edition the server default until a valid license is activated.
- Fix the self-hosted root route opening on the public marketing page by routing unauthenticated users into an app-first sign-in and account-creation experience.
- Fix organization invite links in self-hosted deployments by adding a dedicated `/invite` acceptance flow that validates the token, creates the user account, and signs the invited user into the app.
- Fix noisy updater errors in local unpacked desktop validation runs by skipping auto-update checks when `app-update.yml` is not present.

### Changed
- Registration now follows the edition already active on the self-hosted server instead of presenting hosted Stripe tier selection during community/self-hosted signup.

## [2.8.3] — 2026-03-29

> **Released:** 2026-03-29

### Fixed
- Fix packaged desktop startup on Windows by shipping embedded PostgreSQL spawn targets outside `app.asar`, packaging backend runtime dependencies, and bundling the standalone Next.js runtime dependencies required by the desktop frontend server.
- Fix legacy desktop upgrade paths by reconciling older schema variants before normal migrations run, normalizing non-UTF8 migration input for older Windows desktop databases, and aligning TPRM migrations/routes with legacy table shapes.
- Fix packaged backend startup by generating desktop-scoped `JWT_SECRET`, `ENCRYPTION_KEY`, and `HMAC_KEY` values automatically and by skipping assessment-procedure seeding when no compatible packaged seed script is present.
- Fix packaged startup warnings from `express-rate-limit` by switching direct route limiters to IPv6-safe key generation.

### Changed
- Add packaged runtime preflight validation for embedded PostgreSQL binaries and required backend resources before desktop startup continues.
- Force UTF-8 initialization for new embedded PostgreSQL desktop clusters.
- Add macOS `.app` and Linux AppImage smoke tests to the desktop release workflow so packaged regressions are caught before GitHub release assets are published.

## [2.8.2] — 2026-03-28

> **Released:** 2026-03-28

### Fixed
- Fix Windows `.exe` smoke test timeout: validate bundled resources without starting embedded PostgreSQL, backend, or frontend servers in CI.

## [2.8.1] — 2026-03-28

> **Released:** 2026-03-28

### Fixed
- Fix Windows `.exe` desktop build job hanging for 6 hours in CI by adding job-level timeouts (Windows: 30 min, macOS/Linux: 20 min), step-level timeout on smoke test, and script-level 120-second process timeout.

## [2.8.0] — 2026-03-27

> **Released:** 2026-03-27

### Overview
- AI-code security hardening, backend ESLint enablement, ReDoS dependency remediation, frontend viewport support, and staging-environment documentation updates.

### New Features
- Backend ESLint configuration
- Staging environment documentation

### Added
- Backend ESLint configuration (`backend/eslint.config.js`) using flat config format with ESLint 9.x and `globals` for Node.js environment declarations.
- `STAGING_ENVIRONMENT.md` guide covering deployment architecture, environment variables, Docker-based local staging setup, and promotion workflow.

### Fixed
- Backend linting stays on ESLint 9.x flat config after the initial configuration was corrected during review.
- `globals` import usage is documented inline for editor-tooling clarity.
- Staging-environment tables render consistently in Markdown.

### Security
- `path-to-regexp` bumped to `0.1.13` for Express and `8.4.0` for `router`, resolving HIGH-severity ReDoS advisories in backend routing dependencies.
- Structured Express error handling now returns explicit client messages for 4xx responses while preventing 5xx internal-detail leakage from `server.js`.
- Frontend `layout.tsx` now exports mobile viewport metadata for proper scaling on small screens.

## [2.7.3] — 2026-03-26

> **Released:** 2026-03-26

### Overview
- Restores the missing v2.7.3 release entry and enriches retroactive release-note metadata for traceability and consistency.

### Changed
- Restored the v2.7.3 entry from a single-line placeholder to a fully detailed retroactive release-note summary.
- Release dates were added to documentation file headings.
- Internal release metadata was enriched with tag and release-branch fields for traceability.

---

## [2.7.2] — 2026-03-26

> **Released:** 2026-03-26

### Overview
- Improves release-notes automation quality and retroactively cleans up earlier generated entries so they match the detail level of hand-written notes.

### Changed
- Release-notes auto-generation now strips redundant type-prefix verbs and capitalizes 30+ GRC/tech acronyms.
- Auto-generated overview now handles singular/plural wording correctly and uses an Oxford comma when summarizing categories.
- Auto-generated release titles are derived from change categories and applied consistently to release-note headings.
- Conventional commit regex synced between release-notes and branch-naming workflows — added `migration` and `test` types.
- American English normalization applied across workflow files.

---

## [2.7.1] — 2026-03-26

> **Released:** 2026-03-26

### Added
- TEVV-API: 4 new behavioral tests — route `require()` + `.stack` verification, auth middleware import check, `module.exports` verification, frontend `api.ts` client coverage.
- TEVV-DB: Migration file SQL keyword validation.
- TEVV-UI: 7 new page-level tests covering `ai-security`, `assets`, `plot4ai`, `organization`, `my-organizations`, `report-issue`, and all 9 CMDB sub-pages.

### Changed
- Removed duplicate `security-reports-export.yml` and `security-reports-stig-quarterly.yml` workflows.
- Merged `sync-wiki.yml` and `wiki-health-check.yml` into `docs-pipeline.yml` with preflight routing.

### Fixed
- `security-pipeline.yml`: CodeQL language identifier corrected (`javascript` → `javascript-typescript`); `npm install` → `npm ci`.
- `codeql.yml`: Narrowed triggers to `schedule`/`workflow_dispatch` only.

---

## [2.7.0] — 2026-03-26

> **Released:** 2026-03-26

### Added
- NIST AI 800-4 compliance-layer monitoring with cross-feature navigation cards across 8 dashboard pages.
- `stateAiLawsAPI` added to frontend `api.ts` closing coverage gap on 4 backend routes.
- `validateCategorySync()` startup guard comparing DB CHECK constraints against JS constants.

### Fixed
- AI Monitoring and AI Governance sidebar visibility corrected — wrong `isVisible` gate and permission (`settings.manage` → `ai.use`).
- Division-by-zero guard added to `coverage_percentage` calculation.

---

## [2.6.0] — 2026-03-26

> **Released:** 2026-03-26

### Added
- Quantized GGUF model support for Ollama — configurable quantization levels for smaller memory footprints and faster local AI inference.

### Fixed
- Stale tier names on `/privacy` page.
- Missing `next/link` import and React type declarations in frontend components.

### Security
- `picomatch` upgraded to `2.3.2` (HIGH-severity ReDoS); `tinyglobby` updated to `4.0.4` in frontend.

---

## [2.5.0] — 2026-03-25

> **Released:** 2026-03-25

### Added
- Field-level AES-256-GCM encryption for user email addresses with HMAC-SHA-384 searchable index (migration 101).
- Startup-time CNSA Suite 1.0 encryption posture audit; hard-fails in production on compliance violations.
- Centralized password policy (`passwordPolicy.js`) with minimum length increased to 15 characters and complexity rules.
- Per-organization SMTP configuration via `organization_settings` table; falls back to env vars → platform settings.

### Changed
- Email lookups use `email_hash` column (HMAC-SHA-384) for O(1) lookup with lazy backfill on login.
- All email reads call `decrypt()`, all writes call `encrypt()` + `hashForLookup()`.
- Notification email sending now passes `orgId` through for per-org SMTP resolution.
- Frontend register page updated to enforce 15-character minimum password.

### Security
- CNSA Suite 1.0 compliance: encryption key-length check derives from actual key material.
- Register and accept-invite endpoints check both HMAC-hashed and unmigrated plain-text email rows to prevent duplicate accounts.

---

## [2.4.4] — 2026-03-22

> **Released:** 2026-03-22

### Fixed
- fix: make Windows Authenticode signing optional when secrets are not configured — unsigned builds now succeed with a warning instead of failing ([#85](https://github.com/sherifconteh-collab/ai-grc-platform/pull/85)) — @Copilot
- fix: synchronise all package versions to 2.4.4 (electron was behind at 2.4.2) — @Copilot

### Changed
- fix: wire community→paid license upgrade flow end-to-end + sync with ControlWeave public mirror ([#83](https://github.com/sherifconteh-collab/ai-grc-platform/pull/83)) — @Copilot
- fix: bump electron version to 2.4.2 to match release notes ([#82](https://github.com/sherifconteh-collab/ai-grc-platform/pull/82)) — @Copilot
- Sync with ControlWeave public repo — v2.4.2 + add missing dashboard pages ([#79](https://github.com/sherifconteh-collab/ai-grc-platform/pull/79)) — @Copilot

---

## [2.4.2] — 2026-03-20

> **Released:** 2026-03-20


### Added

#### 🔒 AI Security Hub

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

Security fixes are applied across all tiers. The following improvements shipped in this release to harden the platform against identified vulnerabilities.

- Consolidated AI security view with six GRC-native pillars: OWASP Top 10 for LLMs, NIST AI RMF alignment, EU AI Act readiness, PLOT4ai threat modeling, AI supply-chain risk, and agentic AI (AIUC-1) certification status.


> 💡 **Action required:** Update to this version to benefit from all security patches.
### Fixed
- Community edition license label corrected: MIT → AGPL v3.
- Settings/billing page broken links and incorrect Gemini model name (`gemini-2.5-pro`).
- Pricing page: Enterprise "Contact Sales" now routes to `/contact`; removed CLA gate.
- Community mirror: fixed server startup crash, missing migrations, and self-hosted install guide.
- Toast UX hardened across dashboard pages.

### Changed
- All rate limiters consolidated to use `createRateLimiter` — removes direct `express-rate-limit` imports.
- AI Analysis and Regulatory News moved to community tier (no longer restricted to pro).
- AI Threat Library (PLOT4ai) moved to community tier.
- New AI Security hub added to sidebar (enterprise tier).
- Platform-level LLM fallback keys removed from AI status endpoint (BYOK-only for community).
- `socket.io-parser` pinned to 4.2.6 via overrides for frontend and backend.
- Canonical documentation map added; release notes, security checks, and tier marketing aligned.
- Release notes workflow now auto-triggers on push to `main` with patch version auto-increment.
- fix: CLA workflow — use `contains` instead of `startsWith`, add `recheck` support ([#80](https://github.com/sherifconteh-collab/ai-grc-platform/pull/80)) — @Copilot

---

### Added

#### 📋 AIUC-1 Agentic AI Certification Framework (v2.4.0)

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

ControlWeave supports **25+ compliance frameworks** out of the box. Community-tier organizations can activate up to 2 frameworks simultaneously and benefit from automatic crosswalk mappings between them.

- **`seed-aiuc1-framework.js`** — New seed script adding AIUC-1 as a supported compliance framework in ControlWeave. AIUC-1 is the first independently-audited certification standard purpose-built for agentic (autonomous) AI systems, developed by the Artificial Intelligence Underwriting Company (AIUC) with Schellman as the first accredited auditor.
- **31 controls** across six risk domains: Data & Privacy (DP-1–DP-6), Security (SEC-1–SEC-6), Safety (SAF-1–SAF-5), Reliability (REL-1–REL-5), Accountability (ACC-1–ACC-5), Societal Impact (SOC-1–SOC-5).
- **Crosswalk mappings** to NIST AI RMF 1.0, EU AI Act 2024, and ISO/IEC 42001:2023. OWASP Agentic AI Top 10 crosswalks included when that framework is pre-seeded.
> 🔗 **Crosswalk mapping** automatically surfaces overlapping controls across frameworks so you comply once and satisfy many.

- AIUC-1 added to `seed-frameworks.js` framework list with 13 core crosswalk pairs to existing AI governance frameworks.

- **AI Governance check** (`llmService.js`) updated to include `aiuc_1` alongside `eu_ai_act`, `nist_ai_rmf`, `iso_42001`, and `iso_42005`. Analysis prompt extended with AIUC-1 readiness assessment across all six domains.
- **Enterprise tier** — AIUC-1 gated at enterprise tier consistent with its use case (organizations deploying autonomous AI agents at scale).
- `npm run seed:aiuc1` — new seed script entry in `backend/package.json`.

> 💡 **Getting started:** Go to *Frameworks* in the sidebar → click *Activate* on any framework to begin.
#### 🔔 Self-Service Community License Generation & Admin Notification (v2.3.3)

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

**Notifications** keep your team aware of control status changes, assessment completions, and approaching due dates — delivered in-app and optionally via email.

- `licenseService.js`: added `generateCommunityKey(licensee, seats)` — generates a local RSA-2048 keypair, signs a community-tier JWT (perpetual, no `exp`), returns `{ licenseKey, publicKey }`. Private key is discarded after signing.
- `licenseService.js`: added `setLocalPublicKey(pem)` — stores a PEM public key in-module as fallback when `CONTROLWEAVE_LICENSE_PUBKEY` env var is not set. Used to verify self-generated keys.
- Migration `097_server_license_pubkey.sql`: adds `local_public_key TEXT` column to `server_license` — stores the public key from `generate-community` so self-signed keys survive server restarts without env var changes.
- New endpoint `POST /api/v1/license/generate-community` (platform owner only): generates, activates, and persists a community license key in one step.

> 💡 **Getting started:** Click the bell icon in the top-right corner to view and manage notifications.
#### 🔌 Community License Key Support & Self-Hosted License API (v2.3.2)

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

The **REST API** follows OpenAPI 3.1 and is fully documented at `/docs/openapi.yaml`. Every endpoint requires a JWT bearer token and respects your organization's tier limits.

- `licenseService.js`: Added `'community'` to `VALID_TIERS` — community-tier JWTs are now accepted by `validateLicenseKey()`.
- `edition.js`: Added `community: 'community'` to `LICENSE_TIER_TO_EDITION` — startup validation (`validateEdition()`) now correctly maps a community license to the community edition.
- New route `backend/src/routes/license.js` (`@tier: community`): provides `GET /api/v1/license` (current edition + persistence status) and `POST /api/v1/license/activate` (runtime license key activation with audit log).
> 🗂️ **Audit trail** entries are immutable and include the acting user, timestamp, affected resource, and change delta.

- Migration `096_server_license.sql`: new `server_license` table stores the activated key so it survives restarts.
- `server.js`: new `ensureLicenseFromDb()` startup function loads the DB-persisted license key and restores the edition automatically on restart.
- Frontend: `licenseAPI.getInfo()` and `licenseAPI.activate(key)` added to `src/lib/api.ts`.

> 💡 **Getting started:** See `docs/openapi.yaml` or run the local dev server and visit `http://localhost:3001/api-docs`.

## [2.3.0] — 2026-03-18

> **Released:** 2026-03-18

### Changed
- Fix Security Checks and Build & Release workflow failures ([#77](https://github.com/sherifconteh-collab/ai-grc-platform/pull/77)) — @Copilot
- Harden desktop startup and align Electron packaging with Next.js build output ([#74](https://github.com/sherifconteh-collab/ai-grc-platform/pull/74)) — @Copilot
- Merge PR #70 (desktop startup hardening) and address review feedback ([#73](https://github.com/sherifconteh-collab/ai-grc-platform/pull/73)) — @Copilot
- Sync shared files with the latest public ControlWeave commit ([#71](https://github.com/sherifconteh-collab/ai-grc-platform/pull/71)) — @Copilot
- Point all paid-tier links to controlweave.com; clarify repo is community/self-hosted only ([#55](https://github.com/sherifconteh-collab/ai-grc-platform/pull/55)) — @Copilot

## [2.2.0] — 2026-03-15

> **Released:** 2026-03-15

### Changed
- Fix README inaccuracies and regenerate electron lock file to fix desktop app build ([#53](https://github.com/sherifconteh-collab/ai-grc-platform/pull/53)) — @Copilot
- Add missing frontend components to fix desktop app build ([#52](https://github.com/sherifconteh-collab/ai-grc-platform/pull/52)) — @Copilot
- ci: auto-release desktop installers on PR merge to main ([#51](https://github.com/sherifconteh-collab/ai-grc-platform/pull/51)) — @Copilot
- Fix RELEASE_NOTES.md versioning/tiers, implement BYOK AI infrastructure, remove platform admin LLM page ([#49](https://github.com/sherifconteh-collab/ai-grc-platform/pull/49)) — @Copilot

### Fixed
- Regenerated `electron/package-lock.json` to include `electron-updater` and transitive dependencies — fixes all desktop build failures
- README: corrected framework/control count, removed false AI rate limit claim, fixed MCP code example, fixed tier names, added Desktop deployment option
- SDK README: corrected tier name from "utilities" to "govcloud"

## [2.1.0] — 2026-03-14

> **Released:** 2026-03-14

### Added

#### 🔵 RMF Lifecycle (NIST SP 800-37 Rev 2)

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

The **RMF Lifecycle** module walks your team through the full NIST SP 800-37 Rev 2 process — from system categorization through authorization and continuous monitoring — without leaving ControlWeave.

- Full RMF lifecycle dashboard with 7-step tracking: Prepare → Categorize → Select → Implement → Assess → Authorize → Monitor
- RMF packages linked to organization systems via nullable FK to `organization_systems`
- Authorization decision recording (ATO / DATO / IATT / Denial) with automatic deactivation of prior decisions
- Step transition history with audit trail (user, timestamp, notes, artifacts)
> 🗂️ **Audit trail** entries are immutable and include the acting user, timestamp, affected resource, and change delta.

- CIA triad impact level tracking (Low / Moderate / High) per system categorization
- Sidebar entry gated on NIST 800-53, NIST 800-171, or CMMC 2.0 framework selection
- Migration 085: `rmf_packages`, `rmf_step_history`, `rmf_authorization_decisions` tables with CHECK constraints


> 💡 **Getting started:** Navigate to *RMF Lifecycle* in the sidebar (visible once you activate NIST 800-53, NIST 800-171, or CMMC 2.0).
#### 🤖 AI Platform

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

ControlWeave ships with a **built-in AI layer** that any user can activate with their own API key (BYOK). Self-hosted deployments have **unlimited AI requests** across gap analysis, policy generation, crosswalk optimization, compliance forecasting, and remediation playbooks.

- AI Copilot — org-aware conversational assistant with 25+ analysis features (gap analysis, compliance forecast, etc.)
> 🎯 **Gap analysis** compares your current implementation status against a target framework baseline and lists missing controls.

- Per-framework LLM guardrails for BYOK configurations
- AI Governance module — governance dashboard for AI risk management


> 💡 **Getting started:** Go to *Settings* → *LLM Configuration* → enter your API key for Anthropic, OpenAI, Gemini, Grok, Groq, or Ollama.
#### 📋 Compliance Frameworks

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

ControlWeave supports **25+ compliance frameworks** out of the box. Community-tier organizations can activate up to 2 frameworks simultaneously and benefit from automatic crosswalk mappings between them.

- CMMC 2.0 framework module with crosswalk mappings
> 🔗 **Crosswalk mapping** automatically surfaces overlapping controls across frameworks so you comply once and satisfy many.

- HIPAA/HITECH framework module
- MAESTRO framework — 16 attack class controls for AI security
- ISO/IEC AI standards coverage: 23894, 38507, 22989, 23053, 5259, TR 24027, TR 24028, TR 24368
- OWASP Top 10:2025 + NIST AI guidance implementation
- Financial Services compliance workspace
- EU AI Act Article 17 compliance checklist enhancements


> 💡 **Getting started:** Go to *Frameworks* in the sidebar → click *Activate* on any framework to begin.
#### 🔒 Security & Risk Management

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

Security fixes are applied across all tiers. The following improvements shipped in this release to harden the platform against identified vulnerabilities.

- PII data labeling and classification for evidence uploads
> 📎 **Evidence** can be uploaded as files (PDF, DOCX, XLSX, images) or linked as external URLs and is versioned automatically.

- Zero Trust Architecture implementation guide (NIST SP 800-207)


> 💡 **Action required:** Update to this version to benefit from all security patches.
#### 🚀 CI/CD & Release Management

> ✅ **Tier availability:** Community · Pro · Enterprise · Gov Cloud

**CI/CD and Release Management** improvements keep the development pipeline reliable and auditable — branch naming enforcement, automated release notes, and hardened security scanning.

- CM branch naming convention enforcement via GitHub Actions (`<type>/CW-<number>/<short-desc>`)
- Release workflow — tag-triggered GitHub Release creation from CHANGELOG.md
- Docs pipeline automation — screenshots, quality checklist, auto-close
- CodeQL v4 upgrade with dedicated scanning workflow
- Gitleaks configuration for secrets detection (with false positive handling)
- Container security scan pipeline fixes
- IP hygiene CI checks for marketing copy


> 💡 **Getting started:** See `.github/workflows/` for the full pipeline definitions.
### Changed
- Fix broken pricing links, update license to AGPL-3.0, fix README badges ([#47](https://github.com/sherifconteh-collab/ai-grc-platform/pull/47)) — @Copilot
- feat: bundle PostgreSQL + auto-migrate in Electron desktop installer ([#43](https://github.com/sherifconteh-collab/ai-grc-platform/pull/43)) — @Copilot
- feat: package app as downloadable desktop installer (Electron) ([#41](https://github.com/sherifconteh-collab/ai-grc-platform/pull/41)) — @Copilot
- CI: auto-update docs on merge, NIST 800-160 security gates, SBOM/AIBOM generation ([#39](https://github.com/sherifconteh-collab/ai-grc-platform/pull/39)) — @Copilot
- RMF step tracking is now observational only (not a deployment gate), consistent with NIST SP 800-37 philosophy
- Auth `/me` endpoint now returns `framework_codes` array for client-side feature gating
- Trial period updated from 7 to 14 days across all references
- Branding updated to "From Policy to Proof"
- Enterprise tier framework limit bumped to 20
- Dashboard sidebar reorganized with framework-gated entries (RMF Lifecycle, Auditor Workspace)
- Pricing tiers restructured: Community / Pro / Enterprise / Gov Cloud
- `console.error` replaced with structured logger across all backend routes

### Fixed
- Production build failure — `useSearchParams()` missing Suspense boundary in `register/page.tsx`
- Demo login credentials — passwords updated to comply with 12-char minimum policy
- Authentication middleware — resilient to missing `feature_overrides` column, non-fatal trial check failures
- Deployment configuration — correct builders, `startCommand`, PORT configuration, standalone runtime compatibility
- Docker frontend build — bake correct `NEXT_PUBLIC_API_URL` via `.env.production`
- Pagination offset bug returning duplicate records on page 2+
- Pro tier incorrectly showing unlimited frameworks
- Menu path consistency: Settings → External Contacts
- Sidebar rail full-height with internal scroll
- CW emblem centering within branding
- Aria-current logic in Breadcrumbs and format-safe date parsing
- Vulnerability suppression — removed hardcoded MEDIUM severity filter so accepted items at any severity are hidden
- IP hygiene CI failures from marketing copy
- SARIF upload gracefully skipped when GitHub Code Scanning is not enabled
- `articles` variable renamed to `articleRequirements` for clarity in EU AI Act page
- Missing `keywords` property in `soc-2/page.tsx` metadata restored

### Security
- **12-finding security audit remediation:**
  - Permission escalation — enforced `assessments.write` / `settings.write` on 10 organization mutation routes
  - Open redirect — validated Stripe billing `returnUrl` against allowlist
  - Multer DoS — added file size (50 MB) and file count (10) limits
  - RAG error leakage — sanitized internal error messages in AI responses
  - Billing webhook disclosure — masked internal errors in Stripe webhook handler
  - Billing rate limiting — per-IP throttling on payment endpoints
  - ILIKE wildcard injection — escape `%` and `_` in user-supplied SQL LIKE patterns
  - Portal session returnUrl — restrict to configured `FRONTEND_URL`
  - Threat intelligence filtering — sanitize output before returning to client
  - Frontend `alert()` replaced with inline error messages
  - Reasoning memory cache cap — prevent unbounded memory growth
  - Multi-agent timeout — enforce configurable execution deadline
  - Model router stats cap — prevent stats object from growing without bound
- CM branch naming enforcement — regex validation on all PRs and pushes (excludes `main`, `staging`, `release/*`)
- Multi-layer edition security to prevent community bypass of Pro features
- Hardened security pipeline: removed 3 redundant workflows, consolidated into single enhanced pipeline
- Pruned 144 stale remote branches for repository hygiene



---

## [2.0.0] — 2026-02-18

> **Released:** 2026-02-18


### Added
- NERC CIP framework module: initial control library with 47 requirements mapped to NIST 800-53 Rev. 5
- Feature gating system: tiered access control tied to pricing plan (Community / Pro / Enterprise / Gov Cloud)
- EU AI Act Article 17 compliance checklist: 22-point evidence collection workflow
> 📎 **Evidence** can be uploaded as files (PDF, DOCX, XLSX, images) or linked as external URLs and is versioned automatically.

- PostgreSQL 18 schema: `evidence_items`, `control_mappings`, `audit_events` tables
- GitHub Actions CI pipeline: lint + test on push to `main` and `develop`

### Changed
- Pricing tiers revised: $179 / $799 / $2,999 per month (previously $149 / $699 / $2,499)
- Dashboard navigation restructured: Controls → Evidence → Reports → Settings
> 📎 **Evidence** can be uploaded as files (PDF, DOCX, XLSX, images) or linked as external URLs and is versioned automatically.

- NIST AI RMF mapping updated to align with January 2026 NIST publication errata

### Fixed
- Evidence upload widget: file size validation now correctly rejects files > 50MB
- Control status badge: no longer shows "Unknown" when evidence count = 0



---

## [1.1.1] — 2026-02-05

> **Released:** 2026-02-05


### Fixed
- Database migration script: resolved foreign key constraint error on `framework_controls` table
- API route `/api/v1/controls`: corrected pagination offset bug returning duplicate records on page 2+



---

## [1.1.0] — 2026-01-22

> **Released:** 2026-01-22


### Added
- NIST 800-53 Rev. 5 full control library: 1,007 controls with baseline overlays (Low / Moderate / High)
- Evidence ingestion pipeline: bulk upload via CSV with field mapping UI
> 📎 **Evidence** can be uploaded as files (PDF, DOCX, XLSX, images) or linked as external URLs and is versioned automatically.

- Audit trail: immutable log of all evidence submissions, status changes, and user actions
> 🗂️ **Audit trail** entries are immutable and include the acting user, timestamp, affected resource, and change delta.

- User roles: Admin, ISSE, Auditor, Read-Only with RBAC enforcement at API layer
> 🛡️ **RBAC** is enforced at the API layer — every endpoint checks the caller's role permissions before returning data.

- Branding assets: ControlWeave logo, color palette (#0D1B2A / #2E75B6), favicon

### Changed
- API authentication: migrated from API key to OAuth 2.0 with JWT
- Evidence status workflow: Pending → Under Review → Accepted / Rejected (previously binary)
> 📎 **Evidence** can be uploaded as files (PDF, DOCX, XLSX, images) or linked as external URLs and is versioned automatically.


### Deprecated
- Legacy CSV import format (v1): will be removed in v2.0.0

### Security
- Implemented field-level encryption for PII in `user_profiles` table
- Rate limiting added to all public API endpoints: 100 req/min per IP



---

## [1.0.0] — 2026-01-05

> **Released:** 2026-01-05


### Added
- Initial project scaffolding: Next.js frontend, Node.js API, PostgreSQL database
- NIST AI RMF framework: Govern, Map, Measure, Manage categories with evidence placeholders
> 📎 **Evidence** can be uploaded as files (PDF, DOCX, XLSX, images) or linked as external URLs and is versioned automatically.

- Basic dashboard: control status overview, evidence count, completion percentage
> 📎 **Evidence** can be uploaded as files (PDF, DOCX, XLSX, images) or linked as external URLs and is versioned automatically.

- Authentication: email/password login with bcrypt hashing
- VS Code dev environment: ESLint, Prettier, Husky pre-commit hooks configured
- README.md: project overview, setup instructions, environment variable reference



---

<!-- Generated by generate-public-release-notes.js on 2026-03-14T19:45:21.798Z -->
