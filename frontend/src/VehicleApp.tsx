import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BadgeCheck, CarFront, CheckCircle2, CircleAlert, FileCode2, Gauge, History as HistoryIcon, Menu, Network, RadioTower, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { api, errorMessage, type Approval, type Capability, type Identity, type ServerCompatibility, type Vehicle, type VehicleHistory, type VehicleRequest, type Workspace } from './vehicleApi'
import { VehicleKnowledgeBase, VehicleQuiz } from './VehicleKnowledgeBase'
import { topics } from './vehicleKnowledge'
import VehicleApiExplorer from './VehicleApiExplorer'

const profiles = [
  { id: 'modern', label: 'Current client', versions: ['2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28'] },
  { id: 'november', label: '2025-11 client', versions: ['2025-11-25'] },
  { id: 'june', label: '2025-06 client', versions: ['2025-06-18'] },
  { id: 'legacy', label: 'Legacy client', versions: ['2025-03-26'] },
]

function Navigation({ identity, open, onClose }: { identity: Identity | null; open: boolean; onClose: () => void }) {
  return <>
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <Link to="/" className="brand" onClick={onClose}><span className="brand-mark"><CarFront size={21} /></span><span><strong>Roadlink</strong><small>VEHICLE SERVICES / 06</small></span></Link>
      <p className="nav-caption">SERVICE WORKSPACE</p>
      <nav className="primary-nav" aria-label="Main navigation">
        <NavLink to="/" end onClick={onClose}><Gauge size={17} />Vehicle desk</NavLink>
        <NavLink to="/compatibility" onClick={onClose}><RadioTower size={17} />Compatibility</NavLink>
        <NavLink to="/capabilities" onClick={onClose}><Network size={17} />Live capabilities</NavLink>
        <NavLink to="/history" onClick={onClose}><HistoryIcon size={17} />Request history</NavLink>
        <NavLink to="/api" onClick={onClose}><FileCode2 size={17} />API Explorer</NavLink>
        {identity?.role === 'administrator' && <NavLink to="/admin" onClick={onClose}><ShieldAlert size={17} />Server policy</NavLink>}
      </nav>
      <p className="nav-caption kb-caption">KNOWLEDGE BASE</p>
      <nav className="knowledge-nav" aria-label="Knowledge Base">{topics.map((topic) => <NavLink to={`/knowledge/${topic.id}`} key={topic.id} onClick={onClose}>{topic.title}</NavLink>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-status"><span className="status-lamp" />Synthetic vehicle systems</div><a className="swagger-link" href="/docs" target="_blank" rel="noreferrer"><FileCode2 size={15} />Swagger UI <span>↗</span></a><NavLink className="quiz-link" to="/quiz" onClick={onClose}><CheckCircle2 size={18} />Check My Understanding</NavLink></div>
    </aside>
    {open && <button aria-label="Close navigation" className="nav-scrim" onClick={onClose} />}
  </>
}

function CompatibilityDesk({ workspaceId }: { workspaceId: string }) {
  const [profileId, setProfileId] = useState('modern')
  const [servers, setServers] = useState<ServerCompatibility[]>([])
  const [report, setReport] = useState<ServerCompatibility | null>(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const profile = profiles.find((item) => item.id === profileId) ?? profiles[0]
  useEffect(() => {
    let active = true
    const query = new URLSearchParams({ workspace_id: workspaceId, client_versions: profile.versions.join(',') })
    api<{ servers: ServerCompatibility[] }>(`/server-registrations?${query}`).then((value) => { if (active) setServers(value.servers) }).catch((error: unknown) => { if (active) setFailure(errorMessage(error)) })
    return () => { active = false }
  }, [workspaceId, profileId, profile.versions])
  async function inspect(serverId: string) {
    setBusy(true); setFailure('')
    try { setReport(await api<ServerCompatibility>('/compatibility/report', { method: 'POST', body: { server_id: serverId, client_versions: profile.versions } })) }
    catch (error) { setFailure(errorMessage(error)) } finally { setBusy(false) }
  }
  return <section className="page">
    <header className="page-heading"><p className="eyebrow">CHAPTER 06 / DECLARED CONTRACTS</p><h1>Compatibility desk</h1><p>Compare a client profile with each registered server. Version overlap and required capabilities are checked independently; unsupported contracts are not downgraded.</p></header>
    <div className="compat-toolbar"><label>Client profile<select aria-label="Client profile" value={profileId} onChange={(event) => { setProfileId(event.target.value); setReport(null) }}>{profiles.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label><div><span>Declared versions</span>{profile.versions.map((version) => <code key={version}>{version}</code>)}</div></div>
    {failure && <div className="error-banner" role="alert">{failure}</div>}
    <div className="server-list">{servers.map((server) => <article className={`server-card ${server.compatible ? 'server-compatible' : 'server-incompatible'}`} key={server.server_id}>
      <div className="server-card-head"><div><span className={`status-chip ${server.compatible ? 'compatible' : 'incompatible'}`}>{server.compatible ? 'Compatible' : 'Unavailable'}</span><h2>{server.server_name}</h2><p>{server.owner} · {server.status}{server.live ? ' · live SDK server' : ' · fixture manifest'}</p></div><strong>{server.selected_protocol_version ?? 'No shared version'}</strong></div>
      <div className="server-detail"><div><small>SERVER VERSIONS</small><p>{server.server_versions.join(' · ')}</p></div><div><small>REQUIRED CAPABILITIES</small><p>{server.capabilities.join(' · ')}</p></div></div>
      <p className="compat-reason">{server.reason}{server.missing_capabilities.length ? ` Missing: ${server.missing_capabilities.join(', ')}.` : ''}</p>
      <button className="quiet-button" disabled={busy} onClick={() => void inspect(server.server_id)}>{busy ? 'Checking…' : 'Inspect report'}</button>
      {report?.server_id === server.server_id && <pre className="compat-report" role="status">{JSON.stringify(report, null, 2)}</pre>}
    </article>)}</div>
    <div className="callout"><ShieldCheck size={19} /><p><strong>Fixture vs live connection:</strong> registered profiles are deterministic manifest comparisons. The live OEM server separately initializes through the pinned official MCP SDK; this desk does not emulate a different wire version.</p></div>
  </section>
}

function VehicleDesk({ workspaceId, role, vehicles, onCreated }: { workspaceId: string; role: string; vehicles: Vehicle[]; onCreated: () => void }) {
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.vehicle_id ?? '')
  const [workflow, setWorkflow] = useState<'diagnostics' | 'maintenance'>('diagnostics')
  const [question, setQuestion] = useState('')
  const [request, setRequest] = useState<VehicleRequest | null>(null)
  const [preview, setPreview] = useState<Approval | null>(null)
  const [slotId, setSlotId] = useState<'WIN-0900' | 'WIN-1330'>('WIN-0900')
  const [serviceCode, setServiceCode] = useState('BATTERY_HEALTH_CHECK')
  const [notes, setNotes] = useState('Review synthetic diagnostic snapshot and bulletin.')
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (vehicles.length && !vehicles.some((item) => item.vehicle_id === vehicleId)) setVehicleId(vehicles[0].vehicle_id) }, [vehicles, vehicleId])
  async function runWorkflow(event: FormEvent) {
    event.preventDefault(); setBusy(true); setFailure(''); setNotice(''); setPreview(null)
    try {
      const value = await api<VehicleRequest>('/requests', { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { workspace_id: workspaceId, vehicle_id: vehicleId, workflow, question } })
      setRequest(value); onCreated()
    } catch (error) { setFailure(errorMessage(error)) } finally { setBusy(false) }
  }
  async function createPreview(event: FormEvent) {
    event.preventDefault(); if (!request) return
    setBusy(true); setFailure('')
    try { setPreview(await api<Approval>(`/requests/${request.id}/maintenance-preview`, { method: 'POST', body: { workspace_id: workspaceId, vehicle_id: vehicleId, slot_id: slotId, service_code: serviceCode, notes } })) }
    catch (error) { setFailure(errorMessage(error)) } finally { setBusy(false) }
  }
  async function decide(decision: 'approve' | 'reject') {
    if (!preview) return
    setBusy(true); setFailure('')
    try {
      const result = await api<{ appointment_id?: string; status: string }>('/approvals/' + preview.id + '/decision', { method: 'POST', body: { decision } })
      setNotice(decision === 'reject' ? 'Preview rejected. No maintenance slot was reserved.' : `Synthetic appointment ${result.appointment_id} scheduled locally.`)
      setPreview(null); onCreated()
    } catch (error) { setFailure(errorMessage(error)) } finally { setBusy(false) }
  }
  const result = request?.result
  const diagnostic = result?.evidence.diagnostics_lookup as { diagnostic?: Record<string, unknown>; source?: Record<string, unknown> } | undefined
  const bulletins = result?.evidence.service_bulletins as { bulletins?: { id: string; title: string; revision: string; source: string }[]; source?: Record<string, unknown> } | undefined
  const windows = result?.evidence.maintenance_windows as { windows?: { slot_id: string; starts_at: string; duration_minutes: number; service_bay: string }[] } | undefined
  return <section className="page">
    <header className="vehicle-hero"><div><p className="eyebrow">CONNECTED VEHICLE SERVICE HUB / 06</p><h1>Know the session.<br /><em>Then know the vehicle.</em></h1><p>Discover versioned service contracts, inspect synthetic ECU evidence and keep booking behind an advisor-approved snapshot.</p><span className="synthetic-label"><span /> SYNTHETIC VEHICLE DATA · NO REPAIR DECISION</span></div><div className="vehicle-hero-art"><div className="vehicle-orbit orbit-a"/><div className="vehicle-orbit orbit-b"/><CarFront size={72}/><span>ECU / ONLINE</span></div></header>
    <ol className="flow-map vehicle-flow" aria-label="Vehicle request flow"><li><span>01</span><strong>Negotiate</strong><small>Shared version only</small></li><li><span>02</span><strong>Discover</strong><small>Approved capabilities</small></li><li><span>03</span><strong>Retrieve</strong><small>Scoped ECU context</small></li><li><span>04</span><strong>Correlate</strong><small>RPC + trace IDs</small></li><li><span>05</span><strong>Approve</strong><small>Before local booking</small></li></ol>
    <div className="dashboard-columns">
      <form className="request-panel" onSubmit={(event) => void runWorkflow(event)}><div className="section-heading"><div><p className="eyebrow">SERVICE REQUEST</p><h2>Inspect vehicle context</h2></div><span className="read-only-badge"><ShieldCheck size={15}/> Read-only</span></div>
        <label>Vehicle<select aria-label="Vehicle" value={vehicleId} onChange={(event) => setVehicleId(event.target.value)}>{vehicles.map((item) => <option key={item.vehicle_id} value={item.vehicle_id}>{item.model_year} {item.make} {item.model} · {item.vehicle_id}</option>)}</select></label>
        <label>Workflow<select aria-label="Vehicle workflow" value={workflow} onChange={(event) => setWorkflow(event.target.value as typeof workflow)}><option value="diagnostics">Diagnostics context</option><option value="maintenance">Maintenance planning</option></select></label>
        <label>Service question <span className="optional">optional</span><textarea rows={2} maxLength={500} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Example: Which bulletin is relevant to this diagnostic?" /></label>
        <p className="field-note">A fixed LangGraph workflow uses scoped MCP results; no external model is called.</p>
        <button className="primary-button" disabled={busy || !vehicleId}>{busy ? 'Connecting to service systems…' : 'Run vehicle workflow'} <ArrowRight size={16}/></button>{failure && <div className="error-banner" role="alert">{failure}</div>}
      </form>
      <aside className="principle-panel vehicle-principle"><div className="principle-icon"><BadgeCheck size={21}/></div><p className="eyebrow">COMPATIBILITY BOUNDARY</p><h2>Shared version is only the start.</h2><p>The host checks required capabilities, workspace policy and authorization separately.</p><ul><li>No common version means refuse the session.</li><li>Discovery does not grant authorization.</li><li>Booking requires an explicit advisor approval.</li></ul><Link to="/compatibility">Open compatibility desk</Link></aside>
    </div>
    {request && result && <section className="result-section vehicle-result" aria-label="Vehicle workflow result"><div className="result-heading"><div><p className="eyebrow">REQUEST {request.id.slice(0, 12)} / {result.workflow_steps.length} WORKFLOW STEPS</p><h2>{vehicles.find((item) => item.vehicle_id === vehicleId)?.model} · {vehicleId}</h2><p>Live MCP protocol {result.protocol_version} · {request.workflow} context</p></div><span className="status-chip compatible">{request.status}</span></div>
      <div className="vehicle-evidence-grid"><article><p className="eyebrow">ECU DIAGNOSTIC</p><h3>{String(diagnostic?.diagnostic?.code ?? 'No code')}</h3><p>{String(diagnostic?.diagnostic?.description ?? 'No synthetic diagnostic returned.')}</p><small>{String(diagnostic?.diagnostic?.severity ?? '')} · {String(diagnostic?.diagnostic?.captured_at ?? '')}</small><code>{String(diagnostic?.source?.uri ?? '')}</code></article><article><p className="eyebrow">SERVICE BULLETINS</p>{bulletins?.bulletins?.map((item) => <div className="bulletin-row" key={item.id}><strong>{item.id} · rev {item.revision}</strong><p>{item.title}</p><code>{item.source}</code></div>) ?? <p>No bulletin match.</p>}</article>
      {windows && <article><p className="eyebrow">MAINTENANCE WINDOWS</p>{windows.windows?.map((item) => <div className="bulletin-row" key={item.slot_id}><strong>{item.slot_id} · {item.service_bay}</strong><p>{new Date(item.starts_at).toLocaleString()} · {item.duration_minutes} min</p></div>)}</article>}</div>
      <div className="source-panel"><h3>Invocation and provenance</h3><p>JSON-RPC request ID <code>{result.rpc_request_id}</code> · API trace <code>{request.correlation_id}</code></p><details><summary>Actual MCP invocation log</summary><pre>{JSON.stringify(request.invocations, null, 2)}</pre></details><p className="muted">{result.limitations}</p></div>
      {workflow === 'maintenance' && (role === 'service advisor' || role === 'administrator') && <form className="request-panel booking-form" onSubmit={(event) => void createPreview(event)}><h3>Preview local maintenance booking</h3><p>Preview only. The MCP write tool runs only after the exact snapshot is approved.</p><div className="booking-fields"><label>Maintenance window<select value={slotId} onChange={(event) => setSlotId(event.target.value as typeof slotId)}><option value="WIN-0900">Nov 18, 09:00 · EV-02</option><option value="WIN-1330">Nov 19, 13:30 · EV-01</option></select></label><label>Service code<select value={serviceCode} onChange={(event) => setServiceCode(event.target.value)}><option value="BATTERY_HEALTH_CHECK">Battery health check</option><option value="DIAGNOSTIC_INSPECTION">Diagnostic inspection</option></select></label></div><label>Advisor note<textarea value={notes} maxLength={300} onChange={(event) => setNotes(event.target.value)}/></label><button className="primary-button" disabled={busy}>Preview booking</button></form>}
      {preview && <article className="approval-preview"><p className="eyebrow">APPROVAL SNAPSHOT / {preview.id.slice(0, 12)}</p><h3>Inspect before deciding</h3><p>{preview.explanation}</p><pre>{JSON.stringify(preview.snapshot, null, 2)}</pre><div className="preview-actions"><button className="quiet-button" disabled={busy} onClick={() => void decide('reject')}>Reject and keep unchanged</button><button className="primary-button" disabled={busy} onClick={() => void decide('approve')}>Approve local booking</button></div><small>Expires {new Date(preview.expires_at).toLocaleString()}</small></article>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      <div className="trace-line">API correlation <code>{request.correlation_id}</code><span>·</span> MCP {result.protocol_version}<span>·</span> Request <code>{request.id}</code></div>
    </section>}
  </section>
}

function CapabilitiesPage({ items }: { items: Capability[] }) {
  return <section className="page"><header className="page-heading"><p className="eyebrow">OFFICIAL MCP SDK / LIVE DISCOVERY</p><h1>Server capabilities</h1><p>These descriptors come from the initialized local vehicle MCP server, not from the compatibility fixture registry.</p></header><div className="capability-stats"><strong>{items.length}</strong><span>tools, resource and prompt discovered</span><code>{items[0]?.protocol_version}</code></div><div className="capability-grid">{items.map((item) => <article className="capability-card" key={item.id}><span className={`kind-chip ${item.kind}`}>{item.kind}{item.side_effect ? ' / approval' : ' / read-only'}</span><h2>{item.name.replaceAll('_', ' ')}</h2><p>{item.description}</p>{item.uri && <code>{item.uri}</code>}<small>Owner: {item.owner}</small><details><summary>Input schema</summary><pre>{JSON.stringify(item.input_schema, null, 2)}</pre></details></article>)}</div></section>
}

function HistoryPage({ workspaceId, refreshKey }: { workspaceId: string; refreshKey: number }) {
  const [history, setHistory] = useState<VehicleHistory | null>(null)
  const [failure, setFailure] = useState('')
  useEffect(() => { let active = true; api<VehicleHistory>(`/history?workspace_id=${encodeURIComponent(workspaceId)}`).then((value) => { if (active) setHistory(value) }).catch((error: unknown) => { if (active) setFailure(errorMessage(error)) }); return () => { active = false } }, [workspaceId, refreshKey])
  return <section className="page"><header className="page-heading"><p className="eyebrow">POSTGRESQL / CORRELATED AUDIT</p><h1>Service history</h1><p>Requests, approval snapshots, local appointments and audit records in the authorized workspace.</p></header>{failure && <div className="error-banner" role="alert">{failure}</div>}<article className="history-table-wrap"><h2>Vehicle requests</h2>{history?.requests.map((item) => <div className="source-row" key={item.id}><strong>{item.vehicle_id} / {item.workflow} / {item.status}</strong><code>{item.id} · {item.correlation_id}</code><small>{new Date(item.created_at).toLocaleString()}</small></div>)}{!history?.requests.length && <p className="empty-state">No vehicle requests yet.</p>}</article><div className="two-column"><article className="history-table-wrap"><h2>Appointments</h2>{history?.appointments.map((item) => <div className="source-row" key={item.id}><strong>{item.id} / {item.status}</strong><small>{item.vehicle_id} · {item.slot_id} · {item.service_code}</small></div>)}{!history?.appointments.length && <p className="empty-state">No locally scheduled appointments.</p>}</article><article className="history-table-wrap"><h2>Approval snapshots</h2>{history?.approvals.map((item) => <div className="source-row" key={item.id}><strong>{item.id.slice(0, 12)} / {item.status}</strong><small>{new Date(item.created_at).toLocaleString()}</small></div>)}{!history?.approvals.length && <p className="empty-state">No approvals.</p>}</article></div><article className="history-table-wrap"><h2>Audit events</h2>{history?.audit.map((item, index) => <div className="source-row" key={`${item.resource}-${index}`}><strong>{item.action} / {item.outcome}</strong><code>{item.resource} · {item.correlation_id}</code></div>)}</article></section>
}

function AdminPage({ workspaceId, capabilities }: { workspaceId: string; capabilities: Capability[] }) {
  const [policy, setPolicy] = useState<Record<string, boolean>>({})
  const [failure, setFailure] = useState('')
  useEffect(() => { let active = true; api<{ capabilities: { name: string; enabled: boolean }[] }>(`/admin/capabilities?workspace_id=${encodeURIComponent(workspaceId)}`).then((result) => { if (active) setPolicy(Object.fromEntries(result.capabilities.map((item) => [item.name, item.enabled]))) }).catch((error: unknown) => { if (active) setFailure(errorMessage(error)) }); return () => { active = false } }, [workspaceId])
  return <section className="page"><header className="page-heading"><p className="eyebrow">ADMIN / SERVER POLICY</p><h1>Capability controls</h1><p>Manage the locally registered capability allow-list. This does not change remote server releases.</p></header>{failure && <div className="error-banner" role="alert">{failure}</div>}<div className="capability-grid">{capabilities.map((item) => <article className="capability-card" key={item.id}><h2>{item.name}</h2><p>{item.description}</p><label className="toggle-row"><input type="checkbox" checked={policy[item.name] ?? true} onChange={(event) => { const enabled = event.target.checked; void api(`/admin/capabilities/${item.name}?workspace_id=${encodeURIComponent(workspaceId)}&enabled=${enabled}`, { method: 'PATCH' }).then(() => setPolicy((current) => ({ ...current, [item.name]: enabled }))).catch((error: unknown) => setFailure(errorMessage(error))) }}/>Enabled</label></article>)}</div></section>
}

export default function VehicleApp() {
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [identities, setIdentities] = useState<Identity[]>([])
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [workspace, setWorkspace] = useState('dealer-north')
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [capabilities, setCapabilities] = useState<Capability[]>([])
  const [failure, setFailure] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()

  async function loadIdentity(token: string) {
    sessionStorage.setItem('vehicle-demo-token', token)
    const person = await api<Identity>('/session')
    setIdentity(person)
    const choices = await api<{ workspaces: Workspace[] }>('/workspaces')
    setWorkspaces(choices.workspaces)
    const next = choices.workspaces.some((item) => item.id === workspace) ? workspace : choices.workspaces[0]?.id ?? ''
    setWorkspace(next)
    const [vehicleList, catalogue] = await Promise.all([
      api<{ vehicles: Vehicle[] }>(`/vehicles?workspace_id=${encodeURIComponent(next)}`),
      api<{ capabilities: Capability[] }>(`/capabilities?workspace_id=${encodeURIComponent(next)}`),
    ])
    setVehicles(vehicleList.vehicles); setCapabilities(catalogue.capabilities)
  }
  useEffect(() => { void (async () => { try { const result = await api<{ identities: Identity[] }>('/demo-identities'); setIdentities(result.identities); await loadIdentity(sessionStorage.getItem('vehicle-demo-token') ?? 'demo-advisor') } catch (error) { setFailure(errorMessage(error)) } })() }, [])
  async function changeWorkspace(next: string) {
    setWorkspace(next); setFailure('')
    try { const [vehicleList, catalogue] = await Promise.all([api<{ vehicles: Vehicle[] }>(`/vehicles?workspace_id=${encodeURIComponent(next)}`), api<{ capabilities: Capability[] }>(`/capabilities?workspace_id=${encodeURIComponent(next)}`)]); setVehicles(vehicleList.vehicles); setCapabilities(catalogue.capabilities) }
    catch (error) { setFailure(errorMessage(error)) }
  }
  useEffect(() => { setMenuOpen(false); window.scrollTo({ top: 0 }) }, [location.pathname])
  const selected = workspaces.find((item) => item.id === workspace)
  return <div className="app-shell vehicle-app"><Navigation identity={identity} open={menuOpen} onClose={() => setMenuOpen(false)}/><main className="main-shell">
    <header className="topbar"><button className="menu-toggle" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuOpen((value) => !value)}>{menuOpen ? <X size={20}/> : <Menu size={20}/>}</button><div className="current-context"><span className="eyebrow">CURRENT SERVICE WORKSPACE</span><strong>{selected?.name ?? 'Loading vehicle workspace'}</strong></div><div className="context-selectors"><label>Demo identity<select aria-label="Demo identity" value={identity ? identities.find((person) => person.id === identity.id)?.token ?? '' : ''} onChange={(event) => void loadIdentity(event.target.value)}>{identities.map((person) => <option key={person.token} value={person.token}>{person.name} - {person.role}</option>)}</select></label><label>Workspace<select aria-label="Service workspace" value={workspace} onChange={(event) => void changeWorkspace(event.target.value)}>{workspaces.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label></div></header>
    <div className="environment-ribbon"><ShieldCheck size={16}/><span>Protocol fixtures are synthetic · current live session uses the pinned MCP SDK</span><Link to="/knowledge/versions">About this project</Link></div>
    {failure && <div className="global-error" role="alert"><CircleAlert size={18}/>{failure}<button onClick={() => setFailure('')} aria-label="Dismiss error"><X size={15}/></button></div>}
    <div className="main-content"><Routes>
      <Route path="/" element={<VehicleDesk workspaceId={workspace} role={identity?.role ?? ''} vehicles={vehicles} onCreated={() => setRefreshKey((value) => value + 1)}/>}/>
      <Route path="/compatibility" element={<CompatibilityDesk workspaceId={workspace}/>}/>
      <Route path="/capabilities" element={<CapabilitiesPage items={capabilities}/>}/>
      <Route path="/history" element={<HistoryPage workspaceId={workspace} refreshKey={refreshKey}/>}/>
      <Route path="/api" element={<VehicleApiExplorer workspaceId={workspace}/>}/>
      <Route path="/knowledge/:topicId" element={<VehicleKnowledgeBase/>}/><Route path="/knowledge" element={<Navigate to="/knowledge/versions" replace/>}/>
      <Route path="/quiz" element={<VehicleQuiz/>}/>
      <Route path="/admin" element={identity?.role === 'administrator' ? <AdminPage workspaceId={workspace} capabilities={capabilities}/> : <section className="page"><h1>Administrator access required</h1></section>}/>
      <Route path="*" element={<section className="page"><h1>Page not found</h1><Link to="/">Return to vehicle desk</Link></section>}/>
    </Routes></div>
    <footer><span>CONNECTED VEHICLE SERVICE HUB / CHAPTER 06</span><span>No safety determination · no unapproved booking</span><Link to="/api"><FileCode2 size={15}/>API docs</Link></footer>
  </main></div>
}
