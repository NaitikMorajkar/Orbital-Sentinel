import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Database, Search, ShieldCheck, X } from "lucide-react";
import { Link } from "wouter";
import SatelliteTwin from "@/components/SatelliteTwin";
import { useOrbitalData } from "@/lib/orbital";
import { SATELLITE_CATEGORIES, SATELLITES, filterSatellites } from "@shared/satellites";

const OPERATORS = ["all", "NASA", "ESA", "USGS", "European Commission", "Roscosmos"];

export default function SatelliteExplorer() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [operator, setOperator] = useState("all");
  const [selectedSlug, setSelectedSlug] = useState(SATELLITES[0].slug);
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
  const results = useMemo(() => filterSatellites({ query, category, operator }), [query, category, operator]);
  const selected = results.find((satellite) => satellite.slug === selectedSlug) ?? results[0] ?? null;
  const orbitalState = useOrbitalData(selected?.noradId ?? "");
  const compareSatellites = compareSlugs.map((slug) => SATELLITES.find((satellite) => satellite.slug === slug)).filter(Boolean);

  useEffect(() => {
    if (results.length > 0 && !results.some((satellite) => satellite.slug === selectedSlug)) setSelectedSlug(results[0].slug);
  }, [results, selectedSlug]);

  const toggleCompare = (slug: string) => {
    setCompareSlugs((current) => current.includes(slug) ? current.filter((item) => item !== slug) : current.length < 2 ? [...current, slug] : [current[1], slug]);
  };

  return (
    <div className="explorer-page">
      <header className="explorer-nav"><Link href="/" className="brand-mark"><span className="brand-glyph"><span /><span /><span /></span><span className="brand-name">ORBITAL <strong>SENTINEL</strong></span></Link><div className="explorer-nav-meta"><span className="status-pulse" /> CURATED PUBLIC METADATA / NO LIVE TRACKING</div><Link href="/" className="replay-button">RETURN TO INTRO</Link></header>
      <main className="explorer-main">
        <section className="explorer-hero"><div><span className="scope-kicker">SATELLITE INTELLIGENCE EXPLORER</span><h1>Know the mission<br /><span>before the warning.</span></h1><p>Search and compare source-labelled spacecraft profiles, then connect a selected mission to the same deterministic investigation engine used by Orbital Sentinel.</p></div><div className="explorer-proof"><ShieldCheck size={18} /><span>PUBLIC METADATA<br /><strong>VERIFIED SOURCES / UPDATED 2026-11-24</strong></span></div></section>
        <section className="explorer-workspace"><div className="explorer-catalogue"><div className="explorer-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, NORAD ID, category or operator" aria-label="Search satellite catalogue" />{query && <button className="search-clear" type="button" onClick={() => setQuery("")} aria-label="Clear search">CLEAR</button>}</div><div className="explorer-filters"><label><span>MISSION TYPE</span><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by mission type"><option value="all">All categories</option>{SATELLITE_CATEGORIES.map((item) => <option value={item} key={item}>{item}</option>)}</select></label><label><span>OPERATOR</span><select value={operator} onChange={(event) => setOperator(event.target.value)} aria-label="Filter by operator">{OPERATORS.map((item) => <option value={item} key={item}>{item === "all" ? "All operators" : item}</option>)}</select></label></div><div className="catalogue-count"><span>{results.length} OF {SATELLITES.length} CURATED PROFILES</span><span>SPECIFICATIONS ARE NOT LIVE STATUS</span></div><div className="satellite-list">{results.map((satellite) => <div key={satellite.slug} className={`satellite-list-item ${selected?.slug === satellite.slug ? "is-selected" : ""}`}><button className="satellite-select" onClick={() => setSelectedSlug(satellite.slug)} aria-label={`Select ${satellite.name}`}><span className="satellite-list-index">{String(SATELLITES.indexOf(satellite) + 1).padStart(2, "0")}</span><span><strong>{satellite.name}</strong><small>{satellite.category} / {satellite.operator}</small></span><span className="satellite-list-id">NORAD {satellite.noradId}</span><ArrowRight size={14} /></button><button className={`compare-toggle ${compareSlugs.includes(satellite.slug) ? "is-active" : ""}`} onClick={() => toggleCompare(satellite.slug)} aria-label={`${compareSlugs.includes(satellite.slug) ? "Remove" : "Add"} ${satellite.name} from comparison`} title="Compare satellite">{compareSlugs.includes(satellite.slug) ? <Check size={12} /> : <span>+</span>}</button></div>)}{results.length === 0 && <div className="explorer-empty"><Database size={17} /> No curated profile matches that search.</div>}</div></div><div className="explorer-preview">{selected ? <><SatelliteTwin satellite={selected} orbitalState={orbitalState} /><div className="preview-footer"><div><span>SELECTED MISSION</span><strong>{selected.name}</strong><small>{selected.orbitClass} / {selected.altitudeKm} km / {selected.inclinationDeg}</small></div><Link href={`/explorer/${selected.slug}`} className="primary-button">OPEN PROFILE <ArrowRight size={15} /></Link></div></> : <div className="explorer-no-selection"><Search size={24} /><strong>NO MATCHING MISSION</strong><p>Try a satellite name, NORAD catalog ID, mission category or operator.</p><button className="primary-button" onClick={() => { setQuery(""); setCategory("all"); setOperator("all"); }}>CLEAR FILTERS <ArrowRight size={14} /></button></div>}</div></section>
        {compareSatellites.length > 0 && <section className="satellite-comparison"><div className="comparison-heading"><div><span className="correlation-kicker"><Database size={13} /> MISSION COMPARISON</span><h3>Compare public specifications</h3></div><button className="comparison-clear" onClick={() => setCompareSlugs([])}><X size={13} /> CLEAR</button></div><div className="comparison-grid"><div className="comparison-labels"><span>MISSION</span><span>MISSION TYPE</span><span>OPERATOR / COUNTRY</span><span>NORAD ID</span><span>ORBIT</span><span>ALTITUDE</span><span>INCLINATION</span></div>{compareSatellites.map((satellite) => <div className="comparison-satellite" key={satellite!.slug}><strong>{satellite!.name}</strong><span>{satellite!.category}</span><span>{satellite!.operator}<br />{satellite!.country}</span><span>{satellite!.noradId}</span><span>{satellite!.orbitClass}</span><span>{satellite!.altitudeKm} km</span><span>{satellite!.inclinationDeg}</span><Link href={`/explorer/${satellite!.slug}`} className="text-button">OPEN PROFILE <ArrowRight size={12} /></Link></div>)}</div></section>}
        <section className="explorer-disclaimer"><span>DATA PROVENANCE</span><p>Identity and mission facts are curated from the linked public sources in each profile. Orbital Sentinel does not connect to spacecraft telemetry or claim operational health monitoring.</p></section>
      </main>
    </div>
  );
}
