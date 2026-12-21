// @tier: community
'use strict';
const pool = require('../config/database');
const { can, parseLayout } = require('./homeDashboardCatalog');
const auditService = require('./auditService');
const { z } = require('zod');
const { authorizeFilters, visibleWidgets } = require('./homeDashboardFilters');
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
async function readDefaults(user, available) {
  const {
    rows: [row],
  } = await pool.query(
    "SELECT layout FROM dashboard_views WHERE organization_id=$1 AND is_shared=false AND layout->>'kind'='home-defaults' ORDER BY updated_at DESC,id LIMIT 1",
    [user.organization_id],
  );
  if (!row) return { layout: null, revision: 0 };
  const parsed = parseLayout({ schema_version: row.layout.schema_version, widgets: row.layout.widgets });
  const allowed = new Set(available.filter((item) => item.state === 'available').map((item) => item.id));
  return {
    layout: { ...parsed, widgets: await visibleWidgets(user, parsed.widgets, allowed) },
    revision: row.layout.revision,
  };
}
async function publishDefaults(req, available) {
  if (!can(req.user, 'settings.manage')) fail(403, 'Organization settings permission is required');
  const input = z
    .strictObject({ expected_revision: z.number().int().nonnegative(), layout: z.unknown() })
    .safeParse(req.body);
  if (!input.success) fail(400, 'Expected default revision and layout are required');
  const layout = parseLayout(input.data.layout);
  const allowed = new Set(available.filter((item) => item.state === 'available').map((item) => item.id));
  if (layout.widgets.some((item) => !allowed.has(item.metric)))
    fail(403, 'Default includes an unavailable metric');
  for (const widget of layout.widgets) await authorizeFilters(req.user, widget.metric, widget.filters || {});
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `home-defaults:${req.user.organization_id}`,
    ]);
    const {
      rows: [current],
    } = await client.query(
      "SELECT id,layout FROM dashboard_views WHERE organization_id=$1 AND is_shared=false AND layout->>'kind'='home-defaults' ORDER BY updated_at DESC,id LIMIT 1 FOR UPDATE",
      [req.user.organization_id],
    );
    if ((current?.layout.revision || 0) !== input.data.expected_revision)
      fail(409, 'Organization defaults changed; reload before publishing');
    const saved = { ...layout, kind: 'home-defaults', revision: input.data.expected_revision + 1 };
    let id = current?.id;
    if (id)
      await client.query(
        'UPDATE dashboard_views SET layout=$3::jsonb,updated_at=clock_timestamp() WHERE organization_id=$1 AND id=$2',
        [req.user.organization_id, id, JSON.stringify(saved)],
      );
    else {
      id = (
        await client.query(
          "INSERT INTO dashboard_views(organization_id,user_id,name,is_shared,layout,created_by) VALUES($1,$2,'Optional home defaults',false,$3::jsonb,$2) RETURNING id",
          [req.user.organization_id, req.user.id, JSON.stringify(saved)],
        )
      ).rows[0].id;
    }
    await client.query('COMMIT');
    await auditService.logFromRequest(req, {
      eventType: 'dashboard.home_defaults_published', resourceType: 'dashboard_view', resourceId: id,
      details: { revision: saved.revision, widget_count: layout.widgets.length },
    });
    return { layout, revision: saved.revision };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
module.exports = { readDefaults, publishDefaults };
