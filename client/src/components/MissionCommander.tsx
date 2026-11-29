import { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, CircleDot, Clock3, Database, LockKeyhole, Orbit, Play, Radio, ShieldCheck, Sparkles, Target, X } from "lucide-react";
import type { ClientSimulationState } from "@shared/simulation";
import { buildMissionCommander, type CommanderAdvisor, type CommanderAgentFinding, type CommanderConfidence } from "@shared/missionCommander";

const AGENT_ICONS = { signal: Radio, cyber: LockKeyhole, health: Activity, orbit: Orbit } as const;

function ConfidenceBadge({ level, score }: { level: CommanderConfidence; score: number }) {
  return <span className={`commander-confidence commander-confidence--${level}`}><span /> {level.toUpperCase()} {score > 0 ? `${Math.round(score * 100)}%` : ""}</span>;
}

function AgentCard({ agent }: { agent: CommanderAgentFinding }) {
  const Icon = AGENT_ICONS[agent.agentId];
  return (
    <article className={`commander-agent commander-agent--${agent.agentId} ${agent.status === "pending" ? "is-pending" : ""}`}>
      <div className="commander-agent-head"><span className="commander-agent-icon"><Icon size={15} /></span><div><span className="commander-agent-label">{agent.label}</span><strong>{agent.status === "reporting" ? "REPORTING" : "AWAITING DATA"}</strong></div><span className="commander-agent-reliability">{agent.status === "reporting" ? `${Math.round(agent.reliability * 100)}% REL` : "—"}</span></div>
      <p>{agent.finding}</p><small className="commander-agent-assessment">{agent.assessment}</small>
      <div className="commander-agent-metrics"><span>METRIC <b>{agent.metric}</b></span><span>OBSERVED <b>{agent.observed}</b></span><span>EXPECTED <b>{agent.expected}</b></span></div>
      <div className="commander-agent-quality"><span>QUALITY <b>{agent.quality.toUpperCase()} {Math.round(agent.qualityScore * 100)}%</b></span><span>CONFIDENCE <b>{agent.confidence.toUpperCase()} {Math.round(agent.confidenceScore * 100)}%</b></span><span>{agent.analysisOrigin.toUpperCase()}</span></div>
      <small className="commander-provenance"><Database size={11} /> {agent.provenance}{agent.evidenceId ? ` Evidence ${agent.evidenceId}.` : ""}</small>
    </article>
  );
}

export interface MissionCommanderProps {
  state: ClientSimulationState | null;
  loading: boolean;
  error: string | null;
  onRun: () => Promise<unknown>;
  onReview: (status: "DETECTED" | "CORRELATING" | "REVIEWED") => Promise<unknown>;
  onClose: () => void;
}

