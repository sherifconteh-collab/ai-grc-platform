import api, { type CmmcPhase, type CmmcScopeAssetInput } from './api';

export interface CmmcPackage {
  id: string; name: string; level: 'level_1' | 'level_2'; phase: CmmcPhase;
  engagement_id?: string | null;
  current_scope_version_id: string | null; assessment_revision: number;
}
export interface CmmcObjective {
  id: string; practice_id: string; requirement_id: string;
  objective_label: string; objective_text: string;
}
export type Determination = 'not_assessed' | 'met' | 'not_met' | 'not_applicable';
export type AssessmentMethod = 'examine' | 'interview' | 'test';
export interface CmmcEvidence {
  id: string; file_name: string; file_size?: number | string;
  changed?: boolean; expired?: boolean; integrity_hash_sha256?: string | null; retention_until?: string | null;
}
export interface ScopeProviderInput {provider_id:string;provider_type:'vendor'|'cots';in_scope:boolean;reason:string;authorization_reference:string;inherited_practices:string[];shared_practices:string[];customer_responsibilities:string}
export interface ScopeProvider extends ScopeProviderInput {id:string;name:string;source_sha384:string}
export interface ScopeOptions {assets:{id:string;name:string}[];vendors:{id:string;name:string}[];products:{id:string;name:string}[]}
export interface ObjectiveResponse {
  responsibility:'organization'|'shared'|'inherited';scope_provider_id:string|null;
  id: string; objective_id: string; determination: Determination; methods: AssessmentMethod[];
  implementation_statement: string; responder_id: string; version: number;
  reviewer_id: string | null; reviewed_version: number | null; review_notes: string | null;
  evidence: CmmcEvidence[];
}
export interface ScopeDetails {cui_data_flows:unknown[];personnel:unknown[];facilities:unknown[];change_reason:string}
export interface CmmcScope {cui_data_flows?:unknown[];personnel?:unknown[];facilities?:unknown[];change_reason?:string; id: string; version_number: number; boundary_text: string; assets: CmmcScopeAssetInput[];providers?:ScopeProvider[] }
export interface AssessmentState {
  package: CmmcPackage; scope: CmmcScope | null; catalog: CmmcObjective[]; responses: ObjectiveResponse[];
  coverage: { total: number; incomplete: number; unreviewed: number; evidence_problems: string[]; ready_for_remediation: boolean };
  notice: string;
}
export interface CmmcScore {
  id: string; current: boolean; scope_version_id: string; assessment_revision: number; sha384: string; created_at: string;
  result: {
    score: number | null; maxScore: number | null; complete: boolean; allMet: boolean;
    ruleSet: { code: string; version: string; citation: string };
    practices: { total: number; met: number; unmet: number; incomplete: number };
  };
}
export interface CmmcExport { id: string; score_snapshot_id: string; manifest_sha384: string; archive_sha384: string; created_at: string }
export interface AssessmentContext { expected_revision: number; scope_version_id: string }
export interface ResponseInput {
  responsibility?:'organization'|'shared'|'inherited';scope_provider_id?:string|null;
  objective_id: string; determination: Determination; methods: AssessmentMethod[];
  implementation_statement: string; evidence_ids: string[];
}
type Envelope<T> = { success: boolean; data: T };
const packagePath = (id: string) => `/cmmc/packages/${encodeURIComponent(id)}`;
const assessmentPath = (id: string) => `${packagePath(id)}/assessment`;
export const cmmcAssessmentsAPI = {
  linkEngagement: (id: string, engagement_id: string | null, expected_revision: number) => api.put<Envelope<CmmcPackage>>(`${packagePath(id)}/engagement`, { engagement_id, expected_revision }),
  packages: (page = 1) => api.get<Envelope<CmmcPackage[]>>('/cmmc/packages', { params: { page, limit: 50 } }),
  create: (name: string, level: CmmcPackage['level'] = 'level_2') => api.post<Envelope<CmmcPackage>>('/cmmc/packages', { name, level }),
  scopeOptions:(id:string)=>api.get<Envelope<ScopeOptions>>(`${packagePath(id)}/scope-options`),
  scope: (id: string, boundary_text: string, assets: CmmcScopeAssetInput[],providers:ScopeProviderInput[]=[],details?:ScopeDetails) => api.post(`${packagePath(id)}/scope-versions`, { boundary_text, assets,providers,...details }),
  transition: (id: string, to_phase: CmmcPhase) => api.post(`${packagePath(id)}/transition`, { to_phase }),
  get: (id: string) => api.get<Envelope<AssessmentState>>(assessmentPath(id)),
  save: (id: string, context: AssessmentContext, response: ResponseInput) => api.put(`${assessmentPath(id)}/responses`, { ...context, responses: [response] }),
  review: (id: string, responseId: string, context: AssessmentContext, notes: string) => api.post(`${assessmentPath(id)}/responses/${encodeURIComponent(responseId)}/review`, { ...context, notes }),
  scores: (id: string) => api.get<Envelope<CmmcScore[]>>(`${assessmentPath(id)}/scores`),
  score: (id: string, context: AssessmentContext) => api.post(`${assessmentPath(id)}/scores`, context),
  exports: (id: string) => api.get<Envelope<CmmcExport[]>>(`${assessmentPath(id)}/exports`),
  createExport: (id: string, context: AssessmentContext, score_snapshot_id: string) => api.post<Envelope<CmmcExport>>(`${assessmentPath(id)}/exports`, { ...context, score_snapshot_id }),
  download: (id: string, exportId: string) => api.get<Blob>(`${assessmentPath(id)}/exports/${encodeURIComponent(exportId)}/download`, { responseType: 'blob', timeout: 120000 }),
  evidence: (search: string, offset = 0) => api.get<Envelope<CmmcEvidence[]>>('/evidence', { params: { search, offset, limit: 20 } }),
  history: (id: string) => api.get<Envelope<{ items: { id: string; event_type: string; response_id: string; created_at: string }[]; truncated: boolean }>>(`${assessmentPath(id)}/history`),
};

