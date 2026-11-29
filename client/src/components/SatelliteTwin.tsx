import { useEffect, useRef, useState } from "react";
import { Pause, Play, RefreshCw, Rotate3D, ZoomIn, ZoomOut } from "lucide-react";
import * as THREE from "three";
import type { SatelliteRecord } from "@shared/satellites";
import type { ClientOrbitalState } from "@/lib/orbital";

type CameraState = {
  yaw: number;
  pitch: number;
  distance: number;
};

type PointerState = {
  active: boolean;
  pointerId: number | null;
  x: number;
  y: number;
};

const INITIAL_CAMERA: CameraState = { yaw: -0.72, pitch: 0.18, distance: 5.35 };
const EARTH_RADIUS = 1.36;

function hasOrbitalPosition(state?: ClientOrbitalState) {
  return Boolean(state?.data?.position && (state.status === "available" || state.status === "stale"));
}

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function makeEarthTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.CanvasTexture(canvas);

  const ocean = context.createLinearGradient(0, 0, 0, canvas.height);
  ocean.addColorStop(0, "#0b2b3b");
  ocean.addColorStop(0.48, "#123f50");
  ocean.addColorStop(1, "#061723");
  context.fillStyle = ocean;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const random = seededRandom(0x0b17a1);
  for (let index = 0; index < 19; index += 1) {
    const centerX = random() * canvas.width;
    const centerY = 55 + random() * (canvas.height - 110);
    const width = 34 + random() * 125;
    const height = 18 + random() * 70;
    context.beginPath();
    for (let point = 0; point <= 12; point += 1) {
      const angle = (point / 12) * Math.PI * 2;
      const wobble = 0.76 + random() * 0.48;
      const x = centerX + Math.cos(angle) * width * wobble;
      const y = centerY + Math.sin(angle) * height * wobble;
      if (point === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    const landGradient = context.createLinearGradient(centerX - width, centerY - height, centerX + width, centerY + height);
    landGradient.addColorStop(0, "#52766c");
    landGradient.addColorStop(0.56, "#2e5b55");
    landGradient.addColorStop(1, "#173e42");
    context.fillStyle = landGradient;
    context.globalAlpha = 0.88;
    context.fill();
    context.globalAlpha = 1;
  }

  context.globalAlpha = 0.16;
  context.strokeStyle = "#9ff8ef";
  context.lineWidth = 1;
  for (let latitude = 0; latitude < 7; latitude += 1) {
    const y = 42 + latitude * 72;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(250, y - 22, 650, y + 22, canvas.width, y - 4);
    context.stroke();
  }
  context.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeCloudTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.CanvasTexture(canvas);
  context.clearRect(0, 0, canvas.width, canvas.height);
  const random = seededRandom(0xc10d5);
  for (let index = 0; index < 95; index += 1) {
    const x = random() * canvas.width;
    const y = 35 + random() * (canvas.height - 70);
    const width = 22 + random() * 105;
    const height = 3 + random() * 13;
    const gradient = context.createRadialGradient(x, y, 0, x, y, width);
    gradient.addColorStop(0, "rgba(221,255,250,0.48)");
    gradient.addColorStop(0.62, "rgba(160,231,231,0.16)");
    gradient.addColorStop(1, "rgba(160,231,231,0)");
    context.fillStyle = gradient;
    context.beginPath();
    context.ellipse(x, y, width, height, random() * Math.PI, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makePanelTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.CanvasTexture(canvas);
  context.fillStyle = "#102f42";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "rgba(143,247,255,.68)";
  context.lineWidth = 2;
  for (let x = 0; x <= canvas.width; x += 32) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, canvas.height);
    context.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 24) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(canvas.width, y);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createAtmosphere() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS * 1.075, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: new THREE.Color("#74f8ee") } },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.4);
          gl_FragColor = vec4(glowColor, 1.0) * intensity;
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
}

function createEarth() {
  const group = new THREE.Group();
  group.name = "earth-system";
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS, 64, 48),
    new THREE.MeshPhongMaterial({
      map: makeEarthTexture(),
      color: "#9ed9d2",
      shininess: 14,
      specular: new THREE.Color("#4a9fa2"),
    }),
  );
  earth.name = "earth";
  group.add(earth);

  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS * 1.018, 48, 32),
    new THREE.MeshPhongMaterial({
      map: makeCloudTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  clouds.name = "clouds";
  group.add(clouds);
  group.add(createAtmosphere());
  return group;
}

function createStarfield() {
  const random = seededRandom(0x57a75);
  const positions = new Float32Array(420 * 3);
  for (let index = 0; index < 420; index += 1) {
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    const radius = 10 + random() * 10;
    positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[index * 3 + 1] = radius * Math.cos(phi);
    positions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ color: "#9cebf0", size: 0.035, transparent: true, opacity: 0.72, sizeAttenuation: true }));
}

