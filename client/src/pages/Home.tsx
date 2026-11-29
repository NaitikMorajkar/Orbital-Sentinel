import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useInView, useMotionValueEvent, useScroll, useSpring, useTransform } from "framer-motion";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  Clock3,
  CircleDot,
  Crosshair,
  Database,
  Eye,
  Gauge,
  LockKeyhole,
  Orbit,
  Play,
  Radio,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Waves,
  Zap,
} from "lucide-react";
import { useSimulation } from "@/lib/simulation";
import MissionCommander from "@/components/MissionCommander";
import { SCENARIOS, type EvidenceRecord, type Hypothesis, type ScenarioId, type SimulationComparison, type SimulationInput } from "@shared/simulation";

const accent = "#d8ff53";
const cyan = "#8ff7ff";

const hypotheses = [
  {
    rank: "01",
    label: "RF chain degradation",
    score: 0.74,
    tag: "Most supported",
    copy: "Signal loss and phase drift appear together; the joint pattern is consistent with a degrading RF path.",
    color: "lime",
  },
  {
    rank: "02",
    label: "Ground link interference",
    score: 0.18,
    tag: "Plausible",
    copy: "The spectral signature could match interference, but the thermal evidence is weaker than expected.",
    color: "cyan",
  },
  {
    rank: "03",
    label: "Attitude-control transient",
    score: 0.08,
    tag: "Low support",
    copy: "A transient attitude shift is not ruled out, yet orbit and power signals remain within baseline.",
    color: "slate",
  },
];

const telemetry = [
  52, 55, 53, 57, 56, 54, 58, 56, 59, 55, 57, 53, 58, 56, 55, 54, 58, 55, 57, 56, 54, 57, 55, 58,
  56, 54, 55, 57, 56, 58, 55, 56, 54, 57, 55, 56, 53, 58, 52, 45, 40, 36, 42, 34, 31, 28, 32, 26, 29,
  24, 27, 23, 26, 22, 25, 21, 24, 20, 22,
];

function SectionLabel({ index, eyebrow, children }: { index: string; eyebrow: string; children: React.ReactNode }) {
  return (
    <div className="section-label">
      <span className="section-index">{index}</span>
      <span className="section-eyebrow">{eyebrow}</span>
      <span className="section-label-line" />
      <span className="section-label-copy">{children}</span>
    </div>
  );
}

