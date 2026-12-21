import api from './api';
export interface MonitoringRule { id:string; name:string; enabled:boolean; controls:{ id:string; code:string; title:string }[] }
export interface MonitoringPolicy { id:string; rule_id:string; version:number; control_ids:string[]; max_age_hours:number; enabled:boolean; rule_name:string; rule_enabled:boolean }
export interface MonitoringRun { id:string; policy_id:string; policy_version:number; control_id:string; control_code:string; evidence_id:string; file_name:string; evidence_digest:string; evidence_created_at:string; status:string; error_code:string|null; attempts:number; provider:string|null; model:string|null; created_at:string; lease_until:string|null }
export interface MonitoringAttempt { event:string; details:Record<string,unknown>; created_at:string }
export const monitoringPoliciesAPI = {
 rules:() => api.get<{ data:MonitoringRule[] }>('/monitoring/rules'),
 policies:() => api.get<{ data:MonitoringPolicy[] }>('/monitoring/policies'),
 save:(input:{ rule_id:string; control_ids:string[]; max_age_hours:number; enabled:boolean; expected_version:number }) => api.put('/monitoring/policies',input),
 runs:(before?:string) => api.get<{ data:MonitoringRun[] }>('/monitoring/runs',{ params:{ before } }),
 history:(id:string) => api.get<{ data:MonitoringAttempt[] }>(`/monitoring/runs/${id}/history`),
 retry:(id:string) => api.post(`/monitoring/runs/${id}/retry`),
 process:() => api.post('/monitoring/process',undefined,{timeout:180000}),
};
