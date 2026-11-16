import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type { AssigneeUser, HandoverItem, ProjectRecord, RiskAlert, SentinelOverview, SentinelScanResponse, SentinelScanHistoryItem, HealthStatus } from '../types'
import {
  Activity, AlertTriangle, ArrowUpRight, Check, CheckCircle2, Clock3, Database,
  ExternalLink, FileText, GitBranch, Link2, Network, RefreshCw, Search,
  ShieldAlert, ShieldCheck, Siren, Users, X,
} from 'lucide-react'
import {
  assignHandover, fetchEligibleAssignees, fetchHandovers, fetchHealth, fetchProjects, fetchSentinelScanHistory,
  fetchRisks, fetchSentinelOverview, remediateSentinelRisk, triggerSentinelScan,
} from '../services/api'

type ScanState = 'standby' | 'initializing' | 'scanning' | 'analyzing' | 'generating_report' | 'completed' | 'partial' | 'failed'
const stages: Array<{ key: ScanState; label: string }> = [
  { key: 'initializing', label: 'Initializing' }, { key: 'scanning', label: 'Scanning' },
  { key: 'analyzing', label: 'Analyzing evidence' }, { key: 'generating_report', label: 'Building report' },
]
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))
const newSessionId = () => globalThis.crypto?.randomUUID?.() || `scan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const findingStatus = (finding: RiskAlert) => finding.is_resolved ? 'Resolved' : finding.recommended_action.includes('[Acknowledged by') ? 'Acknowledged' : finding.recommended_action.includes('[Changes Requested by') ? 'Changes requested' : finding.risk_level

interface SentinelViewProps { risks?: RiskAlert[]; projectId?: string; currentUserName?: string; canManage?: boolean }

export const SentinelView: React.FC<SentinelViewProps> = ({ projectId, currentUserName = 'Manager', canManage = false }) => {
  const [projects, setProjects] = useState<ProjectRecord[]>([])
  const [sourceHandovers, setSourceHandovers] = useState<HandoverItem[]>([])
  const [projectHandovers, setProjectHandovers] = useState<HandoverItem[]>([])
  const [selectedProject, setSelectedProject] = useState(projectId || '')
  const [scanState, setScanState] = useState<ScanState>('standby')
  const [scanSessionId, setScanSessionId] = useState<string | null>(null)
  const [scanStartedAt, setScanStartedAt] = useState<string | null>(null)
  const [scanResponse, setScanResponse] = useState<SentinelScanResponse | null>(null)
  const [overview, setOverview] = useState<SentinelOverview | null>(null)
  const [findings, setFindings] = useState<RiskAlert[]>([])
  const [findingsComplete, setFindingsComplete] = useState(false)
  const [scanHistory, setScanHistory] = useState<SentinelScanHistoryItem[]>([])
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [sourceLoading, setSourceLoading] = useState(true)
  const [sourceDataAvailable, setSourceDataAvailable] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [partialMessage, setPartialMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const [selectedSeverity, setSelectedSeverity] = useState('all')
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'resolved'>('active')
  const [searchQuery, setSearchQuery] = useState('')

  const [detailFinding, setDetailFinding] = useState<RiskAlert | null>(null)
  const [assignees, setAssignees] = useState<AssigneeUser[]>([])
  const [selectedHandoverId, setSelectedHandoverId] = useState('')
  const [selectedAssigneeId, setSelectedAssigneeId] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [resolving, setResolving] = useState(false)
  const [resolutionNotes, setResolutionNotes] = useState('')

  useEffect(() => {
    let mounted = true
    Promise.allSettled([fetchProjects(), fetchHandovers()]).then(([projectResult, handoverResult]) => {
      if (!mounted) return
      if (projectResult.status === 'fulfilled') setProjects(projectResult.value)
      else setError(projectResult.reason instanceof Error ? projectResult.reason.message : 'Projects could not be loaded.')
      if (handoverResult.status === 'fulfilled') setSourceHandovers(handoverResult.value)
      else setSourceDataAvailable(false)
      setSourceLoading(false)
    })
    return () => { mounted = false }
  }, [])

  const selectedProjectRecord = projects.find((project) => project.id === selectedProject)
  const selectedProjectName = selectedProjectRecord?.name || scanResponse?.detected_findings[0]?.project_name || 'Selected project'
  const selectedSourceHandovers = sourceHandovers.filter((handover) => handover.project_id === selectedProject)
  const repositoryCount = selectedSourceHandovers.reduce((count, handover) => count + (handover.repository_links?.length || 0), 0) + (selectedProjectRecord?.repository_url ? 1 : 0)
  const documentLinkCount = selectedSourceHandovers.reduce((count, handover) => count + (handover.documentation_links?.length || 0), 0)

  const resetProjectScan = (id: string) => {
    setSelectedProject(id)
    setScanState('standby')
    setScanSessionId(null)
    setScanStartedAt(null)
    setScanResponse(null)
    setOverview(null)
    setFindings([])
    setFindingsComplete(false)
    setProjectHandovers([])
    setScanHistory([])
    setHealth(null)
    setError(null)
    setPartialMessage(null)
    setSuccessMessage(null)
  }

  const runSentinel = useCallback(async () => {
    if (!selectedProject || ['initializing', 'scanning', 'analyzing', 'generating_report'].includes(scanState)) return
    const sessionId = newSessionId()
    const startedAt = new Date().toISOString()
    setScanSessionId(sessionId)
    setScanStartedAt(startedAt)
    setScanState('initializing')
    setScanResponse(null)
    setOverview(null)
    setFindings([])
    setFindingsComplete(false)
    setHealth(null)
    setProjectHandovers([])
    setError(null)
    setPartialMessage(null)
    setSuccessMessage(null)

    try {
      const historyBeforeScan = await fetchSentinelScanHistory(selectedProject).catch(() => [])
      setScanHistory(historyBeforeScan)
      const request = triggerSentinelScan({ project_id: selectedProject, actor_name: currentUserName })
      await wait(420)
      setScanState('scanning')
      const response = await request
      if (response.scan_id) setScanSessionId(response.scan_id)
      setScanResponse(response)
      setFindings(response.detected_findings || [])
      setScanState('analyzing')

      const [overviewResult, risksResult, handoversResult, healthResult, historyResult] = await Promise.allSettled([
        fetchSentinelOverview(selectedProject), fetchRisks({ project_id: selectedProject }), fetchHandovers(), fetchHealth(), fetchSentinelScanHistory(selectedProject),
      ])
      const incomplete: string[] = []
      if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value)
      else incomplete.push('project health')
      if (risksResult.status === 'fulfilled') { setFindings(risksResult.value); setFindingsComplete(true) }
      else { setFindingsComplete(false); incomplete.push('full findings list') }
      if (handoversResult.status === 'fulfilled') { setProjectHandovers(handoversResult.value.filter((handover) => handover.project_id === selectedProject)); setSourceDataAvailable(true) }
      else incomplete.push('handover activity and ownership')
      if (healthResult.status === 'fulfilled') setHealth(healthResult.value)
      else incomplete.push('system health')
      if (historyResult.status === 'fulfilled') setScanHistory(historyResult.value)
      else incomplete.push('scan history')

      setScanState('generating_report')
      await wait(360)
      if (incomplete.length) {
        setPartialMessage(`Scan completed. Some report sections could not load: ${incomplete.join(', ')}.`)
        setScanState('partial')
      } else {
        setSuccessMessage(response.message)
        setScanState('completed')
      }
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : 'Sentinel could not complete this scan.')
      setScanState('failed')
    }
  }, [selectedProject, scanState, currentUserName])

  const openFinding = async (finding: RiskAlert) => {
    setDetailFinding(finding)
    setResolutionNotes('')
    setSelectedHandoverId(projectHandovers[0]?.id || '')
    if (!canManage) return
    try {
      const eligible = await fetchEligibleAssignees()
      setAssignees(eligible)
      setSelectedAssigneeId(eligible[0]?.id || '')
    } catch {
      setAssignees([])
      setSelectedAssigneeId('')
    }
  }

  const handleAssign = async () => {
    if (!canManage || !selectedHandoverId || !selectedAssigneeId) return
    setAssigning(true)
    try {
      const updated = await assignHandover(selectedHandoverId, selectedAssigneeId, detailFinding ? `Sentinel finding: ${detailFinding.category}` : undefined)
      setProjectHandovers((current) => current.map((handover) => handover.id === updated.id ? updated : handover))
      setSuccessMessage(`Handover assigned to ${updated.assigned_to_name || 'the selected employee'}.`)
    } catch (assignmentError) {
      setError(assignmentError instanceof Error ? assignmentError.message : 'Could not assign the related handover.')
    } finally {
      setAssigning(false)
    }
  }

  const handleFindingAction = async (action: 'acknowledge' | 'resolve' | 'dismiss' | 'request_changes') => {
    if (!canManage || !detailFinding) return
    setResolving(true)
    try {
      const notes = resolutionNotes.trim() || (action === 'dismiss' ? 'Dismissed by manager after review.' : action === 'acknowledge' ? 'Acknowledged by manager for follow-up.' : action === 'request_changes' ? 'Handover changes requested by manager.' : 'Finding verified and resolved by manager.')
      const result = await remediateSentinelRisk(detailFinding.id, { action, actor_name: currentUserName, notes })
      setFindings((current) => current.map((finding) => finding.id === result.risk.id ? result.risk : finding))
      setOverview((current) => current ? {
        ...current,
        average_integrity_score: result.updated_integrity_score,
        projects: current.projects.map((project) => project.project_id !== selectedProject ? project : {
          ...project,
          integrity_score: result.updated_integrity_score,
          grade: result.updated_integrity_score >= 85 ? 'A' : result.updated_integrity_score >= 70 ? 'B' : result.updated_integrity_score >= 50 ? 'C' : result.updated_integrity_score >= 30 ? 'D' : 'F',
          active_findings_count: result.risk.is_resolved ? Math.max(0, project.active_findings_count - 1) : project.active_findings_count,
          critical_count: result.risk.is_resolved && result.risk.risk_level === 'critical' ? Math.max(0, project.critical_count - 1) : project.critical_count,
          high_count: result.risk.is_resolved && result.risk.risk_level === 'high' ? Math.max(0, project.high_count - 1) : project.high_count,
        }),
      } : current)
      setDetailFinding(result.risk)
      setSuccessMessage(result.message)
      setResolutionNotes('')
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not update the finding.')
    } finally {
      setResolving(false)
    }
  }

  const completion = useMemo(() => {
    const completed = projectHandovers.reduce((total, handover) => total + (handover.completed_tasks?.length || 0), 0)
    const pending = projectHandovers.reduce((total, handover) => total + (handover.pending_tasks?.length || 0), 0)
    const total = completed + pending
    return { completed, pending, total, percentage: total ? Math.round(completed / total * 100) : null }
  }, [projectHandovers])
  const projectDetail = overview?.projects.find((project) => project.project_id === selectedProject)
  const severityCounts = useMemo(() => findings.reduce((counts, finding) => {
    const severity = finding.risk_level.toLowerCase()
    if (severity in counts) counts[severity as keyof typeof counts] += 1
    return counts
  }, { critical: 0, high: 0, medium: 0, low: 0 }), [findings])
  const activeFindings = findings.filter((finding) => !finding.is_resolved)
  const knowledgeGaps = findings.filter((finding) => /MISSING|INCOMPLETE|BROKEN|UNSUPPORTED/i.test(finding.category))
  const importantLinks = useMemo(() => {
    const links: Array<{ url: string; label: string; type: 'Repository' | 'Documentation'; source: string }> = []
    const add = (value: string | null | undefined, type: 'Repository' | 'Documentation', source: string) => {
      if (!value) return
      try {
        const url = new URL(value)
        if (!['http:', 'https:'].includes(url.protocol) || links.some((item) => item.url === url.toString())) return
        links.push({ url: url.toString(), label: url.hostname + url.pathname, type, source })
      } catch { /* Ignore malformed or non-URL references. */ }
    }
    add(selectedProjectRecord?.repository_url, 'Repository', 'Project record')
    projectHandovers.forEach((handover) => {
      handover.repository_links?.forEach((link) => add(link, 'Repository', handover.employee_name))
      handover.documentation_links?.forEach((link) => add(link, 'Documentation', handover.employee_name))
    })
    return links
  }, [selectedProjectRecord, projectHandovers])
  const filteredFindings = useMemo(() => findings.filter((finding) => {
    if (selectedSeverity !== 'all' && finding.risk_level.toLowerCase() !== selectedSeverity) return false
    if (selectedCategory !== 'all' && finding.category !== selectedCategory) return false
    if (statusFilter === 'active' && finding.is_resolved) return false
    if (statusFilter === 'resolved' && !finding.is_resolved) return false
    const query = searchQuery.trim().toLowerCase()
    return !query || [finding.project_name, finding.category, finding.description, finding.recommended_action, finding.evidence_source || ''].some((value) => value.toLowerCase().includes(query))
  }), [findings, selectedSeverity, selectedCategory, statusFilter, searchQuery])

  const previousScan = scanHistory.find((session) => session.scan_id !== scanResponse?.scan_id) || null
  const comparison = useMemo(() => {
    if (!findingsComplete || !previousScan?.active_finding_ids) return null
    const previousActive = new Set(previousScan.active_finding_ids)
    const currentActive = findings.filter((finding) => !finding.is_resolved)
    const currentById = new Map(findings.map((finding) => [finding.id, finding]))
    const newFindings = currentActive.filter((finding) => !previousActive.has(finding.id))
    const recurringFindings = currentActive.filter((finding) => previousActive.has(finding.id))
    const resolvedFindings = [...previousActive].filter((id) => currentById.get(id)?.is_resolved)
    const removedFromCurrent = [...previousActive].filter((id) => !currentById.has(id))
    return { newFindings, recurringFindings, resolvedFindings, removedFromCurrent }
  }, [previousScan, findings, findingsComplete])

  const resultsVisible = scanState === 'completed' || scanState === 'partial'
  const isRunning = ['initializing', 'scanning', 'analyzing', 'generating_report'].includes(scanState)
  const activeStageIndex = stages.findIndex((stage) => stage.key === scanState)

  return (
    <main className={`section-container sentinel-page sentinel-state-${scanState}`}>
      {scanState === 'standby' && <>
        <header className="sentinel-standby">
          <div className="sentinel-brand-block">
            <span className="sentinel-eyebrow"><ShieldAlert size={15} /> SYNORA SENTINEL <i /> PROJECT INTELLIGENCE</span>
            <h1>Scan a project.<br /><em>Protect what it knows.</em></h1>
            <p>Sentinel checks project handovers for missing knowledge, unsupported work claims, broken references, and ownership risks.</p>
            <div className="sentinel-project-control">
              <label htmlFor="sentinel-project">Project to inspect</label>
              <select id="sentinel-project" value={selectedProject} onChange={(event) => resetProjectScan(event.target.value)} disabled={sourceLoading}>
                <option value="">{sourceLoading ? 'Loading projects…' : 'Choose a project'}</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
              <button type="button" className="sentinel-run-button" onClick={() => void runSentinel()} disabled={!selectedProject || sourceLoading}>
                <Activity size={18} /> RUN SENTINEL <ArrowUpRight size={16} />
              </button>
            </div>
          </div>
          <div className="sentinel-standby-status"><span><Activity size={20} /></span><div><b>STANDBY</b><small>Awaiting project selection</small></div></div>
        </header>
        {selectedProject && <section className="sentinel-standby-sources" aria-label="Data source availability">
          <div><span className="sentinel-source-led" /><b>Data sources</b><small>Availability for {selectedProjectName}</small></div>
          <span><Database size={15} /> Project record <i>Available</i></span>
          <span><FileText size={15} /> Handover records <i>{sourceLoading ? 'Checking' : sourceDataAvailable ? `${selectedSourceHandovers.length} available` : 'Unavailable'}</i></span>
          <span><GitBranch size={15} /> Repositories <i>{sourceLoading ? 'Checking' : !sourceDataAvailable && !selectedProjectRecord?.repository_url ? 'Unavailable' : repositoryCount ? `${repositoryCount} recorded` : 'None recorded'}</i></span>
          <span><Link2 size={15} /> Documentation <i>{sourceLoading ? 'Checking' : sourceDataAvailable ? documentLinkCount ? `${documentLinkCount} links` : 'None recorded' : 'Unavailable'}</i></span>
        </section>}
        <p className="sentinel-standby-note">No project findings or recommendations are loaded until you run Sentinel.</p>
        {error && <div className="sentinel-inline-error" role="alert">{error}<button onClick={() => setError(null)} aria-label="Dismiss error"><X size={16} /></button></div>}
      </>}

      {isRunning && <section className="sentinel-scan-screen" aria-live="polite" aria-busy="true">
        <div className="sentinel-scan-header"><span className="sentinel-eyebrow"><i /> SENTINEL LIVE SCAN · {selectedProjectName}</span><span className="sentinel-session-ref">RUN REF {scanSessionId?.slice(0, 8).toUpperCase()}</span></div>
        <div className="sentinel-scan-layout">
          <div className="sentinel-scan-console">
            <span className="sentinel-eyebrow">INTELLIGENCE ENGINE</span><h2>{scanState === 'initializing' ? 'Opening secure scan session' : scanState === 'scanning' ? 'Inspecting project records' : scanState === 'analyzing' ? 'Correlating findings and evidence' : 'Generating project report'}</h2>
            <p className="sentinel-live-disclaimer">The Sentinel endpoint returns one completed scan response. Stage indicators show the request and report workflow; the backend does not stream per-file progress.</p>
            <ol className="sentinel-stage-list">{stages.map((stage, index) => <li key={stage.key} className={index < activeStageIndex ? 'done' : index === activeStageIndex ? 'current' : ''}><span>{index < activeStageIndex ? <Check size={14} /> : String(index + 1).padStart(2, '0')}</span>{stage.label}<i /></li>)}</ol>
            <div className="sentinel-scan-source-list"><b>PROJECT SOURCES</b><span><CheckCircle2 size={14} /> Project and handover records</span><span><CheckCircle2 size={14} /> Recorded repository and documentation links</span><span><CheckCircle2 size={14} /> Knowledge ownership and task status</span></div>
            <div className="sentinel-live-counters"><div><small>HANDOVERS SCANNED</small><b>{scanResponse ? scanResponse.scanned_handovers_count : '—'}</b></div><div><small>NEW FINDINGS</small><b>{scanResponse ? scanResponse.new_findings_created : '—'}</b></div><div><small>ACTIVE FINDINGS</small><b>{scanResponse ? scanResponse.active_findings_total : '—'}</b></div></div>
            {scanResponse?.detected_findings?.length ? <div className="sentinel-live-feed"><b>SERVER DETECTIONS</b>{scanResponse.detected_findings.slice(0, 3).map((finding) => <span key={finding.id}><i className={finding.risk_level} />{finding.category.replaceAll('_', ' ')} · {finding.risk_level}</span>)}</div> : null}
          </div>
        </div>
      </section>}

      {scanState === 'failed' && <section className="sentinel-outcome sentinel-outcome-failed" role="alert"><Siren size={30} /><div><span className="sentinel-eyebrow">SCAN FAILED</span><h2>Sentinel could not complete the scan.</h2><p>{error || 'The server did not confirm a completed scan.'}</p></div><button className="sentinel-run-button" onClick={() => void runSentinel()}><RefreshCw size={16} /> Try again</button></section>}

      {resultsVisible && <>
        <header className="sentinel-results-topbar"><div><span className="sentinel-eyebrow"><ShieldCheck size={14} /> SCAN REPORT · {scanState === 'partial' ? 'PARTIAL' : 'COMPLETED'}</span><h1>{selectedProjectName}</h1><p>Project intelligence generated from completed Sentinel scan data.</p></div><div className="sentinel-results-actions"><span className="sentinel-session-ref">RUN {scanSessionId?.slice(0, 8).toUpperCase()}</span><button className="sentinel-rescan-button" onClick={() => void runSentinel()}><RefreshCw size={15} /> RESCAN</button></div></header>
        {error && <div className="sentinel-inline-error" role="alert">{error}<button onClick={() => setError(null)} aria-label="Dismiss error"><X size={16} /></button></div>}
        {partialMessage && <div className="sentinel-inline-warning" role="status"><AlertTriangle size={16} />{partialMessage}</div>}
        {successMessage && <div className="sentinel-inline-success" role="status"><CheckCircle2 size={16} />{successMessage}</div>}

        <section className="sentinel-overview-grid" aria-label="Project health overview">
          <article className="sentinel-module sentinel-health-module"><div className="sentinel-module-heading"><span><ShieldCheck size={17} /> PROJECT HEALTH</span><b>{projectDetail?.grade ? `GRADE ${projectDetail.grade}` : 'SCAN DATA'}</b></div><div className="sentinel-health-score">{projectDetail ? `${projectDetail.integrity_score}%` : '—'}<small>integrity</small></div><div className="sentinel-health-bar"><i style={{ width: `${Math.max(0, Math.min(100, projectDetail?.integrity_score || 0))}%` }} /></div><div className="sentinel-health-meta"><span>{projectHandovers.length} handovers</span><span>{completion.percentage == null ? 'No task data' : `${completion.percentage}% task completion`}</span></div></article>
          <article className="sentinel-module sentinel-risk-summary"><div className="sentinel-module-heading"><span><Siren size={17} /> RISK INTELLIGENCE</span><b>{activeFindings.length} active</b></div><div className="sentinel-risk-counts">{(['critical', 'high', 'medium', 'low'] as const).map((level) => <div className={`risk-${level}`} key={level}><i /><strong>{severityCounts[level]}</strong><small>{level}</small></div>)}</div><small className="sentinel-module-foot">Counts reflect findings returned for this project.</small></article>
          <article className="sentinel-module sentinel-completion-module"><div className="sentinel-module-heading"><span><Activity size={17} /> COMPLETION</span><b>HANDOVER TASKS</b></div>{completion.percentage == null ? <div className="sentinel-no-data">No tracked tasks</div> : <><div className="sentinel-completion-visual"><div className="sentinel-completion-donut" style={{ background: `conic-gradient(#00ffb2 ${completion.percentage}%, #173331 ${completion.percentage}% 100%)` }}><span>{completion.percentage}%</span></div><div><b>{completion.completed}</b><small>completed</small><b>{completion.pending}</b><small>pending</small></div></div><div className="sentinel-task-progress-list">{projectHandovers.filter((handover) => (handover.completed_tasks?.length || 0) + (handover.pending_tasks?.length || 0) > 0).slice(0, 3).map((handover) => { const done = handover.completed_tasks?.length || 0; const total = done + (handover.pending_tasks?.length || 0); return <div key={handover.id}><span>{handover.employee_name}</span><b>{Math.round(done / total * 100)}%</b><i><em style={{ width: `${Math.round(done / total * 100)}%` }} /></i></div> })}</div></>}</article>
        </section>

        <section className="sentinel-analysis-grid">
          <article className="sentinel-module sentinel-gap-module"><div className="sentinel-module-heading"><span><Network size={17} /> KNOWLEDGE GAP DETECTOR</span><b>{knowledgeGaps.length} gaps</b></div>{knowledgeGaps.length ? <ul className="sentinel-compact-list">{knowledgeGaps.slice(0, 6).map((finding) => <li key={finding.id}><i className={finding.risk_level} /><div><b>{finding.category.replaceAll('_', ' ')}</b><small>{finding.description}</small></div><button onClick={() => void openFinding(finding)} aria-label={`Inspect ${finding.category.replaceAll('_', ' ')}`}><ArrowUpRight size={15} /></button></li>)}</ul> : <p className="sentinel-empty-copy">This completed scan returned no knowledge gap findings.</p>}</article>
          <article className="sentinel-module sentinel-activity-module"><div className="sentinel-module-heading"><span><Clock3 size={17} /> PROJECT ACTIVITY</span><b>{projectHandovers.length} records</b></div>{projectHandovers.length ? <ul className="sentinel-activity-list">{[...projectHandovers].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5).map((handover) => <li key={handover.id}><i /><div><b>{handover.employee_name}</b><span>{handover.status.replaceAll('_', ' ')} · updated {new Date(handover.updated_at).toLocaleDateString()}</span></div></li>)}</ul> : <p className="sentinel-empty-copy">No handover activity is available for this project.</p>}</article>
          <article className="sentinel-module sentinel-ownership-module"><div className="sentinel-module-heading"><span><Users size={17} /> DEPENDENCIES & OWNERSHIP</span><b>{projectHandovers.length} handovers</b></div>{projectHandovers.length ? <ul className="sentinel-ownership-list">{projectHandovers.slice(0, 5).map((handover) => <li key={handover.id}><div><b>{handover.assigned_to_name || handover.employee_name}</b><small>{handover.assigned_to_name ? 'Assigned owner' : 'Submitting employee'}</small></div><span>{handover.critical_dependencies?.length || 0} dependencies</span><p>{handover.critical_dependencies?.slice(0, 2).join(' · ') || 'No critical dependencies recorded'}</p></li>)}</ul> : <p className="sentinel-empty-copy">No handover ownership or dependency records are available.</p>}</article>
          <article className="sentinel-module sentinel-recommendations-module"><div className="sentinel-module-heading"><span><ShieldAlert size={17} /> SENTINEL RECOMMENDATIONS</span><b>Evidence based</b></div>{activeFindings.filter((finding) => finding.recommended_action).length ? <ul className="sentinel-recommendation-list">{activeFindings.filter((finding) => finding.recommended_action).slice(0, 5).map((finding) => <li key={finding.id}><span className={`sentinel-severity-pill ${finding.risk_level}`}>{finding.risk_level}</span><div><b>{finding.category.replaceAll('_', ' ')}</b><p>{finding.recommended_action}</p><button onClick={() => void openFinding(finding)}>Review finding <ArrowUpRight size={13} /></button></div></li>)}</ul> : <p className="sentinel-empty-copy">No corrective actions were returned by this scan.</p>}</article>
          <article className="sentinel-module sentinel-resolution-module"><div className="sentinel-module-heading"><span><CheckCircle2 size={17} /> MANAGER RESOLUTION CENTER</span><b>{activeFindings.length} open</b></div><div className="sentinel-resolution-summary"><span><b>{activeFindings.filter((finding) => findingStatus(finding) === 'Acknowledged').length}</b> acknowledged</span><span><b>{findings.filter((finding) => finding.is_resolved).length}</b> resolved</span><span><b>{projectHandovers.filter((handover) => Boolean(handover.assigned_to)).length}</b> assigned handovers</span></div>{activeFindings.length ? <ul className="sentinel-resolution-list">{activeFindings.slice(0, 4).map((finding) => <li key={finding.id}><span className={`sentinel-risk-dot ${finding.risk_level}`} /><div><b>{finding.category.replaceAll('_', ' ')}</b><small>{findingStatus(finding)}</small></div><button onClick={() => void openFinding(finding)}>{canManage ? 'Review case' : 'Inspect'} <ArrowUpRight size={13} /></button></li>)}</ul> : <p className="sentinel-empty-copy">No open findings require manager review.</p>}</article>
          <article className="sentinel-module sentinel-system-module"><div className="sentinel-module-heading"><span><Database size={17} /> SYSTEM HEALTH</span><b>{health?.status || 'Unavailable'}</b></div><div className="sentinel-system-readouts"><div><span>API service</span><b>{health?.service || '—'}</b></div><div><span>Database</span><b>{health?.database || health?.database_type || '—'}</b></div><div><span>Response latency</span><b>{health?.latency_ms != null ? `${health.latency_ms} ms` : '—'}</b></div><div><span>Checked</span><b>{health?.timestamp ? new Date(health.timestamp).toLocaleTimeString() : 'Not available'}</b></div></div></article>
          <article className="sentinel-module sentinel-links-module"><div className="sentinel-module-heading"><span><Link2 size={17} /> IMPORTANT LINKS & REPOSITORIES</span><b>{importantLinks.length} recorded</b></div>{importantLinks.length ? <ul className="sentinel-links-list">{importantLinks.map((link) => <li key={`${link.url}-${link.source}`}><span>{link.type === 'Repository' ? <GitBranch size={15} /> : <FileText size={15} />}</span><div><b>{link.type}</b><small>{link.source}</small></div><a href={link.url} target="_blank" rel="noreferrer noopener" title={link.url}>{link.label}<ExternalLink size={13} /></a></li>)}</ul> : <p className="sentinel-empty-copy">No repository or documentation links are recorded for this project.</p>}</article>
        </section>

        <section className="sentinel-module sentinel-findings-module" aria-labelledby="sentinel-findings-title"><div className="sentinel-module-heading sentinel-findings-heading"><span id="sentinel-findings-title"><Siren size={17} /> INTERACTIVE FINDINGS & EVIDENCE</span><b>{filteredFindings.length} / {findings.length}</b></div><div className="sentinel-findings-toolbar"><label><Search size={15} /><input placeholder="Search findings and evidence" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} /></label><select aria-label="Filter by severity" value={selectedSeverity} onChange={(event) => setSelectedSeverity(event.target.value)}><option value="all">All severities</option>{['critical', 'high', 'medium', 'low'].map((value) => <option key={value}>{value}</option>)}</select><select aria-label="Filter by category" value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}><option value="all">All categories</option>{[...new Set(findings.map((finding) => finding.category))].map((value) => <option key={value}>{value}</option>)}</select><div className="sentinel-status-filter">{(['active', 'resolved', 'all'] as const).map((value) => <button key={value} className={statusFilter === value ? 'selected' : ''} onClick={() => setStatusFilter(value)}>{value} {value === 'all' ? findings.length : findings.filter((finding) => value === 'resolved' ? finding.is_resolved : !finding.is_resolved).length}</button>)}</div></div>
          {filteredFindings.length ? <div className="sentinel-finding-list">{filteredFindings.map((finding) => <button className="sentinel-finding-row" key={finding.id} onClick={() => void openFinding(finding)}><span className={`sentinel-risk-dot ${finding.risk_level}`} /><span className="sentinel-finding-category">{finding.category.replaceAll('_', ' ')}</span><span className="sentinel-finding-description-short">{finding.description}</span><span className="sentinel-finding-status">{findingStatus(finding)}</span><ArrowUpRight size={15} /></button>)}</div> : <p className="sentinel-empty-copy">No findings match the current filters.</p>}
        </section>

        <section className="sentinel-report-grid"><article className="sentinel-module"><div className="sentinel-module-heading"><span><FileText size={17} /> SCAN REPORT</span><b>Confirmed by backend</b></div><div className="sentinel-report-metrics"><div><small>Handovers scanned</small><b>{scanResponse?.scanned_handovers_count ?? '—'}</b></div><div><small>New findings created</small><b>{scanResponse?.new_findings_created ?? '—'}</b></div><div><small>Active findings</small><b>{scanResponse?.active_findings_total ?? '—'}</b></div><div><small>Integrity score</small><b>{scanResponse ? `${scanResponse.integrity_score}%` : '—'}</b></div></div><p>{scanResponse?.message}</p><small>Run started {scanStartedAt ? new Date(scanStartedAt).toLocaleString() : '—'} · {scanSessionId?.slice(0, 8).toUpperCase()}</small></article>
      <article className="sentinel-module"><div className="sentinel-module-heading"><span><Activity size={17} /> HISTORICAL COMPARISON</span><b>{previousScan ? `vs ${new Date(previousScan.timestamp).toLocaleDateString()}` : 'First run'}</b></div>{comparison ? <div className="sentinel-comparison-grid"><div><b>{comparison.newFindings.length}</b><small>New</small></div><div><b>{comparison.recurringFindings.length}</b><small>Recurring</small></div><div><b>{comparison.resolvedFindings.length}</b><small>Resolved</small></div><div><b>{comparison.removedFromCurrent.length}</b><small>No longer active</small></div></div> : <p className="sentinel-empty-copy">{!findingsComplete ? 'Comparison unavailable until the full findings list is loaded.' : previousScan ? 'This older scan has no saved finding snapshot for comparison.' : 'Run Sentinel again to compare findings against the prior recorded scan.'}</p>}{scanHistory.length > 0 && <ol className="sentinel-history-list">{scanHistory.slice(0, 4).map((session) => <li key={session.scan_id}><span>{new Date(session.timestamp).toLocaleString()}</span><b>{session.new_findings_created ?? '—'} new · {session.active_findings_total ?? '—'} active · {session.integrity_score == null ? '—' : `${session.integrity_score}%`}</b></li>)}</ol>}</article>
        </section>
      </>}

      {detailFinding && <div className="sentinel-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailFinding(null) }}><section className="sentinel-detail-modal" role="dialog" aria-modal="true" aria-labelledby="sentinel-detail-title" onKeyDown={(event) => { if (event.key === 'Escape') setDetailFinding(null) }}><header><div><span className={`sentinel-severity-pill ${detailFinding.risk_level}`}>{findingStatus(detailFinding)}</span><h2 id="sentinel-detail-title">{detailFinding.category.replaceAll('_', ' ')}</h2></div><button onClick={() => setDetailFinding(null)} aria-label="Close finding details"><X size={19} /></button></header><div className="sentinel-detail-body"><section><small>WHY SENTINEL FLAGGED THIS</small><p>{detailFinding.description}</p></section><section><small>SUPPORTING EVIDENCE</small><p>{detailFinding.evidence_source || 'The scan did not attach a separate evidence reference. The finding description above is the evidence returned by Sentinel.'}</p></section><section><small>RECOMMENDED CORRECTIVE ACTION</small><p>{detailFinding.recommended_action || 'No corrective action was included in the scan response.'}</p></section><section><small>POTENTIAL IMPACT</small><p>{detailFinding.risk_level.toLowerCase()} severity · assess the described continuity or handover risk before closing this finding.</p></section><small>Detected {new Date(detailFinding.detected_at).toLocaleString()} · Confidence {detailFinding.confidence_score == null ? 'not provided' : `${Math.round(detailFinding.confidence_score * 100)}%`}</small>
            {canManage && projectHandovers.length > 0 && <div className="sentinel-assignment"><h3>Assign related handover</h3><label>Handover<select value={selectedHandoverId} onChange={(event) => setSelectedHandoverId(event.target.value)}>{projectHandovers.map((handover) => <option key={handover.id} value={handover.id}>{handover.employee_name} · {handover.status}</option>)}</select></label><label>Responsible employee<select value={selectedAssigneeId} onChange={(event) => setSelectedAssigneeId(event.target.value)}><option value="">Select an employee</option>{assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.full_name} · {assignee.email}</option>)}</select></label><button disabled={assigning || !selectedAssigneeId} onClick={() => void handleAssign()}>{assigning ? 'Assigning…' : 'Assign handover'}</button></div>}
            {canManage && <label className="sentinel-resolution-notes">Manager note<textarea value={resolutionNotes} onChange={(event) => setResolutionNotes(event.target.value)} placeholder="Record review context or resolution evidence" rows={3} /></label>}
          </div>{canManage && <footer><button disabled={resolving || detailFinding.is_resolved} onClick={() => void handleFindingAction('acknowledge')}>Acknowledge</button><button disabled={resolving || detailFinding.is_resolved} onClick={() => void handleFindingAction('request_changes')}>Request changes</button><button disabled={resolving || detailFinding.is_resolved} onClick={() => void handleFindingAction('dismiss')}>Dismiss</button><button className="resolve" disabled={resolving || detailFinding.is_resolved} onClick={() => void handleFindingAction('resolve')}>{resolving ? 'Saving…' : detailFinding.is_resolved ? 'Resolved' : 'Resolve'}</button></footer>}</section></div>}
    </main>
  )
}
