import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import Head from 'next/head';

const API_GATEWAY = process.env.NEXT_PUBLIC_API_URL?.trim() || 'http://localhost:4000';
const MONITOR_URL = process.env.NEXT_PUBLIC_MONITOR_URL?.trim() || 'http://localhost:5000';

const PIPELINE_STAGES = [
  { key: 'API Gateway', icon: '⬡', color: '#38bdf8', desc: 'Receives & validates' },
  { key: 'Analysis',   icon: '◈', color: '#818cf8', desc: 'Analyzes content' },
  { key: 'Sentiment',  icon: '◉', color: '#a78bfa', desc: 'Scores sentiment' },
  { key: 'Summary',    icon: '◆', color: '#f472b6', desc: 'Creates summary' },
  { key: 'Aggregation',icon: '⬟', color: '#34d399', desc: 'Combines & finalizes' },
  { key: 'Completed',  icon: '✓', color: '#10b981', desc: 'Task complete' },
];

const FAILURE_OPTIONS = [
  { label: 'No failure (normal flow)', value: '' },
  { label: '⚡ Fail at Analysis stage', value: 'analysis' },
  { label: '⚡ Fail at Sentiment stage', value: 'sentiment' },
  { label: '⚡ Fail at Summary stage', value: 'summary' },
];

const QUEUE_MAP = {
  'analysis-queue':   'Analysis',
  'sentiment-queue':  'Sentiment',
  'summary-queue':    'Summary',
  'aggregation-queue':'Aggregation',
};

function formatMs(ms) {
  if (!ms) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatCount(v) {
  return v == null ? '—' : v;
}

function statusColor(status) {
  if (!status) return 'text-slate-500';
  if (status === 'processing') return 'text-brand-400';
  if (status === 'completed' || status === 'healthy' || status === 'connected' || status === 'idle') return 'text-emerald-400';
  if (status === 'failed' || status === 'unreachable') return 'text-rose-400';
  return 'text-slate-400';
}

function statusDot(status) {
  if (!status || status === 'unknown') return 'bg-slate-600';
  if (status === 'processing') return 'bg-brand-400';
  if (status === 'completed' || status === 'healthy' || status === 'connected' || status === 'idle') return 'bg-emerald-400';
  if (status === 'failed' || status === 'unreachable') return 'bg-rose-400';
  return 'bg-slate-600';
}

// Animated number counter
function AnimatedNumber({ value, suffix = '', className = '' }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const rafRef = useRef(null);

  useEffect(() => {
    const start = prevRef.current;
    const end = value;
    prevRef.current = value;
    if (start === end) return;

    const duration = 500;
    const startTime = performance.now();

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + (end - start) * eased));
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value]);

  return <span className={className}>{display}{suffix}</span>;
}

