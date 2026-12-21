# Personal home scorecards

The bottom of the home page (**My Work**) holds a row of scorecards each person
chooses for themselves. Each card shows one recorded measure, such as open
risks or control coverage, with how it is calculated.

## Choosing cards

Open **Customize scorecards** to add, remove, reorder or resize cards (12 at
most). A card can show a number, a bar with the number, or a small table of the
aggregate values. You can set a personal reference value; the card then says
whether the measure is at or above it. That reference is for you only and is
not an acceptance decision.

**Role template** fills the draft with a starting set (executive, ISSM,
auditor or engineer). Nothing is saved until you choose **Save personal layout**. If you saved
the layout in another tab since you opened it, saving is refused and you are
asked to reload, so one tab cannot silently overwrite the other.

People with `settings.manage` can choose **Publish optional organization
defaults**. Anyone can preview that default with **Use organization defaults**
and save it as their own; it never replaces a personal layout on its own.

## Available measures

You only see the measures your role can already read elsewhere in ControlWeave.

| Measure | Permission | What it counts |
|---|---|---|
| Applicable control coverage | `controls.read` | Implemented, verified and crosswalk-satisfied controls out of in-scope controls, excluding not applicable |
| Open risks | `risks.read` | Risks whose status is not closed |
| Open POA&M items | `controls.read` | Open, in-progress and auditor-rejected items |
| Unresolved vulnerability findings | `assets.read` | Open and in-progress findings, by recorded severity |
| Asset ownership and classification | `assets.read` | Assets with an active owner in your organization and a classification, out of all recorded assets |
| Control health | `controls.read` | Average control health score (the same scoring as **Control health**), up to 5,000 controls |
| Audit readiness | `assessments.read` | Finalized workpapers out of all workpapers in one engagement you choose |
| Assigned tasks | `dashboard.read` | The items on your My Work list, with overdue, due this week and approvals |

## Filters

Some cards take filters. Open risks, open POA&M items, vulnerability findings
and asset coverage accept a date range of at most 366 days on the record's
stored date (creation date, or detection date for findings). This selects
current records by date; it does not show what the status was on those dates.
Vulnerability findings and asset coverage can also be limited to one system or
environment. Audit readiness needs one engagement before it shows a value.

## What the cards are not

Every value is calculated when the card loads, from what has been recorded.
There is no historical comparison and no shared cache. A card that cannot be
calculated says so instead of showing zero.

## API

| Method and path | Purpose |
|---|---|
| `GET /api/v1/home-dashboard` | Your layout, its revision, the measures you can use, and any organization default |
| `PUT /api/v1/home-dashboard` | Save your layout; send `expected_revision` from the last read |
| `GET /api/v1/home-dashboard/metrics/:metric` | One measure, with optional `from`, `to`, `environment_id` or `engagement_id` |
| `GET /api/v1/home-dashboard/options/:kind` | Environments or engagements to choose from, with an optional `search` |
| `PUT /api/v1/home-dashboard/defaults` | Publish the organization default (`settings.manage`) |

Layouts are stored in `dashboard_views`, one personal row per person, so no
migration is needed.