function parseAltitude(altitudeKm: string) {
  const altitude = Number.parseFloat(altitudeKm.replace(",", ""));
  return Number.isFinite(altitude) ? altitude : 500;
}

function parseInclination(inclinationDeg: string) {
  const inclination = Number.parseFloat(inclinationDeg.replace("°", ""));
  return Number.isFinite(inclination) ? inclination : 51.6;
}

function createSolarPanel(material: THREE.Material, width = 0.86, height = 0.36) {
  const panel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, height), material);
  panel.castShadow = true;
  return panel;
}

function createSpacecraft(satellite: SatelliteRecord, panelMaterial: THREE.Material, metalMaterial: THREE.Material, glowMaterial: THREE.Material) {
  const model = new THREE.Group();
  model.name = "spacecraft-model";
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.34), metalMaterial);
  body.castShadow = true;
  model.add(body);

  const panelLeft = createSolarPanel(panelMaterial);
  panelLeft.position.x = -0.62;
  model.add(panelLeft);
  const panelRight = createSolarPanel(panelMaterial);
  panelRight.position.x = 0.62;
  model.add(panelRight);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.52, 8), glowMaterial);
  antenna.position.set(0, 0.48, 0);
  model.add(antenna);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: "#d8ff53" }));
  beacon.position.set(0, 0.12, 0.19);
  model.add(beacon);

  if (satellite.visualProfile === "station") {
    body.scale.set(1.15, 1.6, 1.15);
    const truss = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 8), glowMaterial);
    truss.rotation.z = Math.PI / 2;
    model.add(truss);
    panelLeft.scale.set(1.5, 1.1, 1.35);
    panelRight.scale.set(1.5, 1.1, 1.35);
  }

  if (satellite.visualProfile === "earth-observer") {
    const telescope = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.52, 20), metalMaterial);
    telescope.rotation.x = Math.PI / 2;
    telescope.position.z = 0.27;
    model.add(telescope);
    if (satellite.slug === "hubble-space-telescope") {
      body.material = new THREE.MeshStandardMaterial({ color: "#d4b363", metalness: 0.42, roughness: 0.36 });
      const aperture = new THREE.Mesh(new THREE.RingGeometry(0.085, 0.13, 20), glowMaterial);
      aperture.rotation.x = Math.PI / 2;
      aperture.position.z = 0.54;
      model.add(aperture);
    }
  }

  if (satellite.visualProfile === "radar-observer") {
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), glowMaterial);
    dish.rotation.x = -Math.PI / 2;
    dish.position.set(0, 0.32, 0);
    model.add(dish);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 10), metalMaterial);
    mast.position.y = 0.08;
    model.add(mast);
  }

  model.rotation.set(0.28, -0.62, 0.1);
  model.scale.setScalar(0.68);
  return model;
}

function createTrajectory(radius: number, inclination: number) {
  const points: THREE.Vector3[] = [];
  const xRadius = radius;
  const zRadius = radius * 0.68;
  for (let index = 0; index <= 160; index += 1) {
    const angle = (index / 160) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * xRadius, 0, Math.sin(angle) * zRadius));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const primary = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({ color: "#8ff7ff", transparent: true, opacity: 0.68 }));
  primary.name = "trajectory-primary";
  primary.rotation.z = THREE.MathUtils.degToRad(inclination);

  const secondaryGeometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => point.clone().multiplyScalar(1.012)));
  const secondary = new THREE.LineLoop(secondaryGeometry, new THREE.LineBasicMaterial({ color: "#d8ff53", transparent: true, opacity: 0.2 }));
  secondary.name = "trajectory-secondary";
  secondary.rotation.z = THREE.MathUtils.degToRad(inclination);

  const group = new THREE.Group();
  group.name = "trajectory";
  group.add(primary, secondary);
  return group;
}

function applyCamera(camera: THREE.PerspectiveCamera, state: CameraState) {
  const horizontal = Math.cos(state.pitch) * state.distance;
  camera.position.set(
    Math.sin(state.yaw) * horizontal,
    Math.sin(state.pitch) * state.distance,
    Math.cos(state.yaw) * horizontal,
  );
  camera.lookAt(0, 0, 0);
}