export default function MissionCommander({ state, loading, error, onRun, onReview, onClose }: MissionCommanderProps) {
  const [runPending, setRunPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [advisor, setAdvisor] = useState<CommanderAdvisor | undefined>();
  const model = buildMissionCommander(state, advisor);

  useEffect(() => {
    let active = true;
    if (!state?.runId) {
      setAdvisor(undefined);
      return () => { active = false; };
    }
    setAdvisor(undefined);
    fetch("/api/mission-commander/analyze", { method: "POST", headers: { "content-type": "application/json" } })
      .then((response) => response.ok ? response.json() as Promise<CommanderAdvisor> : Promise.reject(new Error("Advisor unavailable")))
      .then((result) => { if (active) setAdvisor(result); })
      .catch(() => { if (active) setAdvisor({ analysisOrigin: "deterministic" }); });
    return () => { active = false; };
  }, [state?.runId]);

  const runInvestigation = async () => {
    setRunPending(true);
    setActionError(null);
    try {
      await onRun();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Investigation request failed");
    } finally {
      setRunPending(false);
    }
  };

  const updateReview = async (status: "DETECTED" | "CORRELATING" | "REVIEWED") => {
    setActionError(null);
    try {
      await onReview(status);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Review update failed");
    }
  };

  return (
    <div className="mission-commander" role="dialog" aria-modal="true" aria-label="AI Mission Commander">
      <div className="mission-commander-head">
        <div><span className="scope-kicker"><Sparkles size={13} /> ORBITAL SENTINEL / MISSION COMMANDER</span><h2>Correlate the warning signs.<br /><span>Keep the reasoning visible.</span></h2><p>Four deterministic agents, one evidence chain, and a Bayesian ranking for operator review.</p></div>
        <button className="replay-button" onClick={onClose}><X size={14} /> EXIT COMMANDER</button>
      </div>

      {loading && <div className="commander-state commander-state--loading"><span className="status-pulse" /><strong>CONNECTING TO SIMULATION STATE</strong><small>Loading the active run, evidence contracts, and reasoning trail.</small></div>}
      {error && <div className="commander-state commander-state--error"><AlertTriangle size={17} /><div><strong>MISSION STATE UNAVAILABLE</strong><small>{error}</small></div><button onClick={() => void runInvestigation()}>RETRY INVESTIGATION</button></div>}
      {actionError && <div className="commander-inline-error"><AlertTriangle size={13} /> {actionError}</div>}
      {!loading && !error && !model && <div className="commander-state commander-state--empty"><Target size={18} /><div><strong>NO ACTIVE INVESTIGATION</strong><small>Run a deterministic investigation to give the commander evidence to correlate.</small></div><button onClick={() => void runInvestigation()} disabled={runPending}><Play size={13} /> {runPending ? "STARTING…" : "RUN INVESTIGATION"}</button></div>}

      {!loading && !error && model && (
        <>
          <div className="commander-statusbar"><span><CircleDot size={13} /> RUN <b>{model.runId}</b></span><span>SCENARIO <b>{model.scenarioLabel}</b></span><span>STATUS <b>{model.statusLabel}</b></span><span className="commander-integrity"><ShieldCheck size={13} /> DETERMINISTIC / SIMULATED</span></div>
          <div className="commander-grid">
            <section className="commander-summary-card"><div className="commander-card-kicker"><Sparkles size={13} /> COMMANDER SUMMARY / {model.analysisOrigin.toUpperCase()}</div><h3>{model.hypotheses[0]?.hypothesis.label ?? "Awaiting evidence correlation"}</h3><p>{model.commanderBrief ?? model.summary}</p><div className="commander-summary-footer"><ConfidenceBadge level={model.confidence} score={model.confidenceScore} /><span>{state?.evidence.length ?? 0} evidence records / {state?.hypotheses.length ?? 0} hypotheses</span></div></section>
            <section className="commander-action-card"><div className="commander-card-kicker"><Target size={13} /> OPERATOR ACTIONS</div><p>Move the investigation through review states only after inspecting the provenance and contradiction trail.</p><div className="commander-action-row"><button onClick={() => void updateReview("DETECTED")}>DETECTED</button><button onClick={() => void updateReview("CORRELATING")}>CORRELATING</button><button onClick={() => void updateReview("REVIEWED")}>REVIEWED</button></div><button className="commander-run-button" onClick={() => void runInvestigation()} disabled={runPending}><Play size={13} /> {runPending ? "RUNNING INVESTIGATION…" : "RUN NEW INVESTIGATION"}</button></section>
            <section className="commander-section commander-agents-section"><div className="commander-section-head"><div><div className="commander-card-kicker"><Database size={13} /> FOUR-DOMAIN FINDINGS</div><h3>Evidence collected across the mission</h3></div><span className="commander-section-note">SIMULATED EVIDENCE / SOURCE-LINKED CONTRACTS</span></div><div className="commander-agents-grid">{model.agents.map((agent) => <AgentCard key={agent.agentId} agent={agent} />)}</div></section>
            <section className="commander-section commander-hypotheses-section"><div className="commander-section-head"><div><div className="commander-card-kicker"><Sparkles size={13} /> BAYESIAN CORRELATION</div><h3>Competing hypotheses, explained</h3></div><span className="commander-section-note">NOT A CERTAINTY / MODEL-DEPENDENT OUTPUT</span></div><div className="commander-hypotheses">{model.hypotheses.map(({ hypothesis, confidence, supportCount, contradictionCount }, index) => <article className="commander-hypothesis" key={hypothesis.hypothesisId}><div className="commander-hypothesis-rank">{String(index + 1).padStart(2, "0")}</div><div className="commander-hypothesis-main"><div className="commander-hypothesis-title"><strong>{hypothesis.label}</strong><ConfidenceBadge level={confidence} score={hypothesis.posteriorProbability} /></div><div className="commander-hypothesis-bar"><span style={{ width: `${hypothesis.posteriorProbability * 100}%` }} /></div><p>{hypothesis.explanation}</p><small><CheckCircle2 size={11} /> {supportCount} supporting / <AlertTriangle size={11} /> {contradictionCount} contradicting evidence links</small></div></article>)}</div></section>
            <section className="commander-section commander-recommendations-section"><div className="commander-card-kicker"><Target size={13} /> RECOMMENDED INVESTIGATION STEPS</div><div className="commander-recommendations">{model.recommendations.map((recommendation, index) => <div key={recommendation}><span>0{index + 1}</span><p>{recommendation}</p></div>)}</div></section>
            <section className="commander-section commander-trail-section"><div className="commander-section-head"><div><div className="commander-card-kicker"><Clock3 size={13} /> COMPLETE REASONING TRAIL</div><h3>From telemetry to operator review</h3></div><span className="commander-section-note">{model.trail.length} EVENTS</span></div><div className="commander-trail">{model.trail.map((event) => <div className={`commander-trail-event commander-trail-event--${event.status}`} key={event.id}><span className="timeline-dot" /><div><strong>{event.label}</strong><small>{event.detail}</small><em>{event.timestamp} / {event.status.toUpperCase()}</em></div></div>)}</div></section>
          </div>
          <div className="commander-scope"><LockKeyhole size={14} /><span><strong>INTEGRITY BOUNDARY:</strong> {model.scopeNote}</span></div>
        </>
      )}
    </div>
  );
}
