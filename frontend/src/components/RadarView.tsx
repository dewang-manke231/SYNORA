import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertTriangle, Boxes, Check, CheckCircle2, CircleDot, Clock3, Cpu, Database, FileText, FileWarning, GitBranch, Layers3, Network, Play, Radio, RefreshCw, ScanLine, Search, Shield, UserCheck, Users, X } from 'lucide-react'
import type { DocumentItem, HandoverItem, KnowledgeGapItem, KnowledgeNode, ProjectRecord, RadarOverview } from '../types'
import { fetchDocuments, fetchHandovers, fetchKnowledgeNodes, fetchProjects, fetchRadarOverview, fetchRadarRisks, remediateRadarRisk, triggerRadarScan } from '../services/api'
import type { RadarTarget } from './LiveRadarScene'

const LiveRadarScene = lazy(() => import('./LiveRadarScene').then((module) => ({ default: module.LiveRadarScene })))

type MissingFile = { filename: string; reason: string; priority: 'High' | 'Medium' }
type ScanSummary = { newFindings: number; coverage: number; indexedFiles: number; at: string }
type StatusFilter = 'open' | 'resolved' | 'all'
type ScanMode = 'realtime' | 'deep'
type FeedItem = { id: string; kind: string; severity: string; title: string; detail: string; time: string }

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low']
const RADAR_MARKS = Array.from({ length: 72 }, (_, index) => {
  const angle = (index / 72) * Math.PI * 2 - Math.PI / 2
  const inner = index % 6 === 0 ? 207 : index % 3 === 0 ? 211 : 215
  return { x1: 250 + Math.cos(angle) * inner, y1: 250 + Math.sin(angle) * inner, x2: 250 + Math.cos(angle) * 221, y2: 250 + Math.sin(angle) * 221 }
})