export default function SatelliteTwin({ satellite, orbitalState }: { satellite: SatelliteRecord; orbitalState?: ClientOrbitalState }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const cameraStateRef = useRef<CameraState>({ ...INITIAL_CAMERA });
  const pointerRef = useRef<PointerState>({ active: false, pointerId: null, x: 0, y: 0 });
  const pausedRef = useRef(false);
  const trajectoryVisibleRef = useRef(true);
  const satellitePivotRef = useRef<THREE.Group | null>(null);
  const trajectoryRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const [paused, setPaused] = useState(false);
  const [trajectoryVisible, setTrajectoryVisible] = useState(true);
  const [ready, setReady] = useState(false);
  const [rendererError, setRendererError] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    trajectoryVisibleRef.current = trajectoryVisible;
    if (trajectoryRef.current) trajectoryRef.current.visible = trajectoryVisible;
  }, [trajectoryVisible]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setRendererError(true);
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#040b12");
    scene.fog = new THREE.FogExp2("#040b12", 0.028);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
    cameraStateRef.current = { ...INITIAL_CAMERA };
    applyCamera(camera, cameraStateRef.current);
    cameraRef.current = camera;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = "twin-canvas";
    renderer.domElement.setAttribute("aria-label", `${satellite.name} interactive Three.js digital twin`);
    mount.appendChild(renderer.domElement);

    scene.add(createStarfield());
    scene.add(createEarth());
    scene.add(new THREE.HemisphereLight("#86e9e4", "#071018", 0.74));
    const sun = new THREE.DirectionalLight("#f7fff5", 2.4);
    sun.position.set(-4, 4, 5);
    sun.castShadow = true;
    scene.add(sun);
    const rim = new THREE.PointLight("#55e9e3", 1.4, 8);
    rim.position.set(3, -2, -3);
    scene.add(rim);

    const panelMaterial = new THREE.MeshStandardMaterial({ map: makePanelTexture(), metalness: 0.6, roughness: 0.34, emissive: "#082d3a", emissiveIntensity: 0.44 });
    const metalMaterial = new THREE.MeshStandardMaterial({ color: "#9aaeb4", metalness: 0.72, roughness: 0.29 });
    const glowMaterial = new THREE.MeshStandardMaterial({ color: "#80e9ee", emissive: "#45ccd0", emissiveIntensity: 1.65, metalness: 0.18, roughness: 0.32 });
    const numericAltitude = parseAltitude(satellite.altitudeKm);
    const orbitRadius = THREE.MathUtils.mapLinear(Math.min(Math.max(numericAltitude, 300), 900), 300, 900, 2.04, 2.42);
    const inclination = parseInclination(satellite.inclinationDeg);
    const trajectory = createTrajectory(orbitRadius, inclination);
    trajectory.visible = trajectoryVisibleRef.current;
    trajectoryRef.current = trajectory;
    scene.add(trajectory);

    const propagated = orbitalState?.data?.position;
    const hasPropagatedPosition = Boolean(propagated && (orbitalState?.status === "available" || orbitalState?.status === "stale"));
    const satellitePivot = new THREE.Group();
    satellitePivot.name = hasPropagatedPosition ? "public-element-propagated-position" : "illustrative-satellite-orbit";
    if (!hasPropagatedPosition) satellitePivot.rotation.z = THREE.MathUtils.degToRad(inclination);
    const spacecraft = createSpacecraft(satellite, panelMaterial, metalMaterial, glowMaterial);
    if (propagated) {
      const eci = propagated.positionEciKm;
      spacecraft.position.copy(new THREE.Vector3(eci.x, eci.z, eci.y).normalize().multiplyScalar(orbitRadius));
    } else {
      spacecraft.position.x = orbitRadius;
    }
    satellitePivot.add(spacecraft);
    scene.add(satellitePivot);
    satellitePivotRef.current = satellitePivot;

    const pointerDown = (event: PointerEvent) => {
      pointerRef.current = { active: true, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      const pointer = pointerRef.current;
      if (!pointer.active || pointer.pointerId !== event.pointerId) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      cameraStateRef.current.yaw -= dx * 0.008;
      cameraStateRef.current.pitch = THREE.MathUtils.clamp(cameraStateRef.current.pitch + dy * 0.006, -1.15, 1.15);
      applyCamera(camera, cameraStateRef.current);
    };
    const pointerUp = (event: PointerEvent) => {
      if (pointerRef.current.pointerId === event.pointerId) {
        pointerRef.current.active = false;
        pointerRef.current.pointerId = null;
        if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
      }
    };
    renderer.domElement.addEventListener("pointerdown", pointerDown);
    renderer.domElement.addEventListener("pointermove", pointerMove);
    renderer.domElement.addEventListener("pointerup", pointerUp);
    renderer.domElement.addEventListener("pointercancel", pointerUp);

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);
    const clock = new THREE.Clock();
    let animationFrame = 0;

    const animate = () => {
      const delta = Math.min(clock.getDelta(), 0.05);
      const earth = scene.getObjectByName("earth");
      const clouds = scene.getObjectByName("clouds");
      if (earth && !pausedRef.current) earth.rotation.y += delta * 0.018;
      if (clouds && !pausedRef.current) clouds.rotation.y += delta * 0.026;
      if (satellitePivotRef.current && !pausedRef.current && !hasPropagatedPosition) satellitePivotRef.current.rotation.y += delta * 0.22;
      const spacecraftObject = scene.getObjectByName("spacecraft-model");
      if (spacecraftObject && !pausedRef.current) spacecraftObject.rotation.y += delta * 0.08;
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(animate);
    };
    animate();
    setReady(true);
    setRendererError(false);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", pointerDown);
      renderer.domElement.removeEventListener("pointermove", pointerMove);
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("pointercancel", pointerUp);
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
        else mesh.material?.dispose();
      });
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
      satellitePivotRef.current = null;
      trajectoryRef.current = null;
      cameraRef.current = null;
      setReady(false);
    };
  }, [satellite, orbitalState]);

  const changeZoom = (amount: number) => {
    const camera = cameraRef.current;
    if (!camera) return;
    cameraStateRef.current.distance = THREE.MathUtils.clamp(cameraStateRef.current.distance + amount, 3.6, 7.4);
    applyCamera(camera, cameraStateRef.current);
  };

  const resetView = () => {
    const camera = cameraRef.current;
    cameraStateRef.current = { ...INITIAL_CAMERA };
    if (camera) applyCamera(camera, cameraStateRef.current);
  };

  return (
    <div className="satellite-twin satellite-twin--3d" aria-label={`${satellite.name} representative illustrative digital twin`}>
      <div className="twin-canvas-shell" ref={mountRef} />
      {rendererError && <div className="twin-renderer-fallback"><Rotate3D size={22} /><strong>3D RENDERER UNAVAILABLE</strong><span>Your browser could not initialize WebGL. The mission data remains available below.</span></div>}
      <div className="twin-vignette" />
      <div className="twin-overlay twin-overlay--top">
        <div className="twin-kicker"><span className={`twin-live-dot ${ready ? "is-live" : ""}`} /> {ready ? "THREE.JS SCENE / READY" : "INITIALIZING SCENE"}</div>
      <div className="twin-disclaimer">{orbitalState?.status === "loading" ? <>PUBLIC ORBITAL DATA<br /><strong>LOADING ELEMENTS</strong></> : hasOrbitalPosition(orbitalState) ? <>{orbitalState?.status === "stale" ? "STALE PUBLIC ELEMENTS" : "PUBLIC OMM ELEMENTS"}<br /><strong>PROPAGATED / NOT TELEMETRY</strong></> : <>ILLUSTRATIVE ORBIT<br /><strong>NOT A LIVE POSITION</strong></>}</div>
      </div>
      <div className="twin-mission-card">
        <span>SELECTED MISSION</span>
        <strong>{satellite.name}</strong>
        <small>NORAD {satellite.noradId} · {satellite.orbitClass}</small>
      </div>
      <div className="twin-data-strip">
        <span><b>ALTITUDE</b>{satellite.altitudeKm} km</span>
        <span><b>INCLINATION</b>{satellite.inclinationDeg}</span>
        <span><b>MOTION MODEL</b>{hasOrbitalPosition(orbitalState) ? "SGP4 / ILLUSTRATIVE" : "DETERMINISTIC / SIMULATED"}</span>
      </div>
      <div className="twin-controls twin-controls--3d" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => changeZoom(0.42)}><ZoomOut size={14} /></button>
        <span><Rotate3D size={13} /> DRAG TO ORBIT CAMERA</span>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => changeZoom(-0.42)}><ZoomIn size={14} /></button>
        <button type="button" aria-label="Reset digital twin view" title="Reset view" onClick={resetView}><RefreshCw size={13} /></button>
        <button type="button" aria-label={paused ? "Resume illustrative animation" : "Pause illustrative animation"} title={paused ? "Resume animation" : "Pause animation"} onClick={() => setPaused((value) => !value)}>{paused ? <Play size={13} /> : <Pause size={13} />}</button>
      </div>
      <div className="twin-controls twin-controls--lower" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" className={trajectoryVisible ? "is-active" : ""} onClick={() => setTrajectoryVisible((value) => !value)} aria-pressed={trajectoryVisible}>{trajectoryVisible ? "HIDE" : "SHOW"} TRAJECTORY</button>
      </div>
      <div className="twin-orbit-caption"><span className="twin-orbit-mark" /> {hasOrbitalPosition(orbitalState) ? "POSITION FROM PUBLIC OMM / PROPAGATED ILLUSTRATION" : "ORBITAL TRAJECTORY / ILLUSTRATIVE ONLY"}</div>
    </div>
  );
}
