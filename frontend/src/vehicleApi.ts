export interface Workspace { id: string; name: string; region: string }
export interface Identity { token?: string; id: string; name: string; role: string; workspaces: string[] }
export interface Vehicle { vehicle_id: string; workspace_id: string; make: string; model: string; model_year: number; vin_masked: string; odometer_km: number; powertrain: string; source: string }
export interface Capability { id: string; name: string; kind: 'tool' | 'resource' | 'prompt'; description: string; input_schema: Record<string, unknown>; uri: string | null; side_effect: boolean; owner: string; protocol_version: string }
export interface ServerCompatibility { server_id: string; server_name: string; owner: string; status: string; live: boolean; compatible: boolean; selected_protocol_version: string | null; missing_capabilities: string[]; reason: string; server_versions: string[]; client_versions: string[]; semantic_downgrade: false; capabilities: string[] }
export interface Evidence { [key: string]: unknown }
export interface VehicleRequest { id: string; actor: string; workspace_id: string; vehicle_id: string; workflow: 'diagnostics' | 'maintenance'; status: 'completed' | 'failed'; result: { evidence: Record<string, Evidence>; rpc_request_id: string; protocol_version: string; workflow_steps: string[]; limitations: string } | null; error: { category: string; message: string; retryable: boolean } | null; created_at: string; correlation_id: string; invocations: { rpc_id: string; method: string; outcome: string; duration_ms: number; protocol: string; correlation_id: string }[] }
export interface Approval { id: string; request_id: string; actor: string; workspace_id: string; snapshot: Record<string, unknown>; status: string; created_at: string; expires_at: string; explanation: string }
export interface VehicleHistory { requests: { id: string; vehicle_id: string; workflow: string; status: string; created_at: string; correlation_id: string }[]; approvals: { id: string; request_id: string; status: string; created_at: string; snapshot: Record<string, unknown> }[]; appointments: { id: string; vehicle_id: string; slot_id: string; service_code: string; status: string; created_at: string; correlation_id: string }[]; audit: { action: string; resource: string; outcome: string; correlation_id: string; created_at: string }[] }

export class ApiError extends Error {
  status: number
  category: string
  correlationId: string
  retryable: boolean
  constructor(status: number, detail: Record<string, unknown>) {
    const body = typeof detail.error === 'object' && detail.error !== null ? detail.error as Record<string, unknown> : detail
    super(typeof body.message === 'string' ? body.message : 'The API request could not be completed.')
    this.status = status
    this.category = typeof body.category === 'string' ? body.category : 'request_failed'
    this.correlationId = typeof body.correlation_id === 'string' ? body.correlation_id : ''
    this.retryable = body.retryable === true
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {
    Authorization: `Bearer ${sessionStorage.getItem('vehicle-demo-token') ?? 'demo-advisor'}`,
    ...options.headers,
  }
  if (method !== 'GET' && method !== 'HEAD') headers['X-Requested-With'] = 'vehicle-service-hub'
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`/api/v1${path}`, { method, headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: options.signal, cache: 'no-store' })
  const value = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) throw new ApiError(response.status, value)
  return value as T
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return `${error.category}: ${error.message}${error.correlationId ? ` (trace ${error.correlationId})` : ''}`
  return error instanceof Error ? error.message : 'Unexpected request failure.'
}
