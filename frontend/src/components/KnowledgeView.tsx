import React, { useState, useEffect } from 'react'
import type {
  KnowledgeNode,
  AssigneeUser,
  HandoverItem,
  DocumentItem,
  GraphData,
  GraphNode,
} from '../types'
import {
  fetchDocuments,
  fetchEligibleAssignees,
  fetchHandovers,
  extractKnowledgeFromDocument,
  verifyKnowledgeNode,
  fetchKnowledgeNodes,
  fetchKnowledgeGraph,
  fetchProjects,
} from '../services/api'
import {
  Network,
  Search,
  Filter,
  Layers,
  User,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Edit3,
  Quote,
  FileText,
  ShieldAlert,
  HelpCircle,
  ArrowRight,
  Database,
  Target,
  Clock3,
} from 'lucide-react'

interface KnowledgeViewProps {
  nodes: KnowledgeNode[]
  onRefreshNodes?: () => void
  projectId?: string
  currentUserName?: string
  canManage?: boolean
}

type SubTab = 'graph' | 'roadmap' | 'cards'
type GraphCategory = 'decisions' | 'documents' | 'chunks' | 'tasks' | 'owners'

const graphCategories: Array<{ id: GraphCategory; label: string; color: string; nodeTypes: string[] }> = [
  { id: 'decisions', label: 'Decisions', color: '#818cf8', nodeTypes: ['decision'] },
  { id: 'documents', label: 'Docs', color: '#34d399', nodeTypes: ['document'] },
  { id: 'chunks', label: 'Chunks', color: '#fbbf24', nodeTypes: ['chunk'] },
  { id: 'tasks', label: 'Tasks', color: '#38bdf8', nodeTypes: ['task'] },
  { id: 'owners', label: 'Owners', color: '#22d3ee', nodeTypes: ['owner'] },
]