function Reveal({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: 0.75, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function Sparkline({ active = false, values = telemetry }: { active?: boolean; values?: number[] }) {
  const normalized = values.length > 1 ? values : telemetry;
  const min = Math.min(...normalized);
  const max = Math.max(...normalized);
  const range = Math.max(max - min, 1);
  const points = normalized
    .map((value, index) => `${(index / (normalized.length - 1)) * 100},${92 - ((value - min) / range) * 62}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="sparkline" aria-label="Simulated RF signal sparkline">
      <defs>
        <linearGradient id="signal-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={active ? accent : cyan} stopOpacity="0.22" />
          <stop offset="100%" stopColor={active ? accent : cyan} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,100 ${points} 100,100`} fill="url(#signal-fill)" />
      <polyline points={points} fill="none" stroke={active ? accent : cyan} strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
      <line x1="0" x2="100" y1="35" y2="35" stroke="white" strokeOpacity="0.13" strokeDasharray="1.5 2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function OrbitViz({ incidentActive }: { incidentActive: boolean }) {
  return (
    <div className={`orbit-visual ${incidentActive ? "orbit-visual--alert" : ""}`} aria-label="Simulated satellite orbit visualization">
      <div className="orbit-noise orbit-noise--one" />
      <div className="orbit-noise orbit-noise--two" />
      <div className="orbit-ring orbit-ring--outer" />
      <div className="orbit-ring orbit-ring--mid" />
      <div className="orbit-ring orbit-ring--inner" />
      <div className="orbit-cross orbit-cross--h" />
      <div className="orbit-cross orbit-cross--v" />
      <div className="orbit-earth"><span /></div>
      <motion.div className="orbit-satellite" animate={{ rotate: 360 }} transition={{ duration: 18, repeat: Infinity, ease: "linear" }}>
        <span className="satellite-body"><span className="satellite-light" /></span>
        <span className="satellite-panel satellite-panel--left" />
        <span className="satellite-panel satellite-panel--right" />
      </motion.div>
      <div className="orbit-vector"><ArrowUpRight size={14} /></div>
      <div className="orbit-caption orbit-caption--top"><span className="dot dot--lime" />ORBIT 01 / LEO</div>
      <div className="orbit-caption orbit-caption--bottom">SIMULATION / LIVE REPLAY</div>
      {incidentActive && <motion.div className="orbit-alert-ring" initial={{ scale: 0.75, opacity: 0 }} animate={{ scale: 1.1, opacity: [0.2, 0.65, 0.2] }} transition={{ duration: 2, repeat: Infinity }} />}
    </div>
  );
}

function SignalBars({ value }: { value: number }) {
  return (
    <div className="signal-bars" aria-label={`${value} percent signal health`}>
      {[0, 1, 2, 3, 4, 5, 6].map((bar) => <span key={bar} className={bar < Math.round(value / 15) ? "is-on" : ""} />)}
    </div>
  );
}

function CinematicIntro() {
  const introRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [introProgress, setIntroProgress] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const frameRef = useRef<number | null>(null);
  const targetProgress = useRef(0);
  const progress = introProgress;
  const anomalyProgress = Math.max(0, Math.min(1, (progress - 0.48) / 0.22));
  const correlationProgress = Math.max(0, Math.min(1, (progress - 0.7) / 0.22));

  useEffect(() => {
    const update = () => {
      const section = introRef.current;
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const scrollable = Math.max(section.offsetHeight - window.innerHeight, 1);
      targetProgress.current = Math.max(0, Math.min(1, -rect.top / scrollable));
      if (frameRef.current === null) {
        frameRef.current = window.requestAnimationFrame(() => {
          const next = targetProgress.current;
          setIntroProgress(next);
          const video = videoRef.current;
          if (video && videoReady && Number.isFinite(video.duration)) {
            video.currentTime = next * video.duration;
          }
          frameRef.current = null;
        });
      }
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    };
  }, [videoReady]);

  const videoScale = 1 + progress * 0.065;
  const videoOpacity = 0.42 + Math.min(progress * 1.3, 0.58);
  const identityOpacity = Math.max(0, 1 - progress * 5.5);
  const anomalyOpacity = Math.min(1, anomalyProgress * 1.5);
  const correlationOpacity = Math.min(1, correlationProgress * 1.7);
  const introStatus = progress < 0.32 ? "ORBITAL ACQUISITION" : progress < 0.58 ? "SIGNAL ANOMALY" : progress < 0.82 ? "AGENT CORRELATION" : "MISSION HANDOFF";

  return (
    <section className="cinematic-intro" ref={introRef} aria-label="Orbital Sentinel cinematic introduction">
      <div className="cinematic-sticky">
        <video
          ref={videoRef}
          className="intro-video"
          src="/orbital-sentinel-intro.mp4"
          preload="auto"
          muted
          playsInline
          onLoadedMetadata={() => setVideoReady(true)}
          aria-label="Orbital Sentinel satellite animation"
        />
        <div className="intro-video-wash" style={{ opacity: videoOpacity }} />
        <div className="intro-vignette" />
        <div className="intro-grid" style={{ opacity: 0.16 + progress * 0.18 }} />
        <div className="intro-topline"><span><span className="status-pulse" /> ORBITAL SENTINEL / CINEMATIC INTRO</span><span>SCRUB MODE / {Math.round(progress * 100).toString().padStart(2, "0")} %</span></div>
        <div className="intro-identity" style={{ opacity: identityOpacity, transform: `translateY(${progress * -24}px)` }}>
          <div className="intro-kicker"><span className="chip-dot" /> DEEP-SPACE INVESTIGATION SYSTEM</div>
          <h2>ENTER<br /><span>ORBITAL SENTINEL</span></h2>
          <p>Simulation-first intelligence for the warning signs that do not arrive alone.</p>
        </div>
        <div className="intro-anomaly" style={{ opacity: anomalyOpacity, transform: `translateY(${(1 - anomalyProgress) * 18}px)` }}>
          <div className="intro-anomaly-line" />
          <div className="intro-anomaly-card"><TriangleAlert size={15} /><span>ANOMALY<br /><strong>DETECTED</strong></span></div>
        </div>
        <div className="intro-correlation" style={{ opacity: correlationOpacity, transform: `translateY(${(1 - correlationProgress) * 22}px)` }}>
          <div className="intro-agent intro-agent--signal"><Radio size={13} /><span>SIGNAL</span></div>
          <div className="intro-agent intro-agent--cyber"><LockKeyhole size={13} /><span>CYBER</span></div>
          <div className="intro-agent intro-agent--health"><Activity size={13} /><span>HEALTH</span></div>
          <div className="intro-agent intro-agent--orbit"><Orbit size={13} /><span>ORBIT</span></div>
          <div className="intro-correlation-core"><Sparkles size={17} /><span>AI<br /><strong>CORRELATION</strong></span></div>
          <div className="intro-correlation-title">MULTI-AGENT<br /><span>INVESTIGATION</span></div>
        </div>
        <div className="intro-footerline"><span>{introStatus}</span><div className="intro-timeline"><span className="intro-timeline-progress" style={{ width: `${progress * 100}%` }} /><i style={{ left: "34%" }} /><i style={{ left: "52%" }} /><i style={{ left: "76%" }} /></div><span>SCROLL TO HAND OFF</span></div>
        <div className="intro-scene-labels"><span className={progress < 0.3 ? "is-active" : ""}>01 / EARTH + SATELLITE</span><span className={progress >= 0.3 && progress < 0.58 ? "is-active" : ""}>02 / SIGNAL LOCK</span><span className={progress >= 0.58 && progress < 0.8 ? "is-active" : ""}>03 / ANOMALY DETECTED</span><span className={progress >= 0.8 ? "is-active" : ""}>04 / EVIDENCE CORRELATION</span></div>
        <div className="intro-handoff" style={{ opacity: Math.max(0, (progress - 0.84) * 6.25) }}><span>DETECT. CORRELATE. INVESTIGATE.</span><ArrowDownRight size={16} /></div>
      </div>
    </section>
  );
}

function SimulationControls({
  state,
  onStart,
  onControl,
  onReplay,
}: {
  state: ReturnType<typeof useSimulation>["state"];
  onStart: (input: { scenario: string; injectionTime: number; detectionThreshold: number }) => void;
  onControl: (action: "pause" | "resume" | "reset", speed?: number) => void;
  onReplay: () => void;
}) {
  const scenario = state?.scenario ?? "rf-interference";
  const injectionTime = state?.injectionTime ?? 18;
  const detectionThreshold = state?.detectionThreshold ?? 3;
  const isRunning = state?.status === "running";
  return (
    <div className="simulation-toolbar">
      <div className="simulation-toolbar-run"><span>ACTIVE RUN</span><strong>{state?.runId ?? "OS-PENDING"}</strong></div>
      <label><span>SCENARIO</span><select value={scenario} onChange={(event) => onStart({ scenario: event.target.value, injectionTime, detectionThreshold })}>{SCENARIOS.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
      <label><span>SPEED</span><select value={state?.speed ?? 1} onChange={(event) => onControl("resume", Number(event.target.value))}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
      <label><span>INJECT AT T+{injectionTime}s</span><input type="range" min="2" max="43" value={injectionTime} onChange={(event) => onStart({ scenario, injectionTime: Number(event.target.value), detectionThreshold })} /></label>
      <label><span>THRESHOLD {detectionThreshold.toFixed(1)}σ</span><input type="range" min="1.5" max="8" step="0.5" value={detectionThreshold} onChange={(event) => onStart({ scenario, injectionTime, detectionThreshold: Number(event.target.value) })} /></label>
      <div className="simulation-toolbar-actions">
        {isRunning ? <button onClick={() => onControl("pause")}>PAUSE</button> : <button onClick={() => onControl("resume")}>{state?.status === "completed" ? "RESTART" : "RESUME"}</button>}
        <button onClick={onReplay}>REPLAY SEED</button>
      </div>
    </div>
  );
}

function EvidenceConstellation({ evidence, hypotheses }: { evidence: EvidenceRecord[]; hypotheses: Hypothesis[] }) {
  const [selectedId, setSelectedId] = useState(evidence[0]?.evidenceId ?? "");
  const domains = (["signal", "cyber", "health", "orbit"] as const).map((agentId) => ({ agentId, item: evidence.find((record) => record.agentId === agentId) }));
  const selected = evidence.find((record) => record.evidenceId === selectedId) ?? evidence[0];
  const influenced = selected ? hypotheses.filter((hypothesis) => hypothesis.supportingEvidence.includes(selected.evidenceId) || hypothesis.contradictingEvidence.includes(selected.evidenceId)) : [];
  return (
    <div className="constellation-shell">
      <div className="constellation-visual" aria-label="Interactive simulated evidence constellation">
        {domains.map(({ agentId, item }) => <button key={agentId} className={`constellation-node constellation-node--${agentId} ${selected?.evidenceId === item?.evidenceId ? "is-selected" : ""}`} onClick={() => item && setSelectedId(item.evidenceId)}><span className="constellation-node-orbit" /><strong>{agentId.toUpperCase()}</strong><small>{item ? `${Math.round(item.reliability * 100)}% REL` : "PENDING"}</small></button>)}
        <div className="constellation-core"><Sparkles size={19} /><strong>EVIDENCE</strong><span>CORRELATION<br />ENGINE</span></div>
      </div>
      <div className="constellation-detail">
        <div className="constellation-detail-kicker"><CircleDot size={12} /> SELECTED EVIDENCE / {selected?.evidenceId ?? "NONE"}</div>
        {selected ? <><h3>{selected.agentId.toUpperCase()} / {selected.metric}</h3><p>{selected.observation}</p><div className="constellation-metrics"><span>OBSERVED <strong>{selected.observedValue.toFixed(2)}</strong></span><span>EXPECTED <strong>{selected.expectedValue.toFixed(2)}</strong></span><span>RELIABILITY <strong>{Math.round(selected.reliability * 100)}%</strong></span></div><small className="constellation-explanation">{selected.supportingExplanation}</small><div className="constellation-links"><span>INFLUENCES</span>{influenced.length ? influenced.map((hypothesis) => <b key={hypothesis.hypothesisId}>{hypothesis.hypothesisId}</b>) : <em>No hypothesis link yet</em>}</div></> : <p>Start a simulation to populate evidence from the four deterministic agents.</p>}
      </div>
    </div>
  );
}

function ComparisonPanel({ state, comparison, onCompare }: { state: ReturnType<typeof useSimulation>["state"]; comparison: SimulationComparison | null; onCompare: (left: SimulationInput, right: SimulationInput) => void }) {
  const [alternate, setAlternate] = useState<ScenarioId>("multiple");
  if (!state) return null;
  return (
    <div className="comparison-panel">
      <div className="comparison-heading"><div><span className="correlation-kicker"><Zap size={13} /> WHAT-IF LAB</span><h3>Compare deterministic runs</h3></div><span className="comparison-note">NO CLAIMS UNTIL A RUN IS GENERATED</span></div>
      <div className="comparison-controls"><span>BASELINE <strong>{state.runId}</strong></span><select value={alternate} onChange={(event) => setAlternate(event.target.value as ScenarioId)}>{SCENARIOS.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select><button onClick={() => onCompare({ scenario: state.scenario, seed: state.seed, injectionTime: state.injectionTime, detectionThreshold: state.detectionThreshold }, { scenario: alternate, seed: state.seed + 1, injectionTime: state.injectionTime, detectionThreshold: state.detectionThreshold })}>RUN COMPARISON</button></div>
      {comparison && <div className="comparison-result"><div><span>RUN A / {comparison.left.runId}</span><strong>{comparison.left.anomalyCount} anomalies / {comparison.left.evidenceCount} evidence</strong><small>{comparison.left.hypotheses[0]?.label}</small></div><div className="comparison-delta"><span>DELTA</span><strong>{comparison.differences.anomalyDelta > 0 ? "+" : ""}{comparison.differences.anomalyDelta} EVENTS</strong><small>{comparison.differences.leadingHypothesisChanged ? "LEADING HYPOTHESIS CHANGED" : "LEADING HYPOTHESIS HELD"}</small></div><div><span>RUN B / {comparison.right.runId}</span><strong>{comparison.right.anomalyCount} anomalies / {comparison.right.evidenceCount} evidence</strong><small>{comparison.right.hypotheses[0]?.label}</small></div></div>}
    </div>
  );
}

function CommandCentre({ state, comparison, onCompare, onControl, onReplay, onReview, onClose }: { state: ReturnType<typeof useSimulation>["state"]; comparison: SimulationComparison | null; onCompare: (left: SimulationInput, right: SimulationInput) => void; onControl: (action: "pause" | "resume" | "reset", speed?: number) => void; onReplay: () => void; onReview: (status: "DETECTED" | "CORRELATING" | "REVIEWED") => void; onClose: () => void }) {
  if (!state) return null;
  return (
    <div className="command-centre" role="dialog" aria-modal="true" aria-label="Orbital Sentinel command centre">
      <div className="command-centre-head"><div><span className="scope-kicker">ORBITAL SENTINEL / COMMAND CENTRE</span><h2>Mission intelligence <span>overview.</span></h2><small>Synthetic digital twin / deterministic investigation state</small></div><button className="replay-button" onClick={onClose}>EXIT COMMAND CENTRE</button></div>
      <div className="command-centre-grid"><div className="command-mission-card"><div className="console-header"><span><CircleDot size={13} /> {state.runId}</span><span className="console-state"><span className="status-pulse" /> {state.status.toUpperCase()}</span></div><div className="command-mission-body"><OrbitViz incidentActive={state.anomalyEvents.length > 0} /><div className="command-metrics"><span><small>SCENARIO</small><strong>{state.scenarioLabel}</strong></span><span><small>SEED</small><strong>{state.seed}</strong></span><span><small>PROGRESS</small><strong>{Math.round(state.progress * 100)}%</strong></span><span><small>ANOMALIES</small><strong>{state.anomalyEvents.length}</strong></span></div></div><SimulationControls state={state} onStart={() => undefined} onControl={onControl} onReplay={onReplay} /></div><div className="command-telemetry-card"><div className="command-card-kicker"><Radio size={13} /> LIVE SIMULATED TELEMETRY</div><Sparkline active values={state.telemetry.map((point) => point.signalStrength)} /><div className="command-telemetry-values"><span>RF <strong>{state.latestTelemetry.signalStrength.toFixed(1)} dBm</strong></span><span>TEMP <strong>{state.latestTelemetry.temperature.toFixed(1)} °C</strong></span><span>LOSS <strong>{state.latestTelemetry.packetLoss.toFixed(1)}%</strong></span></div></div><div className="command-evidence-card"><div className="command-card-kicker"><Database size={13} /> EVIDENCE DOMAINS</div><EvidenceConstellation evidence={state.evidence} hypotheses={state.hypotheses} /></div><div className="command-hypothesis-card"><div className="command-card-kicker"><Sparkles size={13} /> RANKED HYPOTHESES</div>{state.hypotheses.map((hypothesis, index) => <div className="command-hypothesis" key={hypothesis.hypothesisId}><span>0{index + 1}</span><div><strong>{hypothesis.label}</strong><small>{hypothesis.explanation}</small></div><b>{Math.round(hypothesis.posteriorProbability * 100)}%</b></div>)}</div><div className="command-timeline-card"><div className="timeline-heading"><span className="command-card-kicker"><Clock3 size={13} /> INVESTIGATION TIMELINE</span><div className="timeline-actions"><button onClick={() => onReview("DETECTED")}>DETECTED</button><button onClick={() => onReview("CORRELATING")}>CORRELATING</button><button onClick={() => onReview("REVIEWED")}>REVIEWED</button></div></div><div className="timeline-track">{state.timeline.map((event) => <div className={`timeline-event timeline-event--${event.status}`} key={event.id}><span className="timeline-dot" /><div><strong>{event.label}</strong><small>{event.detail}</small></div></div>)}</div></div><div className="command-comparison-card"><ComparisonPanel state={state} comparison={comparison} onCompare={onCompare} /><div className="report-actions"><a href="/api/simulation/report?format=json" download>DOWNLOAD JSON</a><a href="/api/simulation/report?format=pdf" download>DOWNLOAD PDF</a></div></div></div>
    </div>
  );
}

export default function Home() {
  const [activeStep, setActiveStep] = useState(0);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replaySeed, setReplaySeed] = useState(0);
  const [commandMode, setCommandMode] = useState(false);
  const simulation = useSimulation();
  const sim = simulation.state;
  const currentTelemetry = sim?.latestTelemetry;
  const liveHypotheses = sim?.hypotheses.map((hypothesis, index) => ({ rank: `0${index + 1}`, label: hypothesis.label, score: hypothesis.posteriorProbability, tag: index === 0 ? "Most supported" : index === 1 ? "Plausible" : "Low support", copy: hypothesis.explanation, color: index === 0 ? "lime" : index === 1 ? "cyan" : "slate" })) ?? hypotheses;
  const signalValues = sim?.telemetry.map((point) => point.signalStrength) ?? telemetry;
  const evidenceRows = sim?.evidence.slice(-3).map((evidence, index) => ({
    icon: index === 0 ? Waves : index === 1 ? Activity : Gauge,
    label: evidence.metric,
    value: evidence.observedValue.toFixed(2),
    detail: evidence.observation,
    tint: index === 0 ? "lime" : index === 1 ? "cyan" : "slate",
    arrow: evidence.observedValue < evidence.expectedValue ? "↓" : "↑",
    id: evidence.evidenceId,
  })) ?? [
    { icon: Waves, label: "RF amplitude", value: "−84.7 dBm", detail: "16.5 dB below baseline", tint: "lime", arrow: "↓", id: "E-01" },
    { icon: Activity, label: "Phase stability", value: "0.62 rad", detail: "drift outside expected band", tint: "cyan", arrow: "↑", id: "E-02" },
    { icon: Gauge, label: "Thermal bus", value: "21.9 °C", detail: "within nominal range", tint: "slate", arrow: "—", id: "E-03" },
  ];
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 110, damping: 28, mass: 0.2 });
  const progressWidth = useTransform(smoothProgress, [0, 1], ["0%", "100%"]);
  const [livePulse, setLivePulse] = useState(0);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    const next = latest < 0.25 ? 0 : latest < 0.42 ? 1 : latest < 0.6 ? 2 : latest < 0.78 ? 3 : 4;
    setActiveStep(next);
  });

  useEffect(() => {
    const timer = window.setInterval(() => setLivePulse((pulse) => (pulse + 1) % 100), 1100);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-step]"));
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActiveStep(Number((visible.target as HTMLElement).dataset.step || 0));
    }, { rootMargin: "-28% 0px -48% 0px", threshold: [0.1, 0.35, 0.7] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  const resetReplay = async () => {
    setIsReplaying(true);
    setReplaySeed((seed) => seed + 1);
    setActiveStep(0);
    await simulation.replay();
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => setIsReplaying(false), 900);
  };

  const dateStamp = useMemo(() => sim?.runId ? `${sim.runId}${replaySeed ? ` / REPLAY ${replaySeed}` : ""}` : "RUN INITIALIZING", [replaySeed, sim?.runId]);

  return (
    <div className="sentinel-app">
      <motion.div className="scroll-progress" style={{ width: progressWidth }} />
      <div className="grain" />
      <header className="topbar">
        <a href="#dashboard" className="brand-mark" aria-label="Orbital Sentinel dashboard">
          <span className="brand-glyph"><span /><span /><span /></span>
          <span className="brand-name">ORBITAL <strong>SENTINEL</strong></span>
        </a>
        <div className="topbar-meta">
          <span className="topbar-status"><span className="status-pulse" /> {sim ? `SIMULATION ${sim.status.toUpperCase()}` : "SIMULATION CONNECTING"}</span>
          <span className="topbar-divider" />
          <span className="topbar-run">{dateStamp}</span>
        </div>
        <div className="topbar-actions"><a className="replay-button explorer-toggle" href="/explorer"><span>SATELLITE EXPLORER</span></a><button className="replay-button command-toggle" onClick={() => setCommandMode(true)}><BarChart3 size={13} /><span>COMMAND CENTRE</span></button><button className="replay-button" onClick={resetReplay} disabled={isReplaying}><RotateCcw size={13} className={isReplaying ? "spin" : ""} /><span>{isReplaying ? "RESETTING" : "REPLAY INCIDENT"}</span></button></div>
      </header>

      <aside className="story-rail" aria-label="Incident replay progress">
        <span className="story-rail-title">INCIDENT REPLAY</span>
        {[
          ["01", "Baseline"], ["02", "Deviation"], ["03", "Evidence"], ["04", "Reasoning"], ["05", "Outcome"],
        ].map(([index, label], indexNumber) => (
          <a key={index} href={`#step-${indexNumber}`} className={activeStep === indexNumber ? "is-active" : ""}>
            <span>{index}</span><em>{label}</em>
          </a>
        ))}
      </aside>

      {commandMode && <MissionCommander state={sim} loading={simulation.loading} error={simulation.error} onRun={() => simulation.start({ scenario: sim?.scenario ?? "rf-interference" })} onReview={(status) => simulation.review(status)} onClose={() => setCommandMode(false)} />}

      <CinematicIntro />

      <main id="dashboard">
        <section className="hero-section" ref={heroRef} data-step="0">
          <div className="hero-grid" />
          <div className="hero-copy">
            <Reveal>
              <div className="eyebrow-chip"><span className="chip-dot" /> POST-SELECTION EXECUTION PLAN / 2026</div>
            </Reveal>
            <Reveal delay={0.08}>
              <h1>One satellite.<br /><span>Multiple warning signs.</span><br />One explainable investigation.</h1>
            </Reveal>
            <Reveal delay={0.16}>
              <p className="hero-dek">ORBITAL SENTINEL is a simulation-first, multi-agent investigation system for cyber-physical anomalies in space infrastructure.</p>
            </Reveal>
            <Reveal delay={0.24}>
              <div className="hero-actions">
                <a href="#step-0" className="primary-button">ENTER SIMULATION <ArrowDownRight size={15} /></a>
                <span className="hero-note"><span className="dot dot--cyan" />Synthetic data / deterministic replay</span>
              </div>
            </Reveal>
          </div>
          <div className="hero-visual-wrap">
            <OrbitViz incidentActive={activeStep > 0} />
            <div className="hero-orbit-meta hero-orbit-meta--left"><span>LATENCY</span><strong>04.2 ms</strong></div>
            <div className="hero-orbit-meta hero-orbit-meta--right"><span>NODE HEALTH</span><strong className="lime-text">NOMINAL</strong></div>
          </div>
          <div className="hero-foot"><span>SCROLL TO TRACE THE INCIDENT</span><ChevronDown size={15} /><span className="hero-foot-line" /></div>
        </section>

        <section className="story-section story-section--baseline" id="step-0" data-step="0">
          <div className="story-inner split-layout">
            <div className="story-intro">
              <SectionLabel index="01" eyebrow="Baseline state">Before the warning</SectionLabel>
              <Reveal><h2>First, establish<br /><span>normal.</span></h2></Reveal>
              <Reveal delay={0.08}><p>A digital twin keeps the scenario reproducible. Every signal is synthetic, bounded, and observed against an expected operating baseline.</p></Reveal>
              <Reveal delay={0.16}><div className="micro-proof"><ShieldCheck size={16} /><span>BASELINE LOCKED <strong>10:42:16 UTC</strong></span></div></Reveal>
            </div>
            <Reveal className="baseline-console" delay={0.1}>
              <div className="console-header"><span><CircleDot size={13} /> DIGITAL TWIN / SAT-01</span><span className="console-state"><span className="status-pulse" /> {sim?.scenarioLabel?.toUpperCase() ?? "NOMINAL"}</span></div>
              <SimulationControls state={sim} onStart={(input) => void simulation.start({ ...input, scenario: input.scenario as ScenarioId })} onControl={(action, speed) => void simulation.control(action, speed)} onReplay={() => void resetReplay()} />
              <div className="console-body">
                <div className="console-satellite"><OrbitViz incidentActive={false} /></div>
                <div className="console-stats">
                  <div className="stat-row"><span>ORBITAL VELOCITY</span><strong>{(currentTelemetry?.orbitalVelocity ?? 7.66).toFixed(3)} <small>km/s</small></strong><span className="stat-arrow neutral">LIVE</span></div>
                  <div className="stat-row"><span>BUS TEMPERATURE</span><strong>{(currentTelemetry?.temperature ?? 21.4).toFixed(1)} <small>°C</small></strong><span className="stat-arrow neutral">LIVE</span></div>
                  <div className="stat-row"><span>RF POWER / S-BAND</span><strong>{(currentTelemetry?.signalStrength ?? -68.2).toFixed(1)} <small>dBm</small></strong><span className="stat-arrow up"><ArrowUpRight size={12} /> LIVE</span></div>
                  <div className="stat-row"><span>PACKET LOSS</span><strong>{(currentTelemetry?.packetLoss ?? 0.3).toFixed(1)} <small>%</small></strong><span className="stat-arrow neutral">LIVE</span></div>
                </div>
              </div>
              <div className="console-footer"><span>SIMULATION CLOCK</span><strong>{String(sim?.currentTick ?? 0).padStart(2, "0")}s</strong><span className="footer-separator" /><span>REPEATABLE SEED</span><strong>{sim?.seed ?? "PENDING"}</strong></div>
            </Reveal>
          </div>
        </section>

        <section className="story-section story-section--deviation" id="step-1" data-step="1">
          <div className="story-inner">
            <div className="centered-intro">
              <SectionLabel index="02" eyebrow="Injected anomaly">A deviation appears</SectionLabel>
              <Reveal><h2>Then, the signal<br /><span>breaks pattern.</span></h2></Reveal>
              <Reveal delay={0.08}><p>At 10:42:31 UTC, a controlled RF degradation pattern enters the stream. The Signal Agent flags the departure from baseline.</p></Reveal>
            </div>
            <Reveal className="telemetry-stage" delay={0.14}>
              <div className="telemetry-topline"><span><Radio size={15} /> RF TELEMETRY / S-BAND DOWNLINK</span><span className="telemetry-live"><span className="status-pulse" /> STREAMING SIMULATED DATA</span></div>
              <div className="telemetry-chart-wrap">
                <div className="chart-y-labels"><span>−42</span><span>−56</span><span>−70</span><span>−84 dBm</span></div>
                <div className="chart-surface"><div className="baseline-line" /><Sparkline active values={signalValues} /><div className="chart-event"><span className="chart-event-line" /><span className="chart-event-label">ANOMALY INJECTED<br /><strong>{sim?.anomalyEvents[0]?.timestamp ? new Date(sim.anomalyEvents[0].timestamp).toISOString().slice(11, 19) : "PENDING"} UTC</strong></span></div><div className="chart-axis"><span>00:00</span><span>00:15</span><span>00:30</span><span>00:45</span></div></div>
              </div>
              <div className="telemetry-bottom"><div><span className="telemetry-kicker">EXPECTED BASELINE</span><strong>−68.2 <small>dBm</small></strong></div><div className="telemetry-divider" /><div><span className="telemetry-kicker">OBSERVED DEVIATION</span><strong className="lime-text">{(currentTelemetry?.signalStrength ?? -84.7).toFixed(1)} <small>dBm</small></strong></div><div className="telemetry-bottom-note"><TriangleAlert size={16} /><span>{sim?.scenarioLabel?.toUpperCase() ?? "RF DEGRADATION PATTERN"}<br /><strong>{sim?.anomalyEvents.length ?? 0} EVENTS DETECTED</strong></span></div></div>
            </Reveal>
          </div>
        </section>

        <section className="story-section story-section--evidence" id="step-2" data-step="2">
          <div className="story-inner split-layout split-layout--evidence">
            <div className="story-intro">
              <SectionLabel index="03" eyebrow="Evidence collection">Make the alert legible</SectionLabel>
              <Reveal><h2>Signals alone<br /><span>aren't answers.</span></h2></Reveal>
              <Reveal delay={0.08}><p>The Signal Agent turns the raw deviation into structured evidence. Each observation is recorded so the next agent can inspect it—not just react to it.</p></Reveal>
              <Reveal delay={0.16}><div className="agent-status"><div className="agent-status-icon"><ScanLine size={20} /></div><div><span>SIGNAL AGENT</span><strong>INVESTIGATING</strong></div><span className="agent-status-live"><span className="status-pulse" /> LIVE</span></div></Reveal>
            </div>
            <div className="evidence-stack">
              {evidenceRows.map(({ icon: Icon, label, value, detail, tint, arrow, id }, index) => (
                <Reveal key={id} delay={0.08 * index}>
                  <div className={`evidence-card evidence-card--${tint}`}>
                    <div className="evidence-card-icon"><Icon size={18} /></div><div className="evidence-card-copy"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><div className="evidence-card-mark">{arrow}</div><div className="evidence-card-id">{id}</div>
                  </div>
                </Reveal>
              ))}
              <Reveal delay={0.28}><div className="evidence-connector"><span /><span /><span /><span /><span /></div></Reveal>
              <Reveal delay={0.34}><div className="evidence-summary"><div className="summary-icon"><Database size={17} /></div><div><span>COLLECTED EVIDENCE</span><strong>{sim?.evidence.length ?? 3} observations passed to correlation</strong></div><ArrowUpRight size={17} /></div></Reveal>
            </div>
          </div>
        </section>

        <section className="constellation-section" id="evidence-constellation" aria-label="Evidence constellation and what-if comparison">
          <div className="constellation-inner">
            <div className="centered-intro centered-intro--wide"><SectionLabel index="03B" eyebrow="Multi-agent evidence">Follow the evidence</SectionLabel><Reveal><h2>Four domains.<br /><span>One explainable chain.</span></h2></Reveal><Reveal delay={0.08}><p>Each node below is backed by the active simulation run. Select a domain to inspect its observed value, expected baseline, reliability and linked hypotheses.</p></Reveal></div>
            <Reveal delay={0.14}><EvidenceConstellation evidence={sim?.evidence ?? []} hypotheses={sim?.hypotheses ?? []} /></Reveal>
            <Reveal delay={0.2}><ComparisonPanel state={sim} comparison={simulation.comparison} onCompare={(left, right) => void simulation.compare(left, right)} /></Reveal>
          </div>
        </section>

        <section className="story-section story-section--reasoning" id="step-3" data-step="3">
          <div className="story-inner">
            <div className="centered-intro centered-intro--wide">
              <SectionLabel index="04" eyebrow="Evidence correlation">Rank, don't declare</SectionLabel>
              <Reveal><h2>Bayesian reasoning<br /><span>keeps uncertainty visible.</span></h2></Reveal>
              <Reveal delay={0.08}><p>The correlation engine weighs competing explanations against the evidence it actually received. A ranking is useful; certainty would be a claim the prototype has not earned.</p></Reveal>
            </div>
            <Reveal className="correlation-panel" delay={0.16}>
              <div className="correlation-header"><div><span className="correlation-kicker"><Sparkles size={13} /> EVIDENCE CORRELATION ENGINE</span><h3>Posterior hypothesis ranking</h3></div><div className="correlation-badge"><span>MODEL</span><strong>OS-BAYES / v0.3</strong></div></div>
              <div className="hypothesis-list">
                {liveHypotheses.map((hypothesis) => (
                  <div className={`hypothesis-row hypothesis-row--${hypothesis.color}`} key={hypothesis.rank}>
                    <div className="hypothesis-rank">{hypothesis.rank}</div><div className="hypothesis-name"><strong>{hypothesis.label}</strong><span>{hypothesis.tag}</span></div><div className="hypothesis-bar"><span style={{ width: `${hypothesis.score * 100}%` }} /></div><div className="hypothesis-score">{Math.round(hypothesis.score * 100)}<small>%</small></div><div className="hypothesis-info"><Eye size={14} /> <span>{hypothesis.copy}</span></div>
                  </div>
                ))}
              </div>
              <div className="correlation-footer"><span><LockKeyhole size={13} /> Ranking changes when evidence changes</span><span>NOT A CERTAINTY / MODEL-DEPENDENT OUTPUT</span></div>
            </Reveal>
            <Reveal className="investigation-timeline" delay={0.22}>
              <div className="timeline-heading"><span className="correlation-kicker"><Clock3 size={13} /> INVESTIGATION TIMELINE</span><div className="timeline-actions"><button onClick={() => void simulation.review("DETECTED")}>DETECTED</button><button onClick={() => void simulation.review("CORRELATING")}>CORRELATING</button><button onClick={() => void simulation.review("REVIEWED")}>REVIEWED</button></div></div>
              <div className="timeline-track">{(sim?.timeline ?? []).map((event) => <div className={`timeline-event timeline-event--${event.status}`} key={event.id}><span className="timeline-dot" /><div><strong>{event.label}</strong><small>{event.detail}</small></div></div>)}</div>
            </Reveal>
          </div>
        </section>

        <section className="story-section story-section--outcome" id="step-4" data-step="4">
          <div className="story-inner split-layout split-layout--outcome">
            <div className="story-intro">
              <SectionLabel index="05" eyebrow="Operator outcome">An answer with edges</SectionLabel>
              <Reveal><h2>One clear next<br /><span>investigation state.</span></h2></Reveal>
              <Reveal delay={0.08}><p>The operator sees the alert, the evidence behind it, and the explanation currently best supported by the model. The workflow ends with a reviewable state—not a dramatic false promise.</p></Reveal>
              <Reveal delay={0.16}><div className="outcome-actions"><button className="primary-button" onClick={resetReplay}><RotateCcw size={15} /> REPLAY SCENARIO</button><a href="#scope" className="text-button">SEE IMPLEMENTATION BOUNDARY <ArrowDownRight size={14} /></a></div></Reveal>
            </div>
            <Reveal className="outcome-console" delay={0.12}>
              <div className="outcome-console-top"><div className="outcome-state-icon"><Check size={18} /></div><div><span>INVESTIGATION STATUS</span><strong>{sim?.investigationStatus ?? "DETECTED"}</strong></div><span className="outcome-stamp">{currentTelemetry?.timestamp ? new Date(currentTelemetry.timestamp).toISOString().slice(11, 19) : "PENDING"} UTC</span></div>
              <div className="outcome-console-main"><div className="outcome-main-label">CURRENT LEADING HYPOTHESIS</div><h3>{liveHypotheses[0]?.label ?? "Awaiting correlation"}</h3><p>“{liveHypotheses[0]?.copy ?? "The correlation engine is waiting for simulation evidence."}”</p><div className="outcome-confidence"><span>MODEL SUPPORT</span><strong>{Math.round((liveHypotheses[0]?.score ?? 0) * 100)}%</strong><div className="confidence-track"><span style={{ width: `${(liveHypotheses[0]?.score ?? 0) * 100}%` }} /></div></div></div>
              <div className="outcome-console-bottom"><span><CircleDot size={12} /> {sim?.evidence.length ?? 0} EVIDENCE ITEMS</span><span><Crosshair size={12} /> {liveHypotheses.length} HYPOTHESES RANKED</span><span><ShieldCheck size={12} /> REPEATABLE</span></div>
              <div className="report-actions"><a href="/api/simulation/report?format=json" download>DOWNLOAD JSON REPORT</a><a href="/api/simulation/report?format=pdf" download>DOWNLOAD PDF REPORT</a></div>
            </Reveal>
          </div>
        </section>

        <section className="scope-section" id="scope">
          <div className="scope-inner">
            <Reveal><div className="scope-heading"><div><span className="scope-kicker">HONESTY IS A FEATURE</span><h2>What is real in this demo<br /><span>and what comes next.</span></h2></div><p>The strongest prototype is the one that makes its edges visible. ORBITAL SENTINEL is built to demonstrate a reliable, explainable path—not to claim operational satellite protection.</p></div></Reveal>
            <div className="capability-table">
              <div className="capability-table-head"><span>CAPABILITY</span><span>STATUS</span><span>WHAT IT MEANS HERE</span></div>
              {[
                ["Digital Twin Simulation Engine", "IMPLEMENTED", "Representative constellation model running continuously."],
                ["Signal Agent Prototype", "IMPLEMENTED", "Detects RF anomalies in simulated telemetry streams."],
                ["Evidence Correlation Engine", "IMPLEMENTED", "Ranks competing hypotheses using Bayesian scoring."],
                ["Cyber / Health / Orbit Agents", "IMPLEMENTED", "Narrow deterministic agents evaluate simulated inputs through shared evidence contracts."],
                ["Real-time telemetry integration", "PROPOSED", "Consider only after the simulation-first workflow is stable and safe."],
              ].map(([name, status, copy], index) => (
                <Reveal key={name} delay={index * 0.04}><div className="capability-row"><div className="capability-name"><span className={status === "IMPLEMENTED" ? "implemented-dot" : "proposed-dot"} />{name}</div><div className={`capability-status capability-status--${status.toLowerCase()}`}>{status === "IMPLEMENTED" ? <Check size={12} /> : <Sparkles size={12} />}{status}</div><div className="capability-copy">{copy}</div></div></Reveal>
              ))}
            </div>
            <div className="scope-footer"><span className="scope-footer-mark"><span /><span /><span /></span><span>ORBITAL SENTINEL / SIMULATION-FIRST INVESTIGATION SYSTEM</span><span className="scope-footer-right">TRACK: AI & EMERGING TECHNOLOGIES / INDIVIDUAL PARTICIPANT</span></div>
          </div>
        </section>
      </main>

      <footer className="site-footer"><span>ONE SATELLITE. MULTIPLE WARNING SIGNS. ONE EXPLAINABLE INVESTIGATION.</span><span>© 2026 ORBITAL SENTINEL</span></footer>
    </div>
  );
}