export type LifecycleKind = 'provider'|'poam'|'decision'|'affirmation'|'withdrawal'|'closeout'|'assessor_grant'|'assessor_revoke';
export interface LifecycleRecord { id:string; kind:LifecycleKind; assessment_revision:number; created_at:string; payload:Record<string,unknown> }
export interface LifecycleState {
  package:CmmcPackage; records:LifecycleRecord[];
  disposition:{state:string;notice:string;decision_id?:string;expires_at?:string;affirmation_due?:string;retention_until?:string;sprs_submission_recorded?:boolean};
  assessment?:AssessmentState;scores?:CmmcScore[];exports?:CmmcExport[];
}
export interface LifecycleOptions { vendors:{id:string;name:string}[];poams:{id:string;name:string;status:string}[];assessors:{id:string;name:string}[] }
export const cmmcLifecycleAPI = {
  get:(id:string)=>api.get<Envelope<LifecycleState>>(`${packagePath(id)}/lifecycle`),
  options:(id:string)=>api.get<Envelope<LifecycleOptions>>(`${packagePath(id)}/lifecycle/options`),
  record:(id:string,kind:LifecycleKind,body:Record<string,unknown>)=>api.post(`${packagePath(id)}/lifecycle/${kind}`,body),
  assessor:(id:string)=>api.get<Envelope<LifecycleState>>(`${packagePath(id)}/assessor`),
  assessorDecision:(id:string,body:Record<string,unknown>)=>api.post(`${packagePath(id)}/assessor/decision`,body),
  assessorCloseout:(id:string,body:Record<string,unknown>)=>api.post(`${packagePath(id)}/assessor/closeout`,body),
  assessorDownload:(id:string,exportId:string)=>api.get<Blob>(`${packagePath(id)}/assessor/exports/${encodeURIComponent(exportId)}/download`,{responseType:'blob',timeout:120000}),
};