export const KnowledgeView: React.FC<KnowledgeViewProps> = ({ nodes: initialNodes, onRefreshNodes, projectId, currentUserName = 'Synora user', canManage = false }) => {
  // Navigation sub-tabs
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('graph')

  // Nodes list state
  const [nodes, setNodes] = useState<KnowledgeNode[]>(initialNodes)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')

  // Persona switcher
  const actorName = currentUserName

  // Document extraction modal
  const [showExtractModal, setShowExtractModal] = useState(false)
  const [documents, setDocuments] = useState<DocumentItem[]>([])
  const [docsLoading, setDocsLoading] = useState(false)
  const [selectedDocId, setSelectedDocId] = useState<string>('')
  const [extracting, setExtracting] = useState(false)
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)

  // Verification modal states
  const [modifyingNode, setModifyingNode] = useState<KnowledgeNode | null>(null)
  const [modLabel, setModLabel] = useState('')
  const [modDetails, setModDetails] = useState('')
  const [modNotes, setModNotes] = useState('')
  const [rejectingNode, setRejectingNode] = useState<KnowledgeNode | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [verifyingId, setVerifyingId] = useState<string | null>(null)

  // ==========================================
  // Module 3: Organizational Memory Graph State
  // ==========================================
  const [graphData, setGraphData] = useState<GraphData | null>(null)
  const [graphLoading, setGraphLoading] = useState(true)
  const [graphError, setGraphError] = useState<string | null>(null)
  const [graphProjectFilter, setGraphProjectFilter] = useState<string>(projectId || '')
  const [availableProjects, setAvailableProjects] = useState<Array<{ id: string; name: string }>>([])
  const [selectedGraphNode, setSelectedGraphNode] = useState<GraphNode | null>(null)
  const [activeGraphCategory, setActiveGraphCategory] = useState<GraphCategory | null>(null)
  const [eligibleAssignees, setEligibleAssignees] = useState<AssigneeUser[]>([])
  const [selectedAssigneeId, setSelectedAssigneeId] = useState('')
  const [assignmentSaving, setAssignmentSaving] = useState(false)
  const [memoryDocuments, setMemoryDocuments] = useState<DocumentItem[]>([])
  const [memoryDocumentsLoading, setMemoryDocumentsLoading] = useState(false)
  const [memoryDocumentsError, setMemoryDocumentsError] = useState<string | null>(null)
  const [roadmapHandovers, setRoadmapHandovers] = useState<HandoverItem[]>([])
  const [roadmapLoading, setRoadmapLoading] = useState(false)
  const [roadmapError, setRoadmapError] = useState<string | null>(null)

  useEffect(() => {
    setNodes(initialNodes)
  }, [initialNodes])

  useEffect(() => {
    if (!canManage) return
    fetchEligibleAssignees().then(setEligibleAssignees).catch((error) => {
      console.error('Failed to load project assignees', error)
      setEligibleAssignees([])
    })
  }, [canManage])

  useEffect(() => {
    setSelectedAssigneeId(eligibleAssignees.find((user) => user.full_name === selectedGraphNode?.owner)?.id || (selectedGraphNode?.owner ? '__current__' : ''))
  }, [eligibleAssignees, selectedGraphNode?.id, selectedGraphNode?.owner])

  useEffect(() => {
    let cancelled = false
    fetchProjects().then((projects) => {
      if (cancelled) return
      const choices = projects.map(({ id, name }) => ({ id, name }))
      setAvailableProjects(choices)
      const target = projectId && choices.some((p) => p.id === projectId) ? projectId : ''
      setGraphProjectFilter(target)
    }).catch(() => { if (!cancelled) setAvailableProjects([]) })
    return () => { cancelled = true }
  }, [projectId])

  useEffect(() => {
    if (!graphProjectFilter) {
      setGraphData(null)
      setMemoryDocuments([])
      setRoadmapHandovers([])
      setGraphLoading(false)
      setRoadmapLoading(false)
      return
    }
    void loadGraph()
    void loadMemoryDocuments()
    void loadRoadmap()
  }, [graphProjectFilter])

  useEffect(() => {
    if (projectId) {
      setGraphProjectFilter(projectId)
    }
  }, [projectId])

  const loadMemoryDocuments = async () => {
    setMemoryDocumentsLoading(true)
    setMemoryDocumentsError(null)
    try {
      const docs = await fetchDocuments({ project_id: graphProjectFilter })
      setMemoryDocuments(docs)
    } catch (err) {
      console.error('Failed to load memory source documents', err)
      setMemoryDocuments([])
      setMemoryDocumentsError(err instanceof Error ? err.message : 'Document source records could not be loaded.')
    } finally {
      setMemoryDocumentsLoading(false)
    }
  }

  const loadRoadmap = async () => {
    setRoadmapLoading(true)
    setRoadmapError(null)
    try {
      const handovers = await fetchHandovers(undefined, undefined, graphProjectFilter)
      setRoadmapHandovers(handovers)
    } catch (error) {
      setRoadmapHandovers([])
      setRoadmapError(error instanceof Error ? error.message : 'Project roadmap records could not be loaded.')
    } finally {
      setRoadmapLoading(false)
    }
  }

  const loadGraph = async () => {
    setGraphLoading(true)
    setGraphError(null)
    try {
      const data = await fetchKnowledgeGraph(graphProjectFilter)
      setGraphData(data)
      setSelectedGraphNode((selected) => data.nodes.find((node) => node.id === selected?.id) || data.nodes[0] || null)
    } catch (err) {
      console.error('Failed to load knowledge graph', err)
      setGraphError(err instanceof Error ? err.message : 'Failed to load the knowledge graph.')
    } finally {
      setGraphLoading(false)
    }
  }

  const handleOpenExtractModal = async () => {
    setShowExtractModal(true)
    setDocsLoading(true)
    try {
      const docs = await fetchDocuments(graphProjectFilter ? { project_id: graphProjectFilter } : undefined)
      setDocuments(docs)
      if (docs.length > 0) {
        setSelectedDocId(docs[0].id)
      }
    } catch (err) {
      console.error('Failed to load documents for extraction', err)
    } finally {
      setDocsLoading(false)
    }
  }

  const handleTriggerExtraction = async () => {
    if (!selectedDocId) return
    setExtracting(true)
    setFeedbackMsg({ type: 'info', text: 'Analyzing document chunks and extracting structured knowledge records...' })
    try {
      const extracted = await extractKnowledgeFromDocument(selectedDocId, actorName)
      setFeedbackMsg({
        type: 'success',
        text: `Extracted ${extracted.length} grounded knowledge item(s) with source citations.`
      })
      setShowExtractModal(false)
      loadGraph()
      loadMemoryDocuments()
      if (onRefreshNodes) {
        onRefreshNodes()
      } else {
        const refreshed = await fetchKnowledgeNodes()
        setNodes(refreshed)
      }
    } catch (err: any) {
      setFeedbackMsg({
        type: 'error',
        text: err.message || 'Knowledge extraction failed'
      })
    } finally {
      setExtracting(false)
    }
  }

  const handleVerify = async (node: KnowledgeNode) => {
    setVerifyingId(node.id)
    try {
      const updated = await verifyKnowledgeNode(node.id, {
        action: 'verified',
        reviewer_name: actorName,
        notes: 'Verified directly by manager after inspecting source grounding.'
      })
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      setFeedbackMsg({ type: 'success', text: `Node "${node.label}" marked as verified.` })
      loadGraph()
      if (onRefreshNodes) onRefreshNodes()
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Verification failed.' })
    } finally {
      setVerifyingId(null)
    }
  }

  const handleOpenModifyModal = (node: KnowledgeNode) => {
    setModifyingNode(node)
    setModLabel(node.label)
    setModDetails(node.details)
    setModNotes('')
  }

  const handleSaveModification = async () => {
    if (!modifyingNode) return
    setVerifyingId(modifyingNode.id)
    try {
      const updated = await verifyKnowledgeNode(modifyingNode.id, {
        action: 'modified',
        reviewer_name: actorName,
        notes: modNotes || 'Refined during manager review.',
        modified_label: modLabel,
        modified_details: modDetails
      })
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      setFeedbackMsg({ type: 'success', text: `Node "${updated.label}" updated and verified.` })
      setModifyingNode(null)
      loadGraph()
      if (onRefreshNodes) onRefreshNodes()
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Modification failed.' })
    } finally {
      setVerifyingId(null)
    }
  }

  const handleOpenRejectModal = (node: KnowledgeNode) => {
    setRejectingNode(node)
    setRejectReason('')
  }

  const handleConfirmRejection = async () => {
    if (!rejectingNode) return
    setVerifyingId(rejectingNode.id)
    try {
      const updated = await verifyKnowledgeNode(rejectingNode.id, {
        action: 'rejected',
        reviewer_name: actorName,
        notes: rejectReason || 'Factually inaccurate or irrelevant to core handoff.'
      })
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      setFeedbackMsg({ type: 'info', text: `Node "${rejectingNode.label}" rejected.` })
      setRejectingNode(null)
      loadGraph()
      if (onRefreshNodes) onRefreshNodes()
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Rejection failed.' })
    } finally {
      setVerifyingId(null)
    }
  }

  const handleAssignKnowledgeOwner = async () => {
    if (!selectedGraphNode || !canManage) return
    if (selectedAssigneeId === '__current__') return
    const selectedAssignee = eligibleAssignees.find((user) => user.id === selectedAssigneeId)
    const assignedName = selectedAssignee?.full_name || ''
    setAssignmentSaving(true)
    try {
      const updated = await verifyKnowledgeNode(selectedGraphNode.id, {
        action: 'modified',
        reviewer_name: actorName,
        notes: assignedName ? `Assigned work to ${assignedName} from the Knowledge Graph.` : 'Removed the employee assignment from the Knowledge Graph.',
        modified_owner: assignedName,
      })
      const refreshedNode = { ...selectedGraphNode, owner: updated.owner, verification_status: updated.verification_status || selectedGraphNode.verification_status }
      setSelectedGraphNode(refreshedNode)
      setGraphData((current) => current ? { ...current, nodes: current.nodes.map((node) => node.id === updated.id ? refreshedNode : node) } : current)
      setFeedbackMsg({ type: 'success', text: assignedName ? `Assigned ${selectedGraphNode.label} to ${assignedName}.` : `Removed the assignment from ${selectedGraphNode.label}.` })
      void loadGraph()
      if (onRefreshNodes) onRefreshNodes()
    } catch (error) {
      setFeedbackMsg({ type: 'error', text: error instanceof Error ? error.message : 'Could not update this assignment.' })
    } finally {
      setAssignmentSaving(false)
    }
  }

  const filteredNodes = nodes.filter((n) => {
    const matchesCategory = categoryFilter === 'all' || n.category === categoryFilter
    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'flagged'
        ? n.is_flagged_for_review || (n.confidence ?? n.confidence_score ?? 1.0) < 0.65
        : (n.verification_status || 'unverified') === statusFilter
    const matchesSearch =
      n.label.toLowerCase().includes(search.toLowerCase()) ||
      n.details.toLowerCase().includes(search.toLowerCase()) ||
      (n.owner && n.owner.toLowerCase().includes(search.toLowerCase())) ||
      (n.source_quote && n.source_quote.toLowerCase().includes(search.toLowerCase()))
    return matchesCategory && matchesStatus && matchesSearch
  })

  const getNodeColor = (nodeType: string) => {
    switch (nodeType.toLowerCase()) {
      case 'decision':
      case 'architecture':
        return '#818cf8' // Indigo/Purple
      case 'task':
        return '#38bdf8' // Blue
      case 'document':
        return '#34d399' // Emerald
      case 'chunk':
        return '#fbbf24' // Amber
      case 'blocker':
        return '#f87171' // Red
      case 'dependency':
        return '#fbbf24' // Amber
      case 'owner':
        return '#22d3ee' // Cyan
      case 'module':
        return '#c084fc' // Violet
      default:
        return '#94a3b8' // Slate
    }
  }

  // Helper for computing node coordinates inside SVG
  const getNodePosition = (index: number, total: number) => {
    const radius = Math.min(220, 90 + total * 18)
    const angle = (index / total) * 2 * Math.PI
    const cx = 350
    const cy = 250
    return {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    }
  }

  const processedDocuments = memoryDocuments.filter((doc) => ['processed', 'completed'].includes(doc.processing_status)).length
  const chunkTotal = memoryDocuments.reduce((total, doc) => total + (doc.chunk_count || 0), 0)
  const extractedEntities = (graphData?.nodes || []).filter((node) => node.node_type !== 'document' && node.node_type !== 'owner')
  const groundedEntities = extractedEntities.filter((node) => Boolean(node.document_id || node.chunk_id)).length
  const roadmapCompletedTasks = roadmapHandovers.reduce((total, handover) => total + (handover.completed_tasks?.length || 0), 0)
  const roadmapPendingTasks = roadmapHandovers.reduce((total, handover) => total + (handover.pending_tasks?.length || 0), 0)
  const roadmapProgress = roadmapCompletedTasks + roadmapPendingTasks > 0 ? Math.round(roadmapCompletedTasks / (roadmapCompletedTasks + roadmapPendingTasks) * 100) : null
  const roadmapKnowledgeTasks = (graphData?.nodes || []).filter((node) => node.node_type === 'task')
  const categoryNodes = activeGraphCategory && graphData
    ? graphData.nodes.filter((node) => graphCategories.find((category) => category.id === activeGraphCategory)?.nodeTypes.includes(node.node_type))
    : []
  const isNodeInActiveCategory = (node: GraphNode) => !activeGraphCategory || graphCategories.find((category) => category.id === activeGraphCategory)?.nodeTypes.includes(node.node_type) === true
  const nodeAssignmentSummary = (node: GraphNode) => {
    if (!graphData) return ''
    const connectedEdges = graphData.edges.filter((edge) => edge.source === node.id || edge.target === node.id)
    if (node.node_type === 'owner') {
      const ownedWork = connectedEdges.map((edge) => graphData.nodes.find((item) => item.id === (edge.source === node.id ? edge.target : edge.source))).filter((item): item is GraphNode => Boolean(item && item.node_type !== 'document' && item.node_type !== 'chunk'))
      return ownedWork.length ? `Maintains: ${ownedWork.map((item) => item.label).join(', ')}` : 'No assigned work is recorded for this employee'
    }
    const assignedOwner = node.owner || connectedEdges.map((edge) => graphData.nodes.find((item) => item.id === (edge.source === node.id ? edge.target : edge.source))).find((item) => item?.node_type === 'owner')?.label
    return assignedOwner ? `Assigned employee: ${assignedOwner}` : 'No employee assignment recorded'
  }

  return (
    <div className="section-container">
      {/* Document memory workspace header */}
      <div className="section-header">
        <div>
          <h2>Document Memory Graph</h2>
          <p className="section-desc">Follow indexed project files through stored chunks, extracted knowledge, and evidence-backed graph relationships.</p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <span className="knowledge-reviewer"><User size={15} /> {canManage ? 'Manager' : 'Employee'} · {currentUserName}</span>

          <button
            className="btn btn-primary"
            onClick={handleOpenExtractModal}
            disabled={!graphProjectFilter}
            title={graphProjectFilter ? 'Extract knowledge from a document in this project' : 'Select a project before extracting document knowledge'}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <FileText size={16} />
            <span>Extract from Document</span>
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div
          className={`alert-banner ${
            feedbackMsg.type === 'success' ? 'alert-success' : feedbackMsg.type === 'error' ? 'alert-error' : 'alert-info'
          }`}
          style={{ marginBottom: '1.25rem' }}
        >
          <span>{feedbackMsg.text}</span>
          <button
            onClick={() => setFeedbackMsg(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', marginLeft: 'auto', fontWeight: 'bold' }}
          >
            &times;
          </button>
        </div>
      )}

      {/* Memory graph and verification views */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
        <div className="view-subtabs">
          <button
            className={`subtab-btn ${activeSubTab === 'graph' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('graph')}
          >
            <Network size={15} />
            <span>Memory Graph Explorer (Module 3)</span>
          </button>
          <button
            className={`subtab-btn ${activeSubTab === 'roadmap' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('roadmap')}
          >
            <Target size={15} />
            <span>Project Roadmap</span>
          </button>
          <button
            className={`subtab-btn ${activeSubTab === 'cards' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('cards')}
          >
            <Layers size={15} />
            <span>Knowledge Verification Cards (Module 2)</span>
          </button>
        </div>

        {(activeSubTab === 'graph' || activeSubTab === 'roadmap') && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <label htmlFor="knowledge-project-scope" style={{ fontSize: '0.82rem', color: '#a8bcb7', fontWeight: 600 }}>Project</label>
            <select
              id="knowledge-project-scope"
              value={graphProjectFilter}
              onChange={(e) => {
                setGraphProjectFilter(e.target.value)
                setActiveGraphCategory(null)
                setSelectedGraphNode(null)
                setGraphData(null)
                setMemoryDocuments([])
                setRoadmapHandovers([])
              }}
              disabled={Boolean(projectId)}
              className="form-control"
              aria-label="Select project for the knowledge graph"
              style={{ fontSize: '0.82rem', padding: '0.35rem 0.65rem' }}
            >
              <option value="">Select a project</option>
              {availableProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SUB-TAB 1: ORGANIZATIONAL MEMORY GRAPH EXPLORER (MODULE 3) */}
      {/* ========================================================================= */}
      {activeSubTab === 'graph' && !graphProjectFilter && (
        <div className="memory-project-prompt"><Network size={28} /><h3>Select a project to build its memory graph</h3><p>Document status, stored chunks, extracted knowledge, and verified connections will load for the selected project.</p></div>
      )}
      {activeSubTab === 'graph' && Boolean(graphProjectFilter) && (
        <>
        <section className="memory-flow" aria-label="Document memory flow">
          <div className="memory-flow-heading">
            <div><span>DOCUMENT MEMORY FLOW</span><h3>How project files become connected knowledge</h3></div>
            <small>{graphData?.project_name || 'Selected project scope'} · live records</small>
          </div>
          <div className="memory-flow-stages">
            <article><span className="memory-flow-index">01</span><FileText size={18} /><small>Source documents</small><strong>{memoryDocumentsLoading ? '…' : memoryDocuments.length}</strong><em>{processedDocuments} processed · {memoryDocuments.filter((doc) => doc.processing_status === 'failed').length} failed</em></article>
            <ArrowRight className="memory-flow-arrow" size={18} />
            <article><span className="memory-flow-index">02</span><Layers size={18} /><small>Stored text chunks</small><strong>{memoryDocumentsLoading ? '…' : chunkTotal}</strong><em>Chunk counts from document records</em></article>
            <ArrowRight className="memory-flow-arrow" size={18} />
            <article><span className="memory-flow-index">03</span><Network size={18} /><small>Extracted knowledge</small><strong>{graphData ? extractedEntities.length : '…'}</strong><em>{groundedEntities} with document or chunk source</em></article>
            <ArrowRight className="memory-flow-arrow" size={18} />
            <article><span className="memory-flow-index">04</span><Database size={18} /><small>Grounded relationships</small><strong>{graphData?.total_edges ?? '…'}</strong><em>Persisted links in the graph</em></article>
          </div>
          <div className="memory-document-list">
            <div className="memory-document-list-heading"><b>Indexed files</b><span>{memoryDocumentsLoading ? 'Loading source records…' : `${memoryDocuments.length} in scope`}</span></div>
            {!memoryDocumentsLoading && memoryDocumentsError ? <p role="alert">{memoryDocumentsError}</p> : null}
            {!memoryDocumentsLoading && !memoryDocumentsError && memoryDocuments.length === 0 ? <p>No project documents are indexed in this scope yet.</p> : null}
            {!memoryDocumentsError && memoryDocuments.map((doc) => {
              const docNode = graphData?.nodes.find((node) => node.id === doc.id)
              return <button key={doc.id} type="button" onClick={() => docNode && setSelectedGraphNode(docNode)} disabled={!docNode} title={docNode ? 'Focus this document in the memory graph' : 'Document has no graph node yet'}>
                <FileText size={15} /><span><b>{doc.filename}</b><small>{doc.processing_status} · {doc.chunk_count} chunks</small></span><i className={`memory-document-status ${doc.processing_status}`}>{doc.processing_status}</i>
              </button>
            })}
          </div>
        </section>
        <div className="graph-container">
          {/* Main Visual SVG Graph Canvas */}
          <div className="graph-canvas-wrapper">
            <div className="graph-canvas-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Network size={16} color="#6366f1" />
                <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                  {graphData?.project_name || 'Loading Graph...'}
                </span>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  ({graphData?.total_nodes || 0} nodes, {graphData?.total_edges || 0} grounded edges)
                </span>
              </div>

              <div className="graph-legend">
                {graphCategories.map((category) => {
                  const count = graphData?.nodes.filter((node) => category.nodeTypes.includes(node.node_type)).length || 0
                  return <button
                    type="button"
                    key={category.id}
                    className={`legend-item graph-legend-filter ${activeGraphCategory === category.id ? 'active' : ''}`}
                    aria-pressed={activeGraphCategory === category.id}
                    title={`Show ${count} ${category.label.toLowerCase()} in this project`}
                    onClick={() => {
                      const nextCategory = activeGraphCategory === category.id ? null : category.id
                      setActiveGraphCategory(nextCategory)
                      if (nextCategory && graphData) {
                        setSelectedGraphNode(graphData.nodes.find((node) => category.nodeTypes.includes(node.node_type)) || null)
                      }
                    }}
                  >
                    <span className="legend-dot" style={{ backgroundColor: category.color }} />
                    <span>{category.label}</span><b>{count}</b>
                  </button>
                })}
              </div>
            </div>

            {graphLoading ? (
              <div style={{ minHeight: '480px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '0.75rem' }}>
                <span className="spinner" />
                <span style={{ color: '#64748b', fontSize: '0.85rem' }}>Loading project intelligence network...</span>
              </div>
            ) : graphError ? (
              <div style={{ minHeight: '480px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', padding: '2rem', gap: '0.75rem' }}>
                <p className="error-banner" role="alert">{graphError}</p>
                <button className="secondary-btn" onClick={() => void loadGraph()}>Retry graph</button>
              </div>
            ) : !graphData || graphData.nodes.length === 0 ? (
              <div style={{ minHeight: '480px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', padding: '2rem' }}>
                <Network size={40} color="#94a3b8" style={{ marginBottom: '1rem' }} />
                <h4>No Graph Entities in Selected Scope</h4>
                <p style={{ color: '#64748b', fontSize: '0.82rem' }}>
                  Upload documents or extract knowledge nodes to generate relational edges.
                </p>
              </div>
            ) : (
              <svg className="graph-svg-area" viewBox="0 0 700 500">
                <defs>
                  <marker id="arrow" viewBox="0 0 10 10" refX="22" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
                  </marker>
                  <marker id="arrow-selected" viewBox="0 0 10 10" refX="22" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#818cf8" />
                  </marker>
                </defs>

                {/* Render Edges */}
                {(() => {
                  const nodePosMap = new Map<string, { x: number; y: number }>()
                  graphData.nodes.forEach((n, idx) => {
                    nodePosMap.set(n.id, getNodePosition(idx, graphData.nodes.length))
                  })

                  return graphData.edges.map((edge) => {
                    const srcPos = nodePosMap.get(edge.source)
                    const tgtPos = nodePosMap.get(edge.target)
                    if (!srcPos || !tgtPos) return null

                    const isConnected = selectedGraphNode && (edge.source === selectedGraphNode.id || edge.target === selectedGraphNode.id)
                    const sourceNode = graphData.nodes.find((node) => node.id === edge.source)
                    const targetNode = graphData.nodes.find((node) => node.id === edge.target)
                    const categoryConnected = activeGraphCategory && (Boolean(sourceNode && isNodeInActiveCategory(sourceNode)) || Boolean(targetNode && isNodeInActiveCategory(targetNode)))
                    const strokeColor = isConnected || categoryConnected ? '#72f4e5' : activeGraphCategory ? 'rgba(72, 213, 198, 0.08)' : 'rgba(72, 213, 198, 0.62)'
                    const strokeWidth = isConnected ? 3 : categoryConnected ? 2.4 : 1.8

                    // Midpoint for relationship label
                    const midX = (srcPos.x + tgtPos.x) / 2
                    const midY = (srcPos.y + tgtPos.y) / 2

                    return (
                      <g key={edge.id}>
                        <line
                          x1={srcPos.x}
                          y1={srcPos.y}
                          x2={tgtPos.x}
                          y2={tgtPos.y}
                          stroke={strokeColor}
                          strokeWidth={strokeWidth}
                          markerEnd={isConnected ? 'url(#arrow-selected)' : 'url(#arrow)'}
                          strokeDasharray={edge.relation_type === 'DEPENDS_ON' ? '4 2' : undefined}
                        />
                        {isConnected && (
                          <text
                            x={midX}
                            y={midY - 4}
                            fill="#c7d2fe"
                            fontSize="9"
                            fontWeight="600"
                            textAnchor="middle"
                            style={{ background: 'rgba(0,0,0,0.8)' }}
                          >
                            {edge.relation_type}
                          </text>
                        )}
                      </g>
                    )
                  })
                })()}

                {/* Render Nodes */}
                {graphData.nodes.map((node, idx) => {
                  const pos = getNodePosition(idx, graphData.nodes.length)
                  const isSelected = selectedGraphNode?.id === node.id
                  const nodeColor = getNodeColor(node.node_type)

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      onClick={() => setSelectedGraphNode(node)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect ${node.node_type}: ${node.label}`}
                      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedGraphNode(node) } }}
                      style={{ cursor: 'pointer', opacity: isNodeInActiveCategory(node) ? 1 : 0.16, transition: 'opacity .18s ease' }}
                    >
                      {/* Selection Glow Ring */}
                      {isSelected && (
                        <circle
                          r="26"
                          fill="none"
                          stroke="#6366f1"
                          strokeWidth="2.5"
                          strokeDasharray="4 2"
                        />
                      )}

                      {/* Main Node Circle */}
                      <circle
                        r="18"
                        fill={nodeColor}
                        stroke={isSelected ? '#ffffff' : 'rgba(255,255,255,0.4)'}
                        strokeWidth={isSelected ? 2 : 1}
                        style={{ filter: isSelected ? 'drop-shadow(0 0 8px rgba(99, 102, 241, 0.6))' : undefined }}
                      />

                      {/* Verification Status Small Indicator */}
                      {node.verification_status === 'verified' && (
                        <circle cx="12" cy="-12" r="5" fill="#10b981" stroke="#ffffff" strokeWidth="1" />
                      )}
                      {node.verification_status === 'unverified' && (
                        <circle cx="12" cy="-12" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1" />
                      )}

                      {/* Label Text */}
                      <text
                        y="32"
                        fill={isSelected ? '#ffffff' : '#cbd5e1'}
                        fontSize="10"
                        fontWeight={isSelected ? '700' : '500'}
                        textAnchor="middle"
                        style={{ pointerEvents: 'none' }}
                      >
                        {node.label.length > 20 ? `${node.label.slice(0, 18)}...` : node.label}
                      </text>
                    </g>
                  )
                })}
              </svg>
            )}
          </div>

          {/* Graph Inspector Sidebar */}
          <div className="graph-inspector-panel">
            <div className="inspector-header">
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#f1f5f9' }}>
                Entity Inspector
              </span>
              {selectedGraphNode && (
                <span
                  className={`verification-status-tag ${selectedGraphNode.verification_status || 'unverified'}`}
                  style={{ fontSize: '0.68rem' }}
                >
                  {selectedGraphNode.verification_status?.toUpperCase() || 'UNVERIFIED'}
                </span>
              )}
            </div>

            {selectedGraphNode ? (
              <>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        backgroundColor: getNodeColor(selectedGraphNode.node_type)
                      }}
                    />
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700, color: '#94a3b8' }}>
                      {selectedGraphNode.node_type} &bull; {selectedGraphNode.category || 'General'}
                    </span>
                  </div>
                  <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#f8fafc', margin: '0 0 0.5rem' }}>
                    {selectedGraphNode.label}
                  </h3>
                  <p style={{ fontSize: '0.82rem', color: '#94a3b8', lineHeight: 1.5, margin: 0 }}>
                    {selectedGraphNode.details || 'No detailed description available.'}
                  </p>
                </div>

                {selectedGraphNode.owner && (
                  <div className="inspector-section">
                    <h4>Assigned Maintainer</h4>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
                      <User size={14} color="#38bdf8" />
                      <span>{selectedGraphNode.owner}</span>
                    </div>
                  </div>
                )}

                {!['document', 'chunk', 'owner'].includes(selectedGraphNode.node_type) && (
                  <div className="inspector-section graph-work-assignment">
                    <h4>Work assignment</h4>
                    <p>{selectedGraphNode.owner ? `Currently assigned to ${selectedGraphNode.owner}` : 'No employee is assigned to this work item.'}</p>
                    {canManage ? <>
                      <label htmlFor="graph-work-assignee">Assign employee</label>
                      <select id="graph-work-assignee" value={selectedAssigneeId} onChange={(event) => setSelectedAssigneeId(event.target.value)} disabled={!eligibleAssignees.length || assignmentSaving}>
                        <option value="">Unassigned</option>
                        {selectedAssigneeId === '__current__' && <option value="__current__">Keep current: {selectedGraphNode.owner}</option>}
                        {eligibleAssignees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name} · {employee.role}</option>)}
                      </select>
                      <button type="button" onClick={() => void handleAssignKnowledgeOwner()} disabled={assignmentSaving || selectedAssigneeId === '__current__' || (!selectedAssigneeId && !selectedGraphNode.owner) || !eligibleAssignees.length || (eligibleAssignees.find((employee) => employee.id === selectedAssigneeId)?.full_name || '') === (selectedGraphNode.owner || '')}>
                        {assignmentSaving ? 'Saving assignment…' : !selectedAssigneeId ? 'Remove assignment' : selectedAssigneeId === '__current__' ? 'Keep assignment' : 'Save assignment'}
                      </button>
                      {!eligibleAssignees.length && <small>No eligible employees are available to assign in this workspace.</small>}
                    </> : <small>Only managers can change work assignments.</small>}
                  </div>
                )}

                {selectedGraphNode.source_quote && (
                  <div className="inspector-section">
                    <h4>Verbatim Source Grounding</h4>
                    <div style={{ background: 'rgba(0,0,0,0.25)', borderLeft: '3px solid #6366f1', padding: '0.5rem 0.65rem', borderRadius: '0 4px 4px 0' }}>
                      <p style={{ fontSize: '0.76rem', fontStyle: 'italic', color: '#cbd5e1', margin: 0, lineHeight: 1.4 }}>
                        "{selectedGraphNode.source_quote}"
                      </p>
                    </div>
                  </div>
                )}

                {/* Connected Relationships List */}
                <div className="inspector-section">
                  <h4>Active Graph Relationships</h4>
                  {(() => {
                    const connectedEdges = (graphData?.edges || []).filter(
                      (e) => e.source === selectedGraphNode.id || e.target === selectedGraphNode.id
                    )

                    if (connectedEdges.length === 0) {
                      return <span style={{ fontSize: '0.78rem', color: '#64748b' }}>No direct connections found.</span>
                    }

                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        {connectedEdges.map((e) => {
                          const isSource = e.source === selectedGraphNode.id
                          const otherNodeId = isSource ? e.target : e.source
                          const otherNode = graphData?.nodes.find((n) => n.id === otherNodeId)
                          const otherLabel = otherNode?.label || otherNodeId

                          let relClass = 'depends-on'
                          if (e.relation_type === 'DOCUMENTED_IN') relClass = 'documented-in'
                          if (e.relation_type === 'MAINTAINS') relClass = 'maintains'
                          if (e.relation_type === 'BLOCKED_BY') relClass = 'blocked-by'

                          return (
                            <div
                              key={e.id}
                              className="connection-item"
                              onClick={() => otherNode && setSelectedGraphNode(otherNode)}
                              style={{ cursor: otherNode ? 'pointer' : 'default' }}
                              title="Click to focus connected entity"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <ArrowRight size={11} color="#94a3b8" />
                                <span style={{ color: '#f1f5f9', fontWeight: 500 }}>
                                  {otherLabel.length > 20 ? `${otherLabel.slice(0, 18)}...` : otherLabel}
                                </span>
                              </div>
                              <span className={`rel-badge ${relClass}`}>{e.relation_type}</span>
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()}
                </div>
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
                <HelpCircle size={28} style={{ marginBottom: '0.5rem' }} />
                <p style={{ fontSize: '0.82rem', margin: 0 }}>Select any node in the graph to view its source evidence and dependency trail.</p>
              </div>
            )}
          </div>
        </div>
        {activeGraphCategory && (
          <section className="graph-category-results" aria-live="polite">
            <header><div><span>PROJECT RECORDS</span><h3>{graphCategories.find((category) => category.id === activeGraphCategory)?.label} · {graphData?.project_name}</h3></div><b>{categoryNodes.length} found</b></header>
            {categoryNodes.length ? <div className="graph-category-result-list">{categoryNodes.map((node) => {
              const doc = memoryDocuments.find((item) => item.id === node.id)
              const sourceDoc = node.node_type === 'chunk' ? memoryDocuments.find((item) => item.id === node.document_id) : undefined
              const assignment = nodeAssignmentSummary(node)
              const related = (graphData?.edges || []).filter((edge) => edge.source === node.id || edge.target === node.id).map((edge) => {
                const otherId = edge.source === node.id ? edge.target : edge.source
                const other = graphData?.nodes.find((item) => item.id === otherId)
                return other ? `${edge.relation_type.replaceAll('_', ' ')} ${other.label}` : ''
              }).filter(Boolean)
              const summary = node.node_type === 'document'
                ? `${doc?.processing_status || 'indexed'} · ${doc?.chunk_count ?? 0} stored chunks`
                : node.node_type === 'chunk'
                  ? `Source file: ${sourceDoc?.filename || 'Document record'} · ${node.details || 'Stored text chunk'}`
                  : [node.details, assignment, related.join(' · ')].filter(Boolean).join(' · ')
              return <button type="button" key={node.id} onClick={() => setSelectedGraphNode(node)} className={selectedGraphNode?.id === node.id ? 'selected' : ''}>
                <span className="legend-dot" style={{ backgroundColor: getNodeColor(node.node_type) }} />
                <span className="graph-result-copy"><b>{node.label}</b><small>{summary}</small></span>
                <ArrowRight size={15} />
              </button>
            })}</div> : <p className="graph-category-empty">No {graphCategories.find((category) => category.id === activeGraphCategory)?.label.toLowerCase()} are recorded for this project yet. Results will appear here when matching project data is indexed.</p>}
          </section>
        )}
        </>
      )}

      {activeSubTab === 'roadmap' && !graphProjectFilter && (
        <div className="memory-project-prompt"><Target size={28} /><h3>Select a project to create its roadmap</h3><p>Existing handover tasks and recommended next actions will be organized into completed milestones and achievable next targets.</p></div>
      )}
      {activeSubTab === 'roadmap' && Boolean(graphProjectFilter) && (
        <section className="project-roadmap" aria-label="Selected project roadmap">
          <header className="project-roadmap-header">
            <div><span>PROJECT ROADMAP</span><h2>{graphData?.project_name || availableProjects.find((project) => project.id === graphProjectFilter)?.name || 'Selected project'}</h2><p>Targets are built from this project’s handover tasks and next actions. No dates or milestones are fabricated.</p></div>
            {roadmapProgress !== null && <div className="project-roadmap-progress"><strong>{roadmapProgress}%</strong><small>tracked work complete</small><i><em style={{ width: `${roadmapProgress}%` }} /></i></div>}
          </header>
          <div className="project-roadmap-metrics">
            <article><CheckCircle2 size={17} /><span><b>{roadmapCompletedTasks}</b><small>Completed targets</small></span></article>
            <article><Target size={17} /><span><b>{roadmapPendingTasks}</b><small>Next targets</small></span></article>
            <article><Layers size={17} /><span><b>{roadmapHandovers.length}</b><small>Work streams</small></span></article>
          </div>
          {roadmapLoading || graphLoading ? <div className="project-roadmap-empty"><span className="spinner" /><p>Loading project work and handover targets…</p></div>
            : roadmapError ? <div className="project-roadmap-empty" role="alert"><p>{roadmapError}</p><button type="button" onClick={() => void loadRoadmap()}>Retry roadmap</button></div>
              : roadmapHandovers.length === 0 && roadmapKnowledgeTasks.length === 0 ? <div className="project-roadmap-empty"><Target size={24} /><h3>No roadmap items are recorded yet</h3><p>Add handover tasks or recommended next actions for this project. The roadmap will show their real completion state here.</p></div>
                : <>
                {roadmapHandovers.length > 0 && <div className="project-roadmap-streams">{roadmapHandovers.map((handover) => {
                  const completed = handover.completed_tasks || []
                  const pending = handover.pending_tasks || []
                  const total = completed.length + pending.length
                  const streamProgress = total ? Math.round(completed.length / total * 100) : null
                  return <article className="project-roadmap-stream" key={handover.id}>
                    <header><div><span>WORK STREAM · {handover.status.replaceAll('_', ' ')}</span><h3>{handover.employee_name} <small>{handover.role}</small></h3></div><div className="project-roadmap-owner"><User size={14} /> {handover.assigned_to_name || handover.employee_name}</div></header>
                    {streamProgress !== null && <div className="project-roadmap-stream-progress"><span>{completed.length} of {total} tracked tasks complete</span><b>{streamProgress}%</b><i><em style={{ width: `${streamProgress}%` }} /></i></div>}
                    <div className="project-roadmap-target-columns">
                      <section><h4><CheckCircle2 size={15} /> Completed milestones</h4>{completed.length ? <ul>{completed.map((task, index) => <li key={`${handover.id}-done-${index}`}><CheckCircle2 size={14} /><span>{task}</span></li>)}</ul> : <p>No completed tasks recorded.</p>}</section>
                      <section><h4><Target size={15} /> Achievable next targets</h4>{pending.length ? <ul>{pending.map((task, index) => <li key={`${handover.id}-next-${index}`}><Clock3 size={14} /><span>{task}<small>Target date not recorded</small></span></li>)}</ul> : <p>No pending tasks recorded.</p>}</section>
                    </div>
                    {handover.recommended_next_actions?.length > 0 && <div className="project-roadmap-actions"><b>Recommended follow-up</b><ul>{handover.recommended_next_actions.map((action, index) => <li key={`${handover.id}-action-${index}`}>{action}</li>)}</ul></div>}
                  </article>
                })}</div>}
                {roadmapKnowledgeTasks.length > 0 && <section className="project-roadmap-stream project-roadmap-knowledge-work"><header><div><span>TRACKED PROJECT WORK</span><h3>Knowledge graph tasks</h3></div><div className="project-roadmap-owner">{roadmapKnowledgeTasks.length} items</div></header><p>These tasks are documented in the project graph. Completion status is not recorded in the source data yet.</p><ul>{roadmapKnowledgeTasks.map((task) => <li key={task.id}><Target size={14} /><span><b>{task.label}</b><small>{task.owner ? `Assigned to ${task.owner}` : 'No owner recorded'} · {task.details || 'No additional task details'}</small></span></li>)}</ul></section>}
                </>}
        </section>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 3: KNOWLEDGE VERIFICATION CARDS (MODULE 2) */}
      {/* ========================================================================= */}
      {activeSubTab === 'cards' && (
        <>
          {/* Toolbar / Filters */}
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
            <div className="search-box">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search knowledge nodes, source quotes, owners..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="filter-group">
              <Filter size={16} />
              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="all">All Categories</option>
                <option value="task">Tasks & Deliverables</option>
                <option value="architecture">Architecture Decisions</option>
                <option value="blocker">Blockers & Risks</option>
                <option value="config">Technical Config</option>
                <option value="module">Modules</option>
                <option value="process">Processes</option>
                <option value="tooling">Tooling</option>
              </select>
            </div>

            <div className="filter-group">
              <ShieldAlert size={16} />
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Verification Statuses</option>
                <option value="flagged">Needs Review / Low Confidence (&lt;65%)</option>
                <option value="unverified">Unverified</option>
                <option value="verified">Verified</option>
                <option value="modified">Modified & Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>

          {/* Grid of Knowledge Cards */}
          <div className="knowledge-grid">
            {filteredNodes.length === 0 ? (
              <div className="empty-state" style={{ gridColumn: '1 / -1', padding: '3rem', textAlign: 'center' }}>
                <FileText size={48} color="#94a3b8" style={{ marginBottom: '1rem' }} />
                <h3>No Knowledge Nodes Match Your Filters</h3>
                <p style={{ color: '#64748b', maxWidth: '480px', margin: '0 auto 1.5rem' }}>
                  Upload handoff documents or run knowledge extraction to populate institutional knowledge with grounded source citations.
                </p>
                <button className="btn btn-secondary" onClick={handleOpenExtractModal}>
                  <Sparkles size={15} style={{ marginRight: '0.35rem' }} />
                  Extract from Document
                </button>
              </div>
            ) : (
              filteredNodes.map((node) => {
                const conf = node.confidence ?? node.confidence_score ?? 1.0
                const isLowConf = conf < 0.65 || node.is_flagged_for_review
                const confLevel = conf >= 0.85 ? 'high' : conf >= 0.65 ? 'med' : 'low'

                return (
                  <div
                    key={node.id}
                    className={`knowledge-card ${isLowConf ? 'flagged-card' : ''}`}
                    style={{
                      border: isLowConf ? '1px solid #f59e0b' : '1px solid var(--border-color)',
                      boxShadow: isLowConf ? '0 0 0 1px rgba(245, 158, 11, 0.15)' : undefined
                    }}
                  >
                    {/* Card Top: Category and Verification Tag */}
                    <div className="card-top" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span className="cat-icon" style={{ display: 'flex', alignItems: 'center', color: '#818cf8' }}>
                          <Layers size={16} />
                        </span>
                        <span className="cat-tag" style={{ textTransform: 'capitalize', fontWeight: 600, fontSize: '0.75rem', background: 'rgba(99, 102, 241, 0.15)', color: '#c7d2fe', padding: '0.2rem 0.5rem', borderRadius: '4px' }}>
                          {node.category}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        {(() => {
                          const vStatus = node.verification_status || 'unverified'
                          return (
                            <span className={`verification-status-tag ${vStatus}`}>
                              {vStatus === 'verified' && <CheckCircle2 size={12} />}
                              {vStatus === 'modified' && <Edit3 size={12} />}
                              {vStatus === 'rejected' && <XCircle size={12} />}
                              {vStatus === 'unverified' && <AlertTriangle size={12} />}
                              <span>{vStatus.toUpperCase()}</span>
                            </span>
                          )
                        })()}

                        <span
                          className={`confidence-pill ${confLevel}`}
                          title={isLowConf ? 'Confidence under 65%: Flagged for human verification' : `Confidence: ${(conf * 100).toFixed(0)}%`}
                        >
                          {isLowConf && <AlertTriangle size={11} />}
                          {(conf * 100).toFixed(0)}% Conf
                        </span>
                      </div>
                    </div>

                    <h3 style={{ fontSize: '1.02rem', fontWeight: 600, color: '#f8fafc', marginBottom: '0.5rem' }}>
                      {node.label}
                    </h3>
                    <p style={{ fontSize: '0.85rem', color: '#94a3b8', lineHeight: 1.5, marginBottom: '0.85rem' }}>
                      {node.details}
                    </p>

                    {node.source_quote && (
                      <div className="source-citation-box" style={{ background: 'rgba(0,0,0,0.25)', borderLeft: '3px solid #6366f1', padding: '0.6rem 0.75rem', borderRadius: '0 6px 6px 0', marginBottom: '0.85rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                          <Quote size={12} color="#818cf8" />
                          <span>Verbatim Grounding Source</span>
                          {node.document_id && <span style={{ marginLeft: 'auto', fontFamily: 'monospace' }}>Doc: {node.document_id.slice(0, 8)}...</span>}
                        </div>
                        <p className="citation-quote" style={{ fontSize: '0.8rem', fontStyle: 'italic', color: '#cbd5e1', margin: 0, lineHeight: 1.4 }}>
                          "{node.source_quote}"
                        </p>
                      </div>
                    )}

                    <div className="card-footer" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="owner" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: '#94a3b8' }}>
                        <User size={13} />
                        <span>Owner: {node.owner || 'Unassigned'}</span>
                      </div>

                      {canManage && (
                        <div className="verification-actions" style={{ display: 'flex', gap: '0.35rem' }}>
                          {node.verification_status !== 'verified' && (
                            <button
                              className="btn-tiny btn-verify"
                              disabled={verifyingId === node.id}
                              onClick={() => handleVerify(node)}
                              title="Verify as factually grounded"
                            >
                              <CheckCircle2 size={13} />
                              <span>Verify</span>
                            </button>
                          )}

                          <button
                            className="btn-tiny btn-modify"
                            disabled={verifyingId === node.id}
                            onClick={() => handleOpenModifyModal(node)}
                            title="Edit label or details before approving"
                          >
                            <Edit3 size={13} />
                            <span>Modify</span>
                          </button>

                          {node.verification_status !== 'rejected' && (
                            <button
                              className="btn-tiny btn-reject"
                              disabled={verifyingId === node.id}
                              onClick={() => handleOpenRejectModal(node)}
                              title="Reject extraction"
                            >
                              <XCircle size={13} />
                              <span>Reject</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </>
      )}

      {/* Modal: Extract Knowledge from Document */}
      {showExtractModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '540px' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sparkles size={20} color="#6366f1" />
                <h3 style={{ margin: 0 }}>Extract Structured Knowledge</h3>
              </div>
              <button
                className="btn-close"
                onClick={() => !extracting && setShowExtractModal(false)}
              >
                &times;
              </button>
            </div>

            <div className="modal-body">
              <p style={{ color: '#94a3b8', fontSize: '0.875rem', marginBottom: '1.25rem' }}>
                Select an ingested document. Synora will analyze its chunks to extract architecture decisions, tasks, dependencies, and configs with verbatim citations.
              </p>

              {docsLoading ? (
                <div style={{ padding: '2rem', textAlign: 'center' }}>
                  <span className="spinner" />
                  <p style={{ color: '#94a3b8', marginTop: '0.5rem' }}>Loading ingested documents...</p>
                </div>
              ) : documents.length === 0 ? (
                <div style={{ background: 'rgba(0,0,0,0.2)', padding: '1.5rem', borderRadius: '8px', textAlign: 'center', border: '1px dashed var(--border-color)' }}>
                  <FileText size={32} color="#94a3b8" style={{ marginBottom: '0.5rem' }} />
                  <p style={{ color: '#f8fafc', fontWeight: 600, margin: '0 0 0.5rem' }}>No Documents Available</p>
                  <p style={{ color: '#94a3b8', fontSize: '0.825rem', margin: 0 }}>
                    Please upload a handover document in the Handover Documents tab first.
                  </p>
                </div>
              ) : (
                <div className="form-group">
                  <label style={{ fontWeight: 600, fontSize: '0.85rem', color: '#f8fafc', marginBottom: '0.4rem', display: 'block' }}>
                    Select Source Document:
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '240px', overflowY: 'auto' }}>
                    {documents.map((doc) => (
                      <div
                        key={doc.id}
                        onClick={() => setSelectedDocId(doc.id)}
                        className={`doc-select-card ${selectedDocId === doc.id ? 'selected' : ''}`}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#f8fafc' }}>{doc.filename}</div>
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                            Chunks: {doc.chunk_count} &bull; Type: {(doc.content_type || 'document').toUpperCase()} &bull; Status: {doc.processing_status}
                          </div>
                        </div>
                        {selectedDocId === doc.id && <CheckCircle2 size={18} color="#6366f1" />}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={extracting}
                onClick={() => setShowExtractModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={extracting || !selectedDocId || documents.length === 0}
                onClick={handleTriggerExtraction}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                {extracting ? (
                  <>
                    <span className="spinner" style={{ width: '14px', height: '14px' }} />
                    <span>Extracting Knowledge...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    <span>Run Extraction</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Modify & Approve Node */}
      {modifyingNode && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Edit3 size={18} color="#6366f1" />
                <h3 style={{ margin: 0 }}>Modify & Verify Knowledge Item</h3>
              </div>
              <button className="btn-close" onClick={() => setModifyingNode(null)}>&times;</button>
            </div>

            <div className="modal-body">
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label style={{ fontWeight: 600, fontSize: '0.85rem' }}>Label / Headline:</label>
                <input
                  type="text"
                  className="form-control"
                  value={modLabel}
                  onChange={(e) => setModLabel(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label style={{ fontWeight: 600, fontSize: '0.85rem' }}>Details / Description:</label>
                <textarea
                  className="form-control"
                  rows={3}
                  value={modDetails}
                  onChange={(e) => setModDetails(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label style={{ fontWeight: 600, fontSize: '0.85rem' }}>Reviewer Notes:</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Corrected technical wording per Q3 architecture spec"
                  value={modNotes}
                  onChange={(e) => setModNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModifyingNode(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSaveModification}
                disabled={!modLabel.trim()}
              >
                Save & Verify
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Reject Knowledge Node */}
      {rejectingNode && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <XCircle size={18} color="#ef4444" />
                <h3 style={{ margin: 0 }}>Reject Knowledge Item</h3>
              </div>
              <button className="btn-close" onClick={() => setRejectingNode(null)}>&times;</button>
            </div>

            <div className="modal-body">
              <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>
                Are you sure you want to reject <strong>"{rejectingNode.label}"</strong>? This will mark the extraction as rejected and record the audit rationale.
              </p>
              <div className="form-group">
                <label style={{ fontWeight: 600, fontSize: '0.85rem' }}>Rejection Rationale:</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Unsupported extrapolation or obsolete task"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setRejectingNode(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmRejection}
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