const findMissingFiles = (documents: DocumentItem[]): MissingFile[] => {
  if (!documents.length) return []
  const names = documents.map((document) => {
    const sourceName = document.metadata_tags?.original_filename || document.filename
    return String(sourceName).replaceAll('\\', '/').split('/').pop()?.toLowerCase() || ''
  })
  const missing: MissingFile[] = []
  if (!names.some((name) => /^readme(?:\.[^.]*)?$/.test(name))) {
    missing.push({ filename: 'README.md', reason: 'No project overview was found in the indexed files.', priority: 'Medium' })
  }

  const lockChecks: Array<{ manifests: string[]; locks: string[]; label: string }> = [
    { manifests: ['package.json'], locks: ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'], label: 'JavaScript' },
    { manifests: ['cargo.toml'], locks: ['cargo.lock'], label: 'Rust' },
    { manifests: ['go.mod'], locks: ['go.sum'], label: 'Go' },
    { manifests: ['composer.json'], locks: ['composer.lock'], label: 'PHP' },
    { manifests: ['gemfile'], locks: ['gemfile.lock'], label: 'Ruby' },
    { manifests: ['pipfile'], locks: ['pipfile.lock'], label: 'Pipenv' },
    { manifests: ['pyproject.toml'], locks: ['poetry.lock', 'uv.lock'], label: 'Python' },
  ]
  for (const check of lockChecks) {
    if (names.some((name) => check.manifests.includes(name)) && !names.some((name) => check.locks.includes(name))) {
      missing.push({ filename: `${check.label} dependency lockfile`, reason: `A ${check.label} dependency manifest is indexed, but no supported lockfile was found.`, priority: 'High' })
    }
  }
  return missing
}

const severityRank = (value: string) => Math.max(0, SEVERITY_ORDER.indexOf(value.toLowerCase()))
const formatTime = (value?: string | null) => value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'

function CoverageRing({ value }: { value?: number }) {
  const bounded = Math.max(0, Math.min(100, value ?? 0))
  const circumference = 2 * Math.PI * 39
  return <div className="radar-coverage-ring" aria-label={value == null ? 'Coverage unavailable' : `${Math.round(bounded)} percent coverage`}>
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle className="track" cx="50" cy="50" r="39" /><circle className="value" cx="50" cy="50" r="39" strokeDasharray={`${circumference * bounded / 100} ${circumference}`} /></svg>
    <div><strong>{value == null ? '—' : `${Math.round(bounded)}%`}</strong><span>COVERAGE</span></div>
  </div>
}

function KnowledgeGlobe({ nodes }: { nodes: KnowledgeNode[] }) {
  const points = useMemo(() => nodes.slice(0, 14).map((node, index) => {
    let hash = 2166136261
    for (let i = 0; i < node.id.length; i += 1) hash = Math.imul(hash ^ node.id.charCodeAt(i), 16777619)
    const angle = ((hash >>> 0) % 360) * Math.PI / 180
    const radius = 20 + ((hash >>> 8) % 48)
    return { id: node.id, label: node.label, x: 120 + Math.cos(angle) * radius, y: 100 + Math.sin(angle) * radius * 0.82, index }
  }), [nodes])
  return <div className="radar-globe-wrap" aria-label={`Knowledge topology globe with ${nodes.length} indexed graph entities`}>
    <svg viewBox="0 0 240 200" role="img" aria-label="Schematic holographic view of indexed knowledge graph entities">
      <defs><radialGradient id="radar-globe-fill"><stop offset="0" stopColor="#0c4440" stopOpacity=".62" /><stop offset="1" stopColor="#031514" stopOpacity=".2" /></radialGradient><clipPath id="radar-globe-clip"><circle cx="120" cy="100" r="69" /></clipPath></defs>
      <ellipse className="radar-globe-orbit orbit-a" cx="120" cy="100" rx="100" ry="28" />
      <ellipse className="radar-globe-orbit orbit-b" cx="120" cy="100" rx="96" ry="39" transform="rotate(-34 120 100)" />
      <circle className="radar-globe-body" cx="120" cy="100" r="69" fill="url(#radar-globe-fill)" />
      <g className="radar-globe-surface" clipPath="url(#radar-globe-clip)">
        <g className="radar-globe-grid">
          <ellipse cx="120" cy="100" rx="27" ry="69" /><ellipse cx="120" cy="100" rx="49" ry="69" />
          <ellipse cx="120" cy="100" rx="69" ry="24" /><ellipse cx="120" cy="100" rx="69" ry="47" />
          <path d="M51 100h138M120 31v138" />
          {points.slice(1).map((point, index) => <line key={`${point.id}-edge`} x1={points[index].x} y1={points[index].y} x2={point.x} y2={point.y} />)}
        </g>
        {points.map((point) => <g key={point.id} className="radar-globe-node" style={{ animationDelay: `${point.index * 110}ms` }}><circle cx={point.x} cy={point.y} r="5" /><circle className="halo" cx={point.x} cy={point.y} r="9" /></g>)}
      </g>
      <path className="radar-globe-scanline" d="M53 77h134" />
    </svg>
    <div className="radar-globe-caption"><span>KNOWLEDGE TOPOLOGY</span><strong>{nodes.length.toLocaleString()} <small>entities</small></strong></div>
  </div>
}

export const RadarView: React.FC<{ projectId?: string; onOpenProjects?: (projectId: string, projectName: string) => void }> = ({ projectId, onOpenProjects }) => {
  const [overview, setOverview] = useState<RadarOverview | null>(null)
  const [risks, setRisks] = useState<KnowledgeGapItem[]>([])
  const [projects, setProjects] = useState<ProjectRecord[]>([])
  const [documents, setDocuments] = useState<DocumentItem[]>([])
  const [knowledgeNodes, setKnowledgeNodes] = useState<KnowledgeNode[]>([])
  const [handovers, setHandovers] = useState<HandoverItem[]>([])
  const [selectedProject, setSelectedProject] = useState(projectId || '')
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [scanMode, setScanMode] = useState<ScanMode>('realtime')
  const [scannedProjectId, setScannedProjectId] = useState('')
  const [scanSummary, setScanSummary] = useState<ScanSummary | null>(null)
  const [lastScanAt, setLastScanAt] = useState('')
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [query, setQuery] = useState('')
  const [severity, setSeverity] = useState('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open')
  const [resolvingRisk, setResolvingRisk] = useState<KnowledgeGapItem | null>(null)
  const [resolverName, setResolverName] = useState('Workspace Manager')
  const [resolutionNotes, setResolutionNotes] = useState('')
  const [submittingResolution, setSubmittingResolution] = useState(false)
  const scopeRequestId = useRef(0)

  const refreshRadarData = useCallback(async (targetProjectId: string) => {
    const requestId = ++scopeRequestId.current
    if (!targetProjectId) {
      setOverview(null)
      setRisks([])
      setDocuments([])
      setKnowledgeNodes([])
      setHandovers([])
      setLoading(false)
      return
    }
    setLoading(true)
    const [overviewResult, riskResult, documentResult, nodeResult, handoverResult] = await Promise.allSettled([
      fetchRadarOverview(targetProjectId),
      fetchRadarRisks({ project_id: targetProjectId }),
      fetchDocuments({ project_id: targetProjectId }),
      fetchKnowledgeNodes({ project_id: targetProjectId }),
      fetchHandovers(),
    ])
    if (requestId !== scopeRequestId.current) return
    const errors: string[] = []
    if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value)
    else errors.push(overviewResult.reason instanceof Error ? overviewResult.reason.message : 'Coverage could not be loaded.')
    if (riskResult.status === 'fulfilled') setRisks(riskResult.value)
    else errors.push(riskResult.reason instanceof Error ? riskResult.reason.message : 'Findings could not be loaded.')
    if (documentResult.status === 'fulfilled') setDocuments(documentResult.value)
    else errors.push(documentResult.reason instanceof Error ? documentResult.reason.message : 'Project inventory could not be loaded.')
    if (nodeResult.status === 'fulfilled') setKnowledgeNodes(nodeResult.value)
    else setKnowledgeNodes([])
    if (handoverResult.status === 'fulfilled') setHandovers(handoverResult.value.filter((handover) => handover.project_id === targetProjectId))
    else setHandovers([])
    setError(errors.join(' '))
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchProjects().then(setProjects).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Projects could not be loaded.'))
  }, [])

  useEffect(() => {
    setSelectedProject(projectId || '')
    setScannedProjectId('')
    setScanSummary(null)
    setLastScanAt('')
    void refreshRadarData(projectId || '')
  }, [projectId, refreshRadarData])

  const selectedCoverage = overview?.projects.find((project) => project.id === selectedProject)
  const selectedProjectRecord = projects.find((project) => project.id === selectedProject)
  const selectedProjectName = selectedProjectRecord?.name || selectedCoverage?.name || ''
  const coverage = scanSummary?.coverage ?? selectedCoverage?.knowledge_coverage_score
  const missingFiles = useMemo(() => findMissingFiles(documents), [documents])
  const projectRisks = useMemo(() => risks.filter((risk) => risk.project_id === selectedProject), [risks, selectedProject])
  const openRisks = projectRisks.filter((risk) => !risk.is_resolved)
  const openCount = openRisks.length
  const resolvedCount = projectRisks.length - openCount
  const detections = useMemo<RadarTarget[]>(() => scannedProjectId !== selectedProject ? [] : [
    ...openRisks.map((risk) => ({ id: risk.id, label: risk.module_name, severity: risk.severity })),
    ...missingFiles.map((file) => ({ id: `file-${selectedProject}-${file.filename}`, label: file.filename, severity: file.priority.toLowerCase() })),
  ], [scannedProjectId, selectedProject, openRisks, missingFiles])
  const targetTotal = detections.length
  const severityCounts = useMemo(() => Object.fromEntries(SEVERITY_ORDER.map((level) => [level, detections.filter((detection) => detection.severity.toLowerCase() === level).length])) as Record<string, number>, [detections])
  const riskDonut = useMemo(() => {
    if (!targetTotal) return 'conic-gradient(rgba(0,245,233,.18) 0 100%)'
    const total = Math.max(1, targetTotal)
    const stops = SEVERITY_ORDER.map((level) => severityCounts[level])
    const colors = ['#ff4d57', '#ff7b56', '#ffb547', '#00f5e9']
    let end = 0
    const parts = stops.map((count, index) => {
      const start = end
      end += count / total * 100
      return `${colors[index]} ${start}% ${end}%`
    })
    return `conic-gradient(${parts.join(', ')})`
  }, [severityCounts, targetTotal])
  const highRiskShare = targetTotal ? Math.round(((severityCounts.critical + severityCounts.high) / targetTotal) * 100) : null
  const filteredRisks = useMemo(() => projectRisks.filter((risk) => {
    if (statusFilter === 'open' && risk.is_resolved) return false
    if (statusFilter === 'resolved' && !risk.is_resolved) return false
    if (severity !== 'all' && risk.severity.toLowerCase() !== severity) return false
    const text = `${risk.module_name} ${risk.gap_type} ${risk.description} ${risk.recommended_remediation || ''}`.toLowerCase()
    return text.includes(query.trim().toLowerCase())
  }), [projectRisks, statusFilter, severity, query])

  const feedItems = useMemo<FeedItem[]>(() => {
    if (scannedProjectId !== selectedProject) return []
    const items: FeedItem[] = []
    if (lastScanAt) items.push({ id: 'last-scan', kind: 'Process update', severity: 'low', title: 'Project scan completed', detail: `${scanSummary?.indexedFiles ?? documents.length} indexed artifacts checked`, time: lastScanAt })
    for (const file of missingFiles) items.push({ id: `missing-${file.filename}`, kind: 'Missing artifact', severity: file.priority.toLowerCase(), title: file.filename, detail: file.reason, time: lastScanAt })
    for (const risk of openRisks) items.push({ id: risk.id, kind: risk.gap_type.replaceAll('_', ' ').toLowerCase(), severity: risk.severity, title: risk.module_name, detail: risk.description, time: risk.detected_at })
    return items.sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || b.time.localeCompare(a.time)).slice(0, 8)
  }, [scannedProjectId, selectedProject, lastScanAt, scanSummary, documents.length, missingFiles, openRisks])

  const chooseProject = (id: string) => {
    setSelectedProject(id)
    setScannedProjectId('')
    setScanSummary(null)
    setLastScanAt('')
    setError('')
    setSuccessMessage('')
    void refreshRadarData(id)
  }

  const handleScan = async () => {
    if (!selectedProject || scanning) return
    const targetProjectId = selectedProject
    setScanning(true)
    setError('')
    setSuccessMessage('')
    setScanSummary(null)
    try {
      const startedAt = Date.now()
      const result = await triggerRadarScan({ project_id: targetProjectId, actor_name: 'Knowledge Loss Radar' })
      const [freshDocuments, deepNodes, deepHandovers] = await Promise.all([
        fetchDocuments({ project_id: targetProjectId }),
        scanMode === 'deep' ? fetchKnowledgeNodes({ project_id: targetProjectId }) : Promise.resolve(knowledgeNodes),
        scanMode === 'deep' ? fetchHandovers() : Promise.resolve(handovers),
        new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, 1150 - (Date.now() - startedAt)))),
      ])
      if (scanMode === 'deep') {
        setKnowledgeNodes(deepNodes)
        setHandovers(deepHandovers.filter((handover) => handover.project_id === targetProjectId))
      }
      setDocuments(freshDocuments)
      await refreshRadarData(targetProjectId)
      const finishedAt = new Date().toISOString()
      setScannedProjectId(targetProjectId)
      setLastScanAt(finishedAt)
      setScanSummary({ newFindings: result.new_gaps_created, coverage: result.coverage_score, indexedFiles: freshDocuments.length, at: finishedAt })
      setSuccessMessage(result.message || 'Project scan completed.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Radar scan failed. Please try again.')
    } finally {
      setScanning(false)
    }
  }

  const handleResolve = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!resolvingRisk) return
    setSubmittingResolution(true)
    setError('')
    try {
      const response = await remediateRadarRisk(resolvingRisk.id, {
        action: 'resolve',
        actor_name: resolverName.trim() || 'Workspace Manager',
        notes: resolutionNotes.trim() || 'Reviewed and addressed in Knowledge Loss Radar.',
      })
      setSuccessMessage(response.message)
      setResolvingRisk(null)
      setResolutionNotes('')
      await refreshRadarData(selectedProject)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this finding.')
    } finally {
      setSubmittingResolution(false)
    }
  }

  const scanActive = Boolean(selectedProject && (scanning || scannedProjectId === selectedProject))
  const linkedRepo = Boolean(selectedProjectRecord?.repository_url)
  const projectHandovers = handovers.filter((handover) => handover.project_id === selectedProject)
  const systemStatuses = [
    { label: 'Data ingestion', value: loading ? 'SYNCING' : documents.length ? `${documents.length} FILES` : 'NO FILES', state: loading ? 'working' : documents.length ? 'online' : 'idle', icon: Database },
    { label: 'AI analysis', value: scanning ? 'ANALYZING' : scannedProjectId === selectedProject && selectedProject ? 'COMPLETE' : 'STANDBY', state: scanning ? 'working' : scannedProjectId === selectedProject && selectedProject ? 'online' : 'idle', icon: Cpu },
    { label: 'Memory graph', value: loading ? 'SYNCING' : `${knowledgeNodes.length} ENTITIES`, state: loading ? 'working' : knowledgeNodes.length ? 'online' : 'idle', icon: Network },
    { label: 'Sentinel engine', value: error ? 'CHECK CONNECTION' : scanning ? 'SCANNING' : scannedProjectId === selectedProject && selectedProject ? 'ONLINE' : 'IDLE', state: error ? 'error' : scanning ? 'working' : scannedProjectId === selectedProject && selectedProject ? 'online' : 'idle', icon: Shield },
  ]

  return <div className="section-container radar-page radar-command-page">
    <div className="radar-console-overline"><span><i /> SYNORA SENTINEL <b>/</b> PROJECT INTELLIGENCE</span><span className="radar-console-clock"><Clock3 size={13} />{lastScanAt ? `LAST SWEEP ${formatTime(lastScanAt)}` : 'AWAITING PROJECT SWEEP'}</span></div>
    <header className="radar-console-header">
      <div className="radar-console-title"><span className="radar-command-kicker"><ScanLine size={15} /> KNOWLEDGE CONTINUITY SYSTEM</span><h1>Loss Radar <em>Command</em></h1><p>Detect documentation gaps, fragile ownership, and continuity risks across your project signals.</p></div>
      <div className="radar-console-actions">
        <label className="radar-console-project"><span>ACTIVE PROJECT</span><select aria-label="Select project to scan" value={selectedProject} onChange={(event) => chooseProject(event.target.value)} disabled={scanning || !projects.length}><option value="">Choose project…</option>{projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}</select></label>
        <button className="radar-command-launch" type="button" onClick={() => void handleScan()} disabled={!selectedProject || scanning || loading}><span>{scanning ? <RefreshCw size={16} className="radar-spinning" /> : <Play size={16} fill="currentColor" />}</span>{scanning ? 'Sweep in progress' : scanSummary && scannedProjectId === selectedProject ? 'Scan again' : 'Start radar'}</button>
      </div>
    </header>

    {error && <div className="radar-console-alert error" role="alert"><AlertTriangle size={16} /><span>{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}
    {successMessage && <div className="radar-console-alert success" role="status"><CheckCircle2 size={16} /><span>{successMessage}</span><button type="button" aria-label="Dismiss message" onClick={() => setSuccessMessage('')}><X size={16} /></button></div>}

    <div className="radar-command-grid">
      <aside className="radar-rail radar-rail-left" aria-label="Scan controls and activity">
        <section className="radar-hud-module radar-mode-module">
          <div className="radar-module-heading"><span className="radar-module-icon"><Radio size={15} /></span><div><span>01 / SCAN PROFILE</span><h2>Scan mode</h2></div></div>
          <div className="radar-mode-options" role="group" aria-label="Scan mode">
            <button type="button" className={scanMode === 'realtime' ? 'active' : ''} onClick={() => setScanMode('realtime')}><span className="mode-pulse" /><span><strong>Real-time</strong><small>Risk scan + indexed files</small></span><Check size={14} /></button>
            <button type="button" className={scanMode === 'deep' ? 'active' : ''} onClick={() => setScanMode('deep')}><span className="mode-deep"><Layers3 size={14} /></span><span><strong>Deep scan</strong><small>Refresh graph + team evidence</small></span><Check size={14} /></button>
            <div className="radar-mode-unavailable"><Clock3 size={14} /><span><strong>Scheduled</strong><small>Scheduler not configured</small></span><b>OFFLINE</b></div>
          </div>
          <p className="radar-mode-note">{scanMode === 'deep' ? 'Deep scan also refreshes indexed graph entities and project handovers.' : 'Real-time mode runs the project risk scan and compares its indexed file inventory.'}</p>
        </section>

        <section className="radar-hud-module radar-coverage-module">
          <div className="radar-module-heading"><span className="radar-module-icon"><Activity size={15} /></span><div><span>02 / PROJECT SIGNALS</span><h2>Scan coverage</h2></div></div>
          <CoverageRing value={coverage} />
          <ul className="radar-coverage-sources">
            <li><FileText size={14} /><span>Documents</span><b>{loading ? '…' : documents.length.toLocaleString()}</b></li>
            <li><GitBranch size={14} /><span>Code repository</span><b className={linkedRepo ? 'source-on' : ''}>{linkedRepo ? 'LINKED' : 'NONE'}</b></li>
            <li><Boxes size={14} /><span>Project data</span><b>{coverage == null ? '—' : `${Math.round(coverage)}%`}</b></li>
            <li><Users size={14} /><span>Team activity</span><b>{projectHandovers.length.toLocaleString()}</b></li>
          </ul>
        </section>

        <section className="radar-hud-module radar-feed-module">
          <div className="radar-module-heading"><span className="radar-module-icon"><Activity size={15} /></span><div><span>03 / EVENT STREAM</span><h2>Detection feed</h2></div><span className={`radar-live-label ${scanning ? 'active' : ''}`}><i />{scanning ? 'LIVE' : 'FEED'}</span></div>
          {!feedItems.length ? <div className="radar-feed-empty"><CircleDot size={16} /><span>{selectedProject ? 'Run a scan to populate this project feed.' : 'Select a project to begin.'}</span></div> : <ol className="radar-detection-feed">{feedItems.map((item) => <li key={item.id} className={`feed-${item.severity}`}><span className="feed-marker" /><div><div className="feed-meta"><b>{item.kind}</b><time>{formatTime(item.time)}</time></div><strong>{item.title}</strong><p>{item.detail}</p></div></li>)}</ol>}
        </section>
      </aside>

      <section className="radar-core-column" aria-label="Live project radar">
        <section className={`radar-core-panel ${scanning ? 'is-scanning' : ''}`}>
          <div className="radar-core-topline"><span><i className={scanning ? 'pulse' : ''} />{scanning ? 'SWEEP IN PROGRESS' : scanActive ? 'PROJECT MONITORING' : 'RADAR STANDBY'}</span><span>{selectedProjectName || 'NO PROJECT SELECTED'}</span></div>
          <div className="radar-visual-stage">
            <div className="radar-stage-halo" />
            <div className="radar-orbital orbit-one" /><div className="radar-orbital orbit-two" />
            <Suspense fallback={<div className="radar-canvas-loading"><Activity size={23} /></div>}>
              <LiveRadarScene scanning={scanning} active={scanActive} targets={detections} />
            </Suspense>
            <svg className="radar-degree-overlay" viewBox="0 0 500 500" aria-hidden="true">
              <g>{RADAR_MARKS.map((mark, index) => <line key={index} x1={mark.x1} y1={mark.y1} x2={mark.x2} y2={mark.y2} className={index % 6 === 0 ? 'major' : ''} />)}</g>
              <text x="250" y="20">000°</text><text x="459" y="254">090°</text><text x="250" y="489">180°</text><text x="22" y="254">270°</text>
            </svg>
            <div className="radar-target-brackets" aria-hidden="true"><i /><i /><i /><i /></div>
            <div className="radar-core-hub" aria-live="polite"><span>{scanning ? 'SCANNING' : scanActive ? 'MONITORING' : 'PROJECT RADAR'}</span><strong>{scanning ? 'ACTIVE' : scanActive ? 'READY' : 'STANDBY'}</strong><small>{scanning ? 'PROJECT SWEEP' : `${targetTotal} ACTIVE SIGNAL${targetTotal === 1 ? '' : 'S'}`}</small></div>
            <div className="radar-stage-coordinates"><span>RANGE / PROJECT</span><strong>{selectedProject ? `${documents.length.toString().padStart(2, '0')} ARTIFACTS` : '—'}</strong></div>
            <div className="radar-stage-legend"><span><i className="legend-cyan" />INFO</span><span><i className="legend-amber" />MEDIUM</span><span><i className="legend-red" />HIGH</span></div>
          </div>
          <div className="radar-platform-label"><span className="platform-mark"><span /><span /><span /></span><div><b>HOLOGRAPHIC PROJECTION DECK</b><small>{targetTotal ? `${targetTotal} evidence-backed target${targetTotal === 1 ? '' : 's'} plotted from this project` : 'Targets appear here only when project evidence is detected'}</small></div><span className="radar-platform-readout">{scanSummary ? `COVERAGE ${Math.round(scanSummary.coverage)}%` : 'SIGNAL AWAITING'}</span></div>
        </section>
        <section className="radar-findings-console" aria-labelledby="radar-findings-title">
          <div className="radar-findings-console-heading"><div><span>04 / EVIDENCE REVIEW</span><h2 id="radar-findings-title">Knowledge findings</h2></div><span>{filteredRisks.length} / {projectRisks.length} SIGNALS</span></div>
          <div className="radar-findings-toolbar">
            <label className="radar-findings-search"><Search size={15} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search project signals" aria-label="Search findings" /></label>
            <label className="radar-severity-filter"><span>LEVEL</span><select value={severity} onChange={(event) => setSeverity(event.target.value)} aria-label="Filter by severity"><option value="all">All levels</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
            <div className="radar-status-filter" role="group" aria-label="Filter findings by status">{(['open', 'resolved', 'all'] as StatusFilter[]).map((filter) => <button type="button" key={filter} className={statusFilter === filter ? 'active' : ''} onClick={() => setStatusFilter(filter)}>{filter === 'open' ? `Open ${openCount}` : filter === 'resolved' ? `Resolved ${resolvedCount}` : `All ${projectRisks.length}`}</button>)}</div>
          </div>
          {loading ? <div className="radar-findings-empty"><RefreshCw size={18} className="radar-spinning" /><span>Loading project evidence…</span></div>
            : filteredRisks.length === 0 ? <div className="radar-findings-empty"><CheckCircle2 size={21} /><h3>{statusFilter === 'open' ? 'No open knowledge findings' : 'No findings match these filters'}</h3><p>{!selectedProject ? 'Select a project to review its findings.' : projectRisks.length === 0 ? 'Start a radar scan to check for ownership and documentation risks.' : 'Change the filters to review other findings.'}</p></div>
              : <div className="radar-finding-list">{filteredRisks.map((risk) => <article className={`radar-finding-row ${risk.is_resolved ? 'resolved' : ''}`} key={risk.id}><div className={`radar-severity-mark ${risk.severity.toLowerCase()}`} aria-hidden="true" /><div className="radar-finding-copy"><div className="radar-finding-meta"><span className={`radar-severity-label ${risk.severity.toLowerCase()}`}>{risk.severity} priority</span><span>{risk.gap_type.replaceAll('_', ' ').toLowerCase()}</span><time dateTime={risk.detected_at}>Detected {new Date(risk.detected_at).toLocaleDateString()}</time></div><h3>{risk.module_name}</h3><p>{risk.description}</p>{risk.recommended_remediation && <div className="radar-next-step"><strong>Suggested next step</strong><p>{risk.recommended_remediation}</p></div>}</div>{!risk.is_resolved ? <button type="button" className="radar-resolve-button" onClick={() => { setResolvingRisk(risk); setResolutionNotes('') }}><UserCheck size={15} />Mark addressed</button> : <span className="radar-resolved-label"><Check size={15} />Resolved</span>}</article>)}</div>}
        </section>
      </section>

      <aside className="radar-rail radar-rail-right" aria-label="Project intelligence summary">
        <section className="radar-hud-module radar-globe-module"><div className="radar-module-heading"><span className="radar-module-icon"><Network size={15} /></span><div><span>05 / GRAPH SPACE</span><h2>Holographic globe</h2></div></div><KnowledgeGlobe nodes={knowledgeNodes} /><p className="radar-globe-footnote">Schematic topology view · positions are not geographic</p></section>

        <section className="radar-hud-module radar-metrics-module"><div className="radar-module-heading"><span className="radar-module-icon"><Layers3 size={15} /></span><div><span>06 / PROJECT METRICS</span><h2>Scan metrics</h2></div></div><div className="radar-metric-stack"><div><span>Total artifacts</span><strong>{documents.length.toLocaleString()}</strong><small>indexed documents</small></div><div><span>Detected entities</span><strong>{knowledgeNodes.length.toLocaleString()}</strong><small>knowledge graph nodes</small></div><div><span>Coverage score</span><strong>{coverage == null ? '—' : `${Math.round(coverage)}%`}</strong><small>{selectedCoverage?.grade ? `grade ${selectedCoverage.grade}` : 'project continuity'}</small></div></div></section>

        <section className="radar-hud-module radar-risk-module"><div className="radar-module-heading"><span className="radar-module-icon"><AlertTriangle size={15} /></span><div><span>07 / SIGNAL CLASSIFICATION</span><h2>Risk intelligence</h2></div></div><div className="radar-risk-summary"><div className="radar-risk-donut" style={{ background: riskDonut }} aria-label={highRiskShare == null ? 'No risk signals detected' : `${highRiskShare}% of detected signals are high or critical`}><span><strong>{highRiskShare == null ? '—' : `${highRiskShare}%`}</strong><small>HIGH RISK</small></span></div><div className="radar-risk-legend">{SEVERITY_ORDER.map((level) => <div key={level}><i className={`risk-dot ${level}`} /><span>{level === 'critical' ? 'Critical' : `${level[0].toUpperCase()}${level.slice(1)} risk`}</span><b>{severityCounts[level]}</b></div>)}</div></div></section>

        <section className="radar-hud-module radar-system-module"><div className="radar-module-heading"><span className="radar-module-icon"><Cpu size={15} /></span><div><span>08 / SUBSYSTEMS</span><h2>System status</h2></div></div><ul>{systemStatuses.map(({ label, value, state, icon: Icon }) => <li key={label}><Icon size={14} /><span>{label}</span><b className={`system-${state}`}><i />{value}</b></li>)}</ul></section>
      </aside>
    </div>

    <div className="radar-file-evidence" aria-live="polite"><div><FileWarning size={16} /><span>FILE INTEGRITY</span><b>{scannedProjectId === selectedProject ? `${missingFiles.length} gap${missingFiles.length === 1 ? '' : 's'}` : 'AWAITING SWEEP'}</b></div>{scannedProjectId !== selectedProject ? <p>Select a project and start Radar to check its indexed source inventory.</p> : documents.length === 0 ? <div className="radar-file-empty"><FileText size={17} /><p>No source files are indexed. Missing files cannot be confirmed until a project archive is uploaded.</p>{onOpenProjects && selectedProject && <button type="button" onClick={() => onOpenProjects(selectedProject, selectedProjectName)}>Open this project in Projects</button>}</div> : missingFiles.length ? <ul className="radar-missing-file-list">{missingFiles.map((file) => <li key={file.filename}><FileWarning size={15} /><span><strong>{file.filename}</strong><small>{file.reason}</small></span><b className={`radar-missing-priority ${file.priority.toLowerCase()}`}>{file.priority} priority</b></li>)}</ul> : <p className="radar-files-clear"><CheckCircle2 size={16} />No missing README or supported dependency lockfile detected.</p>}
      <small>Checks compare expected files with documents indexed for the selected project.</small>
    </div>

    {resolvingRisk && <div className="radar-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setResolvingRisk(null) }}><section className="radar-resolve-modal" role="dialog" aria-modal="true" aria-labelledby="radar-resolve-title"><header><div><CheckCircle2 size={19} /><h2 id="radar-resolve-title">Mark finding addressed</h2></div><button type="button" aria-label="Close" onClick={() => setResolvingRisk(null)}><X size={18} /></button></header><p className="radar-modal-target">{resolvingRisk.module_name} · {resolvingRisk.gap_type.replaceAll('_', ' ')}</p><form onSubmit={(event) => void handleResolve(event)}><label>Reviewed by<input value={resolverName} onChange={(event) => setResolverName(event.target.value)} required /></label><label>Resolution notes<textarea rows={3} value={resolutionNotes} onChange={(event) => setResolutionNotes(event.target.value)} placeholder="Add a short note about the fix or evidence" /></label><footer><button type="button" className="radar-modal-cancel" onClick={() => setResolvingRisk(null)}>Cancel</button><button type="submit" className="radar-start-button" disabled={submittingResolution}>{submittingResolution ? 'Saving…' : 'Confirm resolution'}</button></footer></form></section></div>}
  </div>
}
