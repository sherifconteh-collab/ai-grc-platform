'use client';
import api from './api';
export interface HomeMetricDefinition {
  id: string;
  title: string;
  permission: string;
  source: string;
  formula: string;
  denominator: string;
  window: string;
  coverage: string;
  state: 'available' | 'planned';
  visualizations: string[];
  freshness: string;
  comparison: string;
  definition_version: 1;
  unit: 'percent' | 'count' | 'score' | null;
  empty_behavior: 'zero' | 'unavailable';
  filters: string[];
  errors: { status: number; condition: string; recovery: string }[];
}
export interface HomeFilters {
  engagement_id?: string;
  from?: string;
  to?: string;
  environment_id?: string;
}
export interface HomeWidget {
  id: string;
  metric: string;
  visualization: 'kpi' | 'bar' | 'table';
  filters?: HomeFilters;
  width: 'normal' | 'wide';
  threshold: number | null;
}
export interface HomeLayout {
  schema_version: 1;
  widgets: HomeWidget[];
}
export interface HomeConfiguration {
  layout: HomeLayout;
  revision: number;
  catalog: HomeMetricDefinition[];
  hidden_widgets: number;
  organization_default: { layout: HomeLayout | null; revision: number };
  can_publish_defaults: boolean;
}
export interface HomeMetric {
  value: number | null;
  numerator: number;
  denominator: number;
  unit: 'percent' | 'count' | 'score';
  calculated_at: string;
  definition: HomeMetricDefinition;
  unavailable_reason?: string;
  source_coverage?: { sources_queried?: number; per_source_limit: number; possibly_truncated: boolean };
  applied_filters?: HomeFilters;
  scope?: { environment_label?: string; engagement_label?: string };
  breakdown?: { label: string; value: number }[];
  breakdown_label?: string;
  source_observation?: { latest_recorded_at: string | null; source_count: number };
}
export const homeDashboardAPI = {
  read: () => api.get<{ data: HomeConfiguration }>('/home-dashboard'),
  save: (layout: HomeLayout, expected_revision: number) =>
    api.put<{ data: { layout: HomeLayout; revision: number } }>('/home-dashboard', {
      layout,
      expected_revision,
    }),
  publishDefaults: (layout: HomeLayout, expected_revision: number) =>
    api.put<{ data: { layout: HomeLayout; revision: number } }>('/home-dashboard/defaults', {
      layout,
      expected_revision,
    }),
  options: (kind: 'environments' | 'engagements', search: string) =>
    api.get<{ data: { id: string; label: string }[] }>(`/home-dashboard/options/${kind}`, { params: { search } }),
  metric: (id: string, filters: HomeFilters = {}) =>
    api.get<{ data: HomeMetric }>(`/home-dashboard/metrics/${encodeURIComponent(id)}`, { params: filters }),
};