// Pipeline Stage Card
function StageCard({ stage, isActive, workerStatus }) {
  const stateClass = isActive
    ? 'stage-processing'
    : '';

  const workerKey = stage.key.toLowerCase();
  const wStatus = workerStatus[workerKey];
  const isProcessing = wStatus === 'processing';
  const isCompleted = stage.key === 'Completed';

  return (
    <div
      className={`stage-card glass rounded-2xl p-4 border flex flex-col gap-2 transition-all duration-500 
        ${isActive || isProcessing ? 'stage-processing border-[rgba(14,165,233,0.5)]' : 'border-[rgba(148,163,184,0.07)]'}
        ${isCompleted ? 'border-[rgba(16,185,129,0.3)]' : ''}
      `}
      style={{ minWidth: '110px' }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-xl font-bold leading-none"
          style={{ color: isActive || isProcessing ? stage.color : 'rgba(148,163,184,0.5)', transition: 'color 0.4s' }}
        >
          {stage.icon}
        </span>
        {(isActive || isProcessing) && (
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
              style={{ backgroundColor: stage.color }} />
            <span className="relative inline-flex rounded-full h-2 w-2"
              style={{ backgroundColor: stage.color }} />
          </span>
        )}
        {isCompleted && (
          <span className="text-emerald-400 text-xs font-medium">✓</span>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold text-slate-200 leading-tight">{stage.key}</p>
        <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{stage.desc}</p>
      </div>
      {(isActive || isProcessing) && (
        <div className="h-0.5 w-full rounded-full overflow-hidden bg-slate-800">
          <div
            className="h-full rounded-full animate-shimmer"
            style={{
              background: `linear-gradient(90deg, transparent, ${stage.color}, transparent)`,
              backgroundSize: '200% 100%',
              animation: 'shimmer 1.5s linear infinite'
            }}
          />
        </div>
      )}
    </div>
  );
}

// Pipeline connector arrow
function PipelineArrow({ isActive }) {
  return (
    <div className="flex items-center flex-1 min-w-[16px] max-w-[40px]">
      <div className={`pipeline-connector w-full ${isActive ? 'active' : ''}`} />
      <svg width="8" height="8" viewBox="0 0 8 8" className="flex-shrink-0 -ml-1"
        style={{ color: isActive ? 'rgba(14,165,233,0.6)' : 'rgba(148,163,184,0.2)' }}>
        <path d="M0 4L8 4M5 1L8 4L5 7" stroke="currentColor" strokeWidth="1.5"
          fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// Metric card
function MetricCard({ label, value, suffix = '', color = 'text-white', icon, subtitle }) {
  return (
    <div className="glass rounded-2xl p-5 flex flex-col gap-3 relative overflow-hidden border border-[rgba(148,163,184,0.06)]">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">{label}</p>
        <span className="text-lg opacity-60">{icon}</span>
      </div>
      <div className={`text-3xl font-bold metric-value ${color}`}>
        <AnimatedNumber value={value} suffix={suffix} />
      </div>
      {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
    </div>
  );
}

// Queue stat card
function QueueCard({ label, stats }) {
  const total = (stats?.waiting || 0) + (stats?.active || 0);
  const isActive = (stats?.active || 0) > 0;

  return (
    <div className={`glass-light rounded-xl p-4 border transition-all duration-300
      ${isActive ? 'border-[rgba(14,165,233,0.25)]' : 'border-[rgba(148,163,184,0.06)]'}
    `}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-slate-200">{label}</span>
        {isActive && (
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-400 border border-brand-500/20">
            ACTIVE
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: 'Pending', val: stats?.waiting, color: 'text-amber-400' },
          { label: 'Active',  val: stats?.active,  color: 'text-brand-400' },
          { label: 'Done',    val: stats?.completed,color: 'text-emerald-400' },
          { label: 'Failed',  val: stats?.failed,   color: 'text-rose-400' },
        ].map(({ label: l, val, color }) => (
          <div key={l} className="bg-surface-950/60 rounded-lg p-2">
            <p className="text-[10px] text-slate-500 mb-1">{l}</p>
            <p className={`text-base font-bold metric-value ${color}`}>{formatCount(val)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// Task timeline row
function TaskRow({ task }) {
  const latestStatus = task.timeline?.slice(-1)[0]?.status || 'pending';
  const isComplete = latestStatus === 'completed' || latestStatus === 'finalized';
  const isFailed = latestStatus === 'failed';

  const stageStatuses = useMemo(() => {
    const map = {};
    (task.timeline || []).forEach(e => {
      // Keep the latest status for each stage
      if (!map[e.stage] || e.timestamp > map[e.stage].timestamp) {
        map[e.stage] = e;
      }
    });
    return map;
  }, [task.timeline]);

  return (
    <div className="glass-light rounded-xl p-4 border border-[rgba(148,163,184,0.07)] timeline-entry">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-500">#{String(task.taskId).slice(0, 8)}</span>
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full
              ${isComplete ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' :
                isFailed ? 'bg-rose-500/15 text-rose-400 border border-rose-500/20' :
                'bg-brand-500/15 text-brand-400 border border-brand-500/20'}`}>
              {isComplete ? 'DONE' : isFailed ? 'FAILED' : 'RUNNING'}
            </span>
          </div>
          <p className="text-sm text-slate-300 mt-1 truncate leading-snug">{task.prompt}</p>
        </div>
      </div>

      {/* Stage progress track */}
      <div className="flex items-center gap-1 mb-3">
        {['Analysis', 'Sentiment', 'Summary', 'Aggregation'].map((stage, i) => {
          const ev = stageStatuses[stage];
          const done = ev?.status === 'completed';
          const fail = ev?.status === 'failed';
          const proc = ev?.status === 'processing';
          return (
            <div key={stage} className="flex items-center gap-1 flex-1">
              <div className={`h-1.5 flex-1 rounded-full transition-all duration-500
                ${done ? 'bg-emerald-400' : fail ? 'bg-rose-400' : proc ? 'bg-brand-400 animate-pulse' : 'bg-slate-800'}`}
              />
              {i < 3 && <div className="w-1 h-1 rounded-full flex-shrink-0 bg-slate-700" />}
            </div>
          );
        })}
      </div>

      {/* Stage events */}
      <div className="grid grid-cols-2 gap-1.5">
        {(task.timeline || []).map((event, idx) => {
          const isLast = idx === task.timeline.length - 1;
          return (
            <div key={idx} className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5
              ${event.status === 'completed' ? 'bg-emerald-500/8' :
                event.status === 'failed' ? 'bg-rose-500/8' :
                event.status === 'processing' ? 'bg-brand-500/8' : 'bg-surface-950/40'}`}>
              <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0
                ${event.status === 'completed' ? 'bg-emerald-400' :
                  event.status === 'failed' ? 'bg-rose-400' :
                  event.status === 'processing' ? 'bg-brand-400' : 'bg-slate-600'}`}
              />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-medium text-slate-300 truncate">{event.stage}</p>
                <p className="text-[10px] text-slate-500">{formatTime(event.timestamp)}</p>
              </div>
              <span className={`text-[10px] font-medium flex-shrink-0
                ${event.status === 'completed' ? 'text-emerald-400' :
                  event.status === 'failed' ? 'text-rose-400' :
                  event.status === 'processing' ? 'text-brand-400' : 'text-slate-500'}`}>
                {event.status}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Service health row
function ServiceRow({ label, status, url }) {
  const dotClass = statusDot(status);
  const isGood = status === 'healthy' || status === 'connected' || status === 'idle' || status === 'processing';
  const isPulse = status === 'processing';

  return (
    <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-surface-950/50 border border-[rgba(148,163,184,0.05)] hover:border-[rgba(148,163,184,0.1)] transition-colors">
      <div className="flex items-center gap-2.5">
        <span className={`relative flex h-2 w-2`}>
          {isPulse && (
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${dotClass} opacity-75`} />
          )}
          <span className={`relative inline-flex rounded-full h-2 w-2 ${dotClass}`} />
        </span>
        <span className="text-sm text-slate-300">{label}</span>
      </div>
      <div className="text-right">
        {url ? (
          <a href={url} target="_blank" rel="noreferrer"
            className="text-xs text-brand-400 hover:text-brand-300 font-mono transition-colors">
            {url.replace('http://', '')}
          </a>
        ) : (
          <span className={`text-xs font-medium ${statusColor(status)}`}>
            {status || 'unknown'}
          </span>
        )}
      </div>
    </div>
  );
}

// Log entry
function LogEntry({ entry }) {
  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-[11px] timeline-entry
      ${entry.status === 'failed' ? 'bg-rose-500/8 border border-rose-500/10' :
        entry.status === 'finalized' ? 'bg-emerald-500/8 border border-emerald-500/10' :
        entry.status === 'processing' ? 'bg-brand-500/6 border border-brand-500/10' :
        'bg-surface-950/40 border border-transparent'}`}>
      <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0
        ${entry.status === 'failed' ? 'bg-rose-400' :
          entry.status === 'finalized' ? 'bg-emerald-400' :
          entry.status === 'processing' ? 'bg-brand-400' : 'bg-emerald-400'}`}
      />
      <span className="font-mono text-slate-500">{formatTime(entry.timestamp)}</span>
      <span className="text-slate-400 font-medium">{entry.stage}</span>
      <span className={`ml-auto font-semibold
        ${entry.status === 'failed' ? 'text-rose-400' :
          entry.status === 'finalized' ? 'text-emerald-400' :
          entry.status === 'processing' ? 'text-brand-400' : 'text-emerald-400'}`}>
        {entry.status}
      </span>
      <span className="font-mono text-slate-600 truncate max-w-[80px]">#{String(entry.taskId).slice(0,6)}</span>
    </div>
  );
}

export default function Home() {
  const [prompt, setPrompt] = useState('Explain how distributed systems handle fault tolerance and recovery.');
  const [failureStage, setFailureStage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState('');
  const [submitError, setSubmitError] = useState(false);

  const [queueStats, setQueueStats] = useState({});
  const [metrics, setMetrics] = useState({ jobsProcessed: 0, averageDurationMs: 0, failures: 0, retries: 0 });
  const [workerStatus, setWorkerStatus] = useState({ analysis: 'idle', sentiment: 'idle', summary: 'idle', aggregation: 'idle' });
  const [tasks, setTasks] = useState({});
  const [socketReady, setSocketReady] = useState(false);
  const [highlightedStages, setHighlightedStages] = useState({});
  const [serviceStatus, setServiceStatus] = useState({ api: 'unknown', monitor: 'unknown', redis: 'unknown' });
  const [jobLog, setJobLog] = useState([]);
  const [activeTab, setActiveTab] = useState('timeline'); // 'timeline' | 'log'

  // WebSocket
  useEffect(() => {
    const socket = io(MONITOR_URL, { transports: ['websocket', 'polling'] });

    socket.on('connect', () => setSocketReady(true));
    socket.on('disconnect', () => setSocketReady(false));

    socket.on('initial', (payload) => {
      if (payload.queueStats) setQueueStats(payload.queueStats);
      if (payload.metrics) setMetrics(payload.metrics);
      if (payload.workerStatus) setWorkerStatus(payload.workerStatus);
      if (payload.tasks) setTasks(payload.tasks);
    });

    socket.on('update', (payload) => {
      if (payload.queueStats) setQueueStats(s => ({ ...s, ...payload.queueStats }));
      if (payload.metrics) setMetrics(payload.metrics);
      if (payload.workerStatus) setWorkerStatus(s => ({ ...s, ...payload.workerStatus }));
      if (payload.tasks) setTasks(payload.tasks);
    });

    socket.on('stage', (payload) => {
      const stageKey = payload.stage;
      setHighlightedStages(s => ({ ...s, [stageKey]: payload.status }));
      // clear highlight after animation
      setTimeout(() => setHighlightedStages(s => {
        if (s[stageKey] === payload.status) {
          const next = { ...s };
          delete next[stageKey];
          return next;
        }
        return s;
      }), 2500);

      setJobLog(log => [
        { taskId: payload.taskId, stage: payload.stage, status: payload.status, timestamp: payload.timestamp || Date.now() },
        ...log.slice(0, 79)
      ]);
    });

    socket.on('task-finalized', (payload) => {
      setJobLog(log => [
        { taskId: payload.taskId, stage: 'Aggregation', status: 'finalized', timestamp: Date.now() },
        ...log.slice(0, 79)
      ]);
    });

    return () => socket.disconnect();
  }, []);

  // Initial HTTP status poll
  useEffect(() => {
    axios.get(`${MONITOR_URL}/api/status`)
      .then(res => {
        if (res.data.queueStats) setQueueStats(res.data.queueStats);
        if (res.data.metrics) setMetrics(res.data.metrics);
        if (res.data.workerStatus) setWorkerStatus(res.data.workerStatus);
        if (res.data.tasks) setTasks(res.data.tasks);
        setServiceStatus(s => ({ ...s, monitor: 'healthy', redis: res.data.queueStats ? 'connected' : 'unknown' }));
      })
      .catch(() => setServiceStatus(s => ({ ...s, monitor: 'unreachable' })));

    axios.get(`${API_GATEWAY}/api/health`)
      .then(() => setServiceStatus(s => ({ ...s, api: 'healthy' })))
      .catch(() => setServiceStatus(s => ({ ...s, api: 'unreachable' })));
  }, []);

  const recentTasks = useMemo(() =>
    Object.values(tasks)
      .sort((a, b) =>
        (b.timeline?.slice(-1)[0]?.timestamp || 0) - (a.timeline?.slice(-1)[0]?.timestamp || 0)
      )
      .slice(0, 8),
    [tasks]
  );

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setSubmitting(true);
    setSubmitMsg('Submitting task...');
    setSubmitError(false);
    try {
      const res = await axios.post(`${API_GATEWAY}/api/tasks`, { prompt, failureStage });
      setSubmitMsg(`✓ Task submitted — ID: ${String(res.data.taskId).slice(0, 12)}…`);
      setSubmitError(false);
    } catch (err) {
      setSubmitMsg(err.response?.data?.error || 'Submission failed. Is the API gateway running?');
      setSubmitError(true);
    } finally {
      setSubmitting(false);
    }
  }, [prompt, failureStage]);

  // Active stages derived from highlighted + worker status
  const activeStageSet = useMemo(() => {
    const set = new Set();
    Object.entries(workerStatus).forEach(([k, v]) => {
      if (v === 'processing') {
        // Map worker key to stage name
        set.add(k.charAt(0).toUpperCase() + k.slice(1));
      }
    });
    Object.keys(highlightedStages).forEach(k => set.add(k));
    return set;
  }, [workerStatus, highlightedStages]);

  const anyActive = activeStageSet.size > 0;

  return (
    <>
      <Head>
        <title>AI Task Orchestration Platform — Realtime Dashboard</title>
        <meta name="description" content="Visualize distributed queue processing with BullMQ, Redis, and real-time WebSocket updates across multiple independent workers." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </Head>

      <div className="min-h-screen">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

          {/* ── Header ─────────────────────────────────────────────────── */}
          <header className="glass rounded-3xl p-6 sm:p-8 border border-[rgba(148,163,184,0.07)]">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-400 border border-brand-500/30 px-2.5 py-1 rounded-full bg-brand-500/10">
                    Distributed Systems Demo
                  </span>
                  <span className={`text-[11px] font-semibold px-2 py-1 rounded-full flex items-center gap-1.5
                    ${socketReady ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-slate-800 text-slate-400 border border-slate-700'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${socketReady ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                    {socketReady ? 'Live' : 'Offline'}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-4xl font-bold text-white leading-tight">
                  AI Task Orchestration{' '}
                  <span className="gradient-text">Dashboard</span>
                </h1>
                <p className="mt-2 text-slate-400 text-sm max-w-xl leading-relaxed">
                  Submit prompts and watch them flow through independent workers in real-time.
                  Simulate failures to observe automatic retry and fault tolerance.
                </p>
              </div>

              {/* Metrics strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 sm:min-w-[380px]">
                <MetricCard
                  label="Processed"
                  value={metrics.jobsProcessed}
                  icon="⚡"
                  color="text-white"
                  subtitle="total jobs"
                />
                <MetricCard
                  label="Avg Latency"
                  value={metrics.averageDurationMs}
                  suffix="ms"
                  icon="⏱"
                  color="text-brand-400"
                  subtitle="per pipeline"
                />
                <MetricCard
                  label="Failures"
                  value={metrics.failures}
                  icon="✗"
                  color={metrics.failures > 0 ? 'text-rose-400' : 'text-slate-400'}
                  subtitle="total failed"
                />
                <MetricCard
                  label="Retries"
                  value={metrics.retries}
                  icon="↺"
                  color={metrics.retries > 0 ? 'text-amber-400' : 'text-slate-400'}
                  subtitle="auto-retried"
                />
              </div>
            </div>
          </header>

          {/* ── Live Pipeline Flow ──────────────────────────────────────── */}
          <section className="glass rounded-3xl p-6 border border-[rgba(148,163,184,0.07)]">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold text-white">Live Pipeline Flow</h2>
              {anyActive && (
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-brand-500/15 text-brand-400 border border-brand-500/20 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-400 animate-ping inline-block" />
                  Processing
                </span>
              )}
            </div>
            <div className="flex items-stretch gap-1 overflow-x-auto pb-2">
              {PIPELINE_STAGES.map((stage, i) => (
                <div key={stage.key} className="flex items-center gap-1 flex-1 min-w-0">
                  <StageCard
                    stage={stage}
                    isActive={activeStageSet.has(stage.key)}
                    workerStatus={workerStatus}
                  />
                  {i < PIPELINE_STAGES.length - 1 && (
                    <PipelineArrow isActive={anyActive} />
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* ── Main Content ────────────────────────────────────────────── */}
          <div className="grid gap-6 lg:grid-cols-[1fr_380px] xl:grid-cols-[1fr_420px]">

            {/* Left: Submit + Timeline */}
            <div className="space-y-6">

              {/* Submit Task */}
              <section className="glass rounded-3xl p-6 border border-[rgba(148,163,184,0.07)]">
                <h2 className="text-base font-semibold text-white mb-1">Submit a Task</h2>
                <p className="text-sm text-slate-400 mb-5">Enter a prompt and watch it flow through the distributed pipeline in real-time.</p>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
                      Prompt
                    </label>
                    <textarea
                      id="prompt-input"
                      value={prompt}
                      onChange={e => setPrompt(e.target.value)}
                      rows={3}
                      placeholder="Enter a prompt to process..."
                      className="w-full rounded-xl border border-[rgba(148,163,184,0.12)] bg-surface-950/80 px-4 py-3
                        text-sm text-slate-100 placeholder-slate-600 focus-ring
                        focus:border-brand-500/50 transition-all duration-200 resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
                      Failure Simulation
                    </label>
                    <select
                      id="failure-stage-select"
                      value={failureStage}
                      onChange={e => setFailureStage(e.target.value)}
                      className="w-full rounded-xl border border-[rgba(148,163,184,0.12)] bg-surface-950/80 px-4 py-3
                        text-sm text-slate-100 focus-ring focus:border-brand-500/50 transition-all duration-200 cursor-pointer"
                    >
                      {FAILURE_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    {failureStage && (
                      <p className="mt-2 text-xs text-amber-400 flex items-center gap-1.5">
                        <span>⚡</span>
                        The job will fail at the <strong>{failureStage}</strong> stage and retry automatically with exponential backoff.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      id="submit-task-btn"
                      type="submit"
                      disabled={submitting || !prompt.trim()}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm
                        bg-gradient-to-r from-brand-500 to-indigo-500 text-white
                        hover:from-brand-400 hover:to-indigo-400
                        disabled:opacity-50 disabled:cursor-not-allowed
                        transition-all duration-200 shadow-glow-sm hover:shadow-glow"
                    >
                      {submitting ? (
                        <>
                          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                          Submitting…
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                          </svg>
                          Submit Task
                        </>
                      )}
                    </button>

                    {submitMsg && (
                      <p className={`text-sm animate-fade-in ${submitError ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {submitMsg}
                      </p>
                    )}
                  </div>
                </form>
              </section>

              {/* Task Timeline / Log Tabs */}
              <section className="glass rounded-3xl p-6 border border-[rgba(148,163,184,0.07)]">
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-1 bg-surface-950/60 rounded-xl p-1 border border-[rgba(148,163,184,0.07)]">
                    {['timeline', 'log'].map(tab => (
                      <button
                        key={tab}
                        id={`tab-${tab}`}
                        onClick={() => setActiveTab(tab)}
                        className={`px-4 py-1.5 rounded-lg text-sm font-medium capitalize transition-all duration-200
                          ${activeTab === tab
                            ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30'
                            : 'text-slate-500 hover:text-slate-300'}`}
                      >
                        {tab === 'timeline' ? '📋 Task Timeline' : '🔄 Event Log'}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-slate-500">
                    {activeTab === 'timeline' ? `${recentTasks.length} tasks` : `${jobLog.length} events`}
                  </span>
                </div>

                {activeTab === 'timeline' ? (
                  <div className="space-y-3">
                    {recentTasks.length === 0 ? (
                      <div className="text-center py-12">
                        <div className="text-4xl mb-3 opacity-30">⬡</div>
                        <p className="text-slate-500 text-sm">No tasks yet.</p>
                        <p className="text-slate-600 text-xs mt-1">Submit a task above to see it flow through the pipeline.</p>
                      </div>
                    ) : (
                      recentTasks.map(task => <TaskRow key={task.taskId} task={task} />)
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[480px] overflow-y-auto pr-1">
                    {jobLog.length === 0 ? (
                      <div className="text-center py-12">
                        <div className="text-4xl mb-3 opacity-30">🔄</div>
                        <p className="text-slate-500 text-sm">No events yet.</p>
                      </div>
                    ) : (
                      jobLog.map((entry, i) => <LogEntry key={i} entry={entry} />)
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Right: Queue Stats + Service Health */}
            <div className="space-y-6">

              {/* Queue States */}
              <section className="glass rounded-3xl p-6 border border-[rgba(148,163,184,0.07)]">
                <h2 className="text-base font-semibold text-white mb-5">Queue States</h2>
                <div className="space-y-3">
                  {Object.entries(queueStats).length === 0 ? (
                    <div className="shimmer rounded-xl h-24" />
                  ) : (
                    Object.entries(queueStats).map(([qName, stats]) => (
                      <QueueCard key={qName} label={stats.label || QUEUE_MAP[qName] || qName} stats={stats} />
                    ))
                  )}
                </div>
              </section>

              {/* Worker Status */}
              <section className="glass rounded-3xl p-6 border border-[rgba(148,163,184,0.07)]">
                <h2 className="text-base font-semibold text-white mb-4">Worker Status</h2>
                <div className="space-y-2">
                  {Object.entries(workerStatus).map(([worker, status]) => {
                    const isProcessing = status === 'processing';
                    return (
                      <div key={worker}
                        className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-all duration-300
                          ${isProcessing
                            ? 'bg-brand-500/8 border-brand-500/20'
                            : 'bg-surface-950/40 border-[rgba(148,163,184,0.06)]'}`}>
                        <div className="flex items-center gap-2.5">
                          <span className="relative flex h-2 w-2">
                            {isProcessing && (
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-75" />
                            )}
                            <span className={`relative inline-flex rounded-full h-2 w-2 ${isProcessing ? 'bg-brand-400' : 'bg-slate-600'}`} />
                          </span>
                          <span className="text-sm text-slate-300 capitalize">{worker} Worker</span>
                        </div>
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full
                          ${isProcessing
                            ? 'bg-brand-500/15 text-brand-400 border border-brand-500/20'
                            : 'bg-slate-800/60 text-slate-500 border border-slate-700/50'}`}>
                          {status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Service Health */}
              <section className="glass rounded-3xl p-6 border border-[rgba(148,163,184,0.07)]">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-white">Service Health</h2>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full
                    ${socketReady ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' : 'bg-slate-800 text-slate-500 border border-slate-700'}`}>
                    {socketReady ? '● WS Connected' : '○ WS Offline'}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {[
                    { key: 'api',        label: 'API Gateway',       status: serviceStatus.api,     url: API_GATEWAY },
                    { key: 'monitor',    label: 'Monitoring Service', status: serviceStatus.monitor,  url: MONITOR_URL },
                    { key: 'redis',      label: 'Redis',              status: serviceStatus.redis },
                    { key: 'analysis',   label: 'Analysis Worker',    status: workerStatus.analysis },
                    { key: 'sentiment',  label: 'Sentiment Worker',   status: workerStatus.sentiment },
                    { key: 'summary',    label: 'Summary Worker',     status: workerStatus.summary },
                    { key: 'aggregation',label: 'Aggregator',         status: workerStatus.aggregation },
                  ].map(s => (
                    <ServiceRow key={s.key} label={s.label} status={s.status} url={s.url} />
                  ))}
                </div>
              </section>

              {/* Architecture hint card */}
              <section className="glass-light rounded-2xl p-4 border border-[rgba(148,163,184,0.06)]">
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  <span className="text-slate-400 font-semibold">Architecture:</span> BullMQ queues backed by Redis
                  → Independent Node.js workers → Socket.IO real-time broadcast → Next.js dashboard.
                  Each worker processes one stage and hands off to the next queue.
                </p>
              </section>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
