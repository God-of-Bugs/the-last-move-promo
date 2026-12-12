import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Preload, useTexture } from '@react-three/drei';
import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);

/**
 * Step 9 FINAL — THE LAST MOVE game promo page (lazy-loaded chunk).
 * Step 6 journey+grade, now behind a loader + sound gate (App.jsx shell),
 * with the Step 7 type system on every overlay and mobile budget applied:
 * DPR cap, fewer particles/dust, MSAA off on mobile, canvas antialias off
 * (the composer's MSAA does AA on desktop; paying for both is waste).
 * This whole module is React.lazy() in the shell, so three/R3F/GSAP/Lenis
 * are NOT in the first-paint bundle. Timeline + Lenis start only after
 * the user passes the gate (`entered`), which is also the audio-consent
 * moment. Original copy + original procedural textures only.
 */

const POSTER_URLS = Array.from({ length: 8 }, (_, i) => `/textures/poster-${i + 1}.jpg`);
const POSTERS = 12;
const RING_RADIUS = 5.1;
const BG = '#101014';

const CAPTIONS = [
  'Exhibit A: eleven seconds of darkness, and nothing taken.',
  'Exhibit B: every camera in the Reserve blinked at once.',
  'Exhibit C: the ledger page nobody remembers signing.',
];

/**
 * The single source of truth the scrubbed timeline writes and R3F reads.
 * A module-level mutable object is deliberate here: GSAP (DOM side) and
 * useFrame (Canvas side) must share it without re-rendering anything.
 */
const JOURNEY_INITIAL = {
  camX: 0, camY: 0.35, camZ: 13.5,
  lookX: 0, lookY: 0, lookZ: 0,
  ringAngle: 0, ringScale: 1,
  coreY: 0, coreScale: 1, coreGlow: 0,
  redIntensity: 18,
  fogNear: 12, fogFar: 26,
  parallax: 1, // mouse-parallax strength; fades out inside the tunnel/board
  framePull: 1, // portrait camera pull-back strength; off inside the tunnel/board
  particleDissolve: 0, // Step 6: 0 = particles home in the ring, 1 = scattered
};
const journey = { ...JOURNEY_INITIAL };

/**
 * Step 6 scroll-velocity channel. ScrollTrigger's onUpdate writes the raw
 * velocity (px/s); PostChain + the particle shader read/decay it in
 * useFrame. Same module-level mutable pattern as `journey` — no setState
 * per frame, and the value is exactly Step 5's uVelocity with a new source.
 */
const scrollFx = { velocity: 0, progress: 0 };

/** Bend a flat plane around a cylinder — same maths as Steps 1–2. */
function curvedPlaneGeometry(width, height, radius, segments = 32) {
  const geo = new THREE.PlaneGeometry(width, height, segments, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const angle = x / radius;
    pos.setX(i, Math.sin(angle) * radius);
    pos.setZ(i, (Math.cos(angle) - 1) * radius);
  }
  geo.computeVertexNormals();
  return geo;
}

function usePosterTextures() {
  const textures = useTexture(POSTER_URLS);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    textures.forEach((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(8, maxAniso);
      tex.needsUpdate = true;
    });
  }, [textures, gl]);
  return textures;
}

/** Chapter 1–2 set: the Step 2 ring, now choreographed by scroll. */
function PosterRing({ reducedMotion }) {
  const ring = useRef();
  const textures = usePosterTextures();
  const geometry = useMemo(() => curvedPlaneGeometry(1.6, 2.0, 2.6), []);
  const idle = useRef(0);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    if (!reducedMotion) idle.current += d * 0.06; // slow idle spin, always alive
    // Scrubbed angle + idle angle: reverse scroll reverses the story part,
    // the idle part just keeps the ring breathing (like the reference site).
    ring.current.rotation.y = journey.ringAngle + idle.current;
    ring.current.scale.setScalar(journey.ringScale);
    ring.current.children.forEach((poster, i) => {
      if (!reducedMotion) {
        poster.position.y =
          poster.userData.baseY + Math.sin(state.clock.elapsedTime * 0.7 + i * 1.3) * 0.07;
      }
    });
  });

  return (
    <group ref={ring}>
      {Array.from({ length: POSTERS }, (_, i) => {
        const angle = (i / POSTERS) * Math.PI * 2;
        const baseY = (i % 3 - 1) * 0.22;
        return (
          <mesh
            key={i}
            geometry={geometry}
            position={[Math.sin(angle) * RING_RADIUS, baseY, Math.cos(angle) * RING_RADIUS]}
            rotation-y={angle}
            userData={{ baseY }}
          >
            <meshStandardMaterial
              map={textures[i % textures.length]}
              roughness={0.85}
              metalness={0}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/** Chapter 3 set: the evidence-board wall the camera pans across. */
function EvidenceBoard() {
  const textures = usePosterTextures();
  const pins = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => ({
        x: -4.65 + (i % 4) * 3.1,
        y: i < 4 ? 1.45 : -1.45,
        rot: ((i * 37) % 7 - 3) * 0.02, // deterministic slight tilt, no Math.random in render
      })),
    [],
  );
  return (
    <group position={[0, 0, -15]}>
      {/* Board backing so the wall reads as one surface in the fog. */}
      <mesh position={[0, 0, -0.35]}>
        <planeGeometry args={[13.5, 6.8]} />
        <meshStandardMaterial color="#17171e" roughness={0.95} metalness={0} />
      </mesh>
      {pins.map((p, i) => (
        <group key={i} position={[p.x, p.y, 0]} rotation-z={p.rot}>
          <mesh>
            <planeGeometry args={[2.1, 2.62]} />
            <meshStandardMaterial map={textures[i % textures.length]} roughness={0.85} metalness={0} />
          </mesh>
          {/* Evidence pin: the one saturated accent, repeated. */}
          <mesh position={[0, 1.42, 0.06]}>
            <sphereGeometry args={[0.07, 16, 12]} />
            <meshStandardMaterial color="#c23b2e" roughness={0.4} emissive="#c23b2e" emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** The core sphere: rises out of the camera's path in the tunnel, returns glowing. */
function Core({ reducedMotion }) {
  const mesh = useRef();
  const material = useRef();
  useFrame((_, delta) => {
    if (!reducedMotion) mesh.current.rotation.y -= Math.min(delta, 0.05) * 0.25;
    mesh.current.position.y = journey.coreY;
    mesh.current.scale.setScalar(journey.coreScale);
    material.current.emissiveIntensity = journey.coreGlow;
  });
  return (
    <mesh ref={mesh}>
      <sphereGeometry args={[0.55, 48, 32]} />
      <meshStandardMaterial
        ref={material}
        color="#1a1a20"
        roughness={0.35}
        metalness={0.55}
        emissive="#c23b2e"
        emissiveIntensity={0}
      />
    </mesh>
  );
}

function Dust({ count = 700 }) {
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 20;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 10;
      arr[i * 3 + 2] = 6 - Math.random() * 24; // through the ring, up to the board
    }
    return arr;
  }, [count]);
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#d8cfb8" size={0.035} transparent opacity={0.55} />
    </points>
  );
}

/**
 * Step 6 GPU particles — the dissolve/stipple system.
 * Points with a custom shader (Step 5 craft): every particle knows its
 * home position (a band around the evidence ring), a scattered target,
 * and a seed. uDissolve (from the scrubbed timeline) moves each particle
 * home->scattered with a per-seed stagger, so the ring dissolves like
 * ink in water through the tunnel and reforms at the board. Scroll
 * velocity adds a sideways smear while scattered.
 */
const PARTICLE_VERTEX = /* glsl */ `
  attribute vec3 aScatter;
  attribute float aSeed;
  uniform float uTime;
  uniform float uDissolve;
  uniform float uVelocity;
  uniform float uPixelRatio;
  varying float vSeed;
  varying float vLocal;

  void main() {
    vSeed = aSeed;
    // Per-particle stagger: seeds dissolve in sequence, not all at once.
    float local = smoothstep(aSeed * 0.55, aSeed * 0.55 + 0.45, uDissolve);
    vLocal = local;

    vec3 pos = mix(position, aScatter, local);

    // Slow swirl around the ring axis, stronger once scattered.
    float ang = local * (1.2 + aSeed * 2.2) + uTime * 0.03 * (aSeed - 0.5);
    float c = cos(ang);
    float s = sin(ang);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    // Idle bob + velocity smear (only while dissolved, like ink dragged).
    pos.y += sin(uTime * (0.4 + aSeed) + aSeed * 40.0) * 0.09 * (0.3 + local);
    pos.x += uVelocity * local * (aSeed - 0.5) * 1.6;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    // Size attenuation by hand: nearer = bigger, capped by pixel ratio.
    gl_PointSize = (1.4 + aSeed * 2.6) * (10.0 / max(1.0, -mv.z)) * uPixelRatio;
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  precision highp float;
  varying float vSeed;
  varying float vLocal;

  void main() {
    // Soft round sprite from the square point: radial falloff, no texture.
    float d = length(gl_PointCoord - 0.5);
    float alpha = smoothstep(0.5, 0.05, d) * (0.30 + 0.70 * vLocal) * 0.8;
    if (alpha < 0.01) discard;
    // Mostly parchment dust; ~18% evidence-red sparks.
    vec3 col = mix(vec3(0.85, 0.81, 0.72), vec3(0.88, 0.34, 0.29), step(0.82, vSeed));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function DissolveParticles({ count, reducedMotion }) {
  const material = useRef();
  const { positions, scatters, seeds } = useMemo(() => {
    // Deterministic pseudo-random so the field is stable across remounts.
    let s = 1234567;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const pos = new Float32Array(count * 3);
    const sca = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const homeR = 3.1 + rand() * 3.6; // band around the poster ring
      pos[i * 3] = Math.sin(angle) * homeR;
      pos[i * 3 + 1] = (rand() - 0.5) * 4.6;
      pos[i * 3 + 2] = Math.cos(angle) * homeR * 0.55 + (rand() - 0.5) * 2.0;
      const outR = 7.0 + rand() * 5.5; // scattered: wider, taller, deeper
      sca[i * 3] = Math.sin(angle + 0.7) * outR;
      sca[i * 3 + 1] = (rand() - 0.5) * 8.5;
      sca[i * 3 + 2] = -7 + rand() * 11;
      seed[i] = rand();
    }
    return { positions: pos, scatters: sca, seeds: seed };
  }, [count]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDissolve: { value: 0 },
      uVelocity: { value: 0 },
      uPixelRatio: { value: 1 },
    }),
    [],
  );

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    const u = material.current.uniforms;
    if (!reducedMotion) u.uTime.value += d;
    u.uDissolve.value = journey.particleDissolve;
    // Same decayed velocity the aberration uses (normalised 0..1).
    u.uVelocity.value = Math.min(1, Math.abs(scrollFx.velocity) / 2600);
    u.uPixelRatio.value = state.viewport.dpr;
  });

  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aScatter" args={[scatters, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        vertexShader={PARTICLE_VERTEX}
        fragmentShader={PARTICLE_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/**
 * Step 6 post chain. Order matters:
 *  Bloom (HDR, linear) -> Chromatic Aberration (lens fringe, velocity-
 *  driven) -> ACES Tone Mapping (composer disabled the renderer's) ->
 *  Noise grain + Vignette (display space, like film over the print).
 * Effect strengths are mutated through refs in useFrame — toggling an
 * effect mounts/unmounts its pass; when every toggle is off the parent
 * unmounts the whole composer for a true FPS baseline.
 */
function PostChain({ fx, isMobile }) {
  const bloom = useRef();
  const aberration = useRef();
  const smoothedVel = useRef(0);
  const readoutTick = useRef(0);

  useFrame((_, delta) => {
    const d = Math.min(delta, 0.05);
    // Decay the raw scroll velocity, then smooth toward it: fast scroll
    // spikes the fringe, stopping lets it settle back to the base lens.
    scrollFx.velocity *= Math.exp(-3.5 * d);
    const target = Math.min(1, Math.abs(scrollFx.velocity) / 2600);
    const rate = target > smoothedVel.current ? 10 : 3.2; // attack fast, release slow
    smoothedVel.current += (target - smoothedVel.current) * (1 - Math.exp(-rate * d));
    const vel = smoothedVel.current;

    if (aberration.current) {
      aberration.current.offset.set(0.00035 + vel * 0.0042, 0.00018 + vel * 0.0021);
    }
    if (bloom.current) {
      // Core glow (finale) + a touch of velocity heat drive the bloom.
      bloom.current.intensity = 0.5 + journey.coreGlow * 1.6 + vel * 0.35;
    }
    // Panel readout, ~10x/s (direct DOM write, no setState).
    readoutTick.current++;
    if (readoutTick.current % 6 === 0) {
      const el = document.getElementById('fx-velocity');
      if (el) el.textContent = `${Math.round(vel * 100)}%`;
    }
  });

  return (
    <EffectComposer multisampling={isMobile ? 0 : 4}>
      {fx.bloom && (
        <Bloom
          ref={bloom}
          mipmapBlur
          intensity={0.5}
          luminanceThreshold={0.72}
          luminanceSmoothing={0.25}
          radius={0.72}
        />
      )}
      {fx.aberration && (
        <ChromaticAberration
          ref={aberration}
          offset={[0.00035, 0.00018]}
          radialModulation
          modulationOffset={0.32}
        />
      )}
      {/* Always present while the composer is mounted: it restores the
          ACES filmic curve the composer switched off on the renderer. */}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      {fx.grain && (
        <Noise premultiply blendFunction={BlendFunction.OVERLAY} opacity={0.32} />
      )}
      {fx.vignette && <Vignette offset={0.25} darkness={0.72} />}
    </EffectComposer>
  );
}

/**
 * Applies the journey to the real camera every frame, with damping so motion
 * never snaps even if the scrollbar jumps. Portrait screens pull the camera
 * back along its view direction (distance factor) so the ring still frames.
 */
function CameraRig() {
  const pos = useRef(new THREE.Vector3(journey.camX, journey.camY, journey.camZ));
  const look = useRef(new THREE.Vector3(journey.lookX, journey.lookY, journey.lookZ));
  const easedPointer = useRef(new THREE.Vector2(0, 0));
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    const damp = 1 - Math.exp(-7 * d);

    easedPointer.current.lerp(state.pointer, 1 - Math.exp(-3.2 * d));
    tmp.set(
      journey.camX + easedPointer.current.x * 1.0 * journey.parallax,
      journey.camY - easedPointer.current.y * 0.55 * journey.parallax,
      journey.camZ,
    );
    // Portrait framing: scale the camera's offset from its look target.
    const aspect = state.size.width / state.size.height;
    const pull = aspect >= 1 ? 1 : Math.min(1.75, 1 / Math.max(aspect, 0.45) ** 0.55);
    const distFactor = 1 + (pull - 1) * journey.framePull;
    tmp.sub(look.current).multiplyScalar(distFactor).add(look.current);

    pos.current.lerp(tmp, damp);
    look.current.lerp(
      tmp.set(journey.lookX, journey.lookY, journey.lookZ),
      damp,
    );
    state.camera.position.copy(pos.current);
    state.camera.lookAt(look.current);

    // Fog + red light are journey-driven too (tunnel tightens, finale opens).
    if (state.scene.fog) {
      state.scene.fog.near = journey.fogNear;
      state.scene.fog.far = journey.fogFar;
    }
    const red = state.scene.getObjectByName('red-rim');
    if (red) red.intensity = journey.redIntensity;
  });
  return null;
}

const CHAPTERS = [
  { until: 1.5 / 8.8, label: '01 — The Ring' },
  { until: 3.2 / 8.8, label: '02 — The Blackout' },
  { until: 5.5 / 8.8, label: '03 — The Evidence Board' },
  { until: 7.2 / 8.8, label: '04 — The Loop' },
  { until: 1.01, label: '05 — ZERO' },
];

const LOOP_STEPS = ['Investigate', 'Evidence', 'Deduce', 'Decide', 'Act', 'Consequence'];

export default function Journey({ entered, reducedMotion, isMobile, onProgress }) {
  const root = useRef(null);
  // Latest audio-mood callback without re-running the timeline effect.
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  // Step 6 effect toggles. Rare UI state -> useState is right (Step 2 rule
  // only bans per-frame setState). All post off = composer unmounts.
  // Promo page: the full grade is always on (Step 6 toggles were proof
  // tooling and do not ship to visitors).
  const fx = { bloom: true, aberration: true, grain: true, vignette: true, particles: true };
  const anyPost = true;

  useLayoutEffect(() => {
    Object.assign(journey, JOURNEY_INITIAL);
    // Gate not passed yet: canvas renders the static hero frame behind the
    // loader, but no Lenis/timeline — scroll is locked by the shell.
    if (!entered || reducedMotion) return undefined;

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      // --- Lenis + ScrollTrigger one-loop (Step 3 recipe, unchanged) ---
      const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1 });
      lenis.on('scroll', ScrollTrigger.update);
      const tick = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      const splits = [];
      const split = new SplitText('.hero-title', { type: 'chars' });
      splits.push(split);
      gsap.from(split.chars, {
        yPercent: 115, rotate: 4, stagger: 0.035, duration: 0.9, ease: 'power3.out', delay: 0.15,
      });
      gsap.from('.hero-meta > *', { autoAlpha: 0, y: 24, stagger: 0.12, duration: 0.6, delay: 0.55 });

      gsap.to('.progress-bar', {
        scaleX: 1, ease: 'none',
        scrollTrigger: { start: 0, end: 'max', scrub: 0.3 },
      });

      // --- THE master timeline: scroll position IS the playhead ---
      const chapterEl = document.getElementById('chapter-label');
      const tl = gsap.timeline({
        defaults: { ease: 'power1.inOut' },
        scrollTrigger: {
          trigger: '.journey',
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.6,
          onUpdate: (self) => {
            // Direct DOM write, no setState: HUD follows chapter boundaries.
            const c = CHAPTERS.find((ch) => self.progress < ch.until) || CHAPTERS[3];
            if (chapterEl && chapterEl.textContent !== c.label) chapterEl.textContent = c.label;
            // Step 6: raw scroll velocity (px/s) feeds aberration/particles.
            scrollFx.velocity = self.getVelocity();
            scrollFx.progress = self.progress;
            // Step 8: story progress drives the ambient sound mood.
            if (onProgressRef.current) onProgressRef.current(self.progress);
          },
        },
      });

      // Chapter 1 — Hero: hold, then push in; title scales past and fades.
      tl.to(journey, { camZ: 8.2, duration: 1.1 }, 0.4)
        .to('.hero-overlay', { scale: 1.35, autoAlpha: 0, ease: 'power1.in', duration: 0.6 }, 0.9)
        .to(journey, { parallax: 0.35, duration: 0.6 }, 0.9)

      // Chapter 2 — Tunnel: through the ring; core rises out of the path,
      // ring fans wider and turns; fog tightens for depth.
        .to(journey, { coreY: 2.7, coreScale: 0.7, duration: 0.6, ease: 'power2.out' }, 1.5)
        .to(journey, {
          camX: -2.2, camY: 0.4, camZ: -6.8, ringAngle: 0.9, ringScale: 1.14,
          fogNear: 7, fogFar: 19, parallax: 0, framePull: 0, duration: 1.7,
        }, 1.5)
        // Step 6: the ring's dust dissolves into ink as the camera tunnels.
        .to(journey, { particleDissolve: 1, duration: 1.7, ease: 'power1.inOut' }, 1.5)
        .to(journey, { lookX: -2.4, lookZ: -15, duration: 1.3 }, 1.9)
        .fromTo('.tunnel-caption',
          { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.35, ease: 'power2.out' }, 1.85)
        .to('.tunnel-caption', { autoAlpha: 0, y: -50, duration: 0.3, ease: 'power2.in' }, 2.75)
        // Blackout beat: the page itself goes dark for the eleven seconds,
        // then the evidence board is revealed. DOM overlay, scrubbed.
        .to('.blackout-overlay', { autoAlpha: 1, duration: 0.28, ease: 'power2.in' }, 2.82)
        .to('.blackout-overlay', { autoAlpha: 0, duration: 0.45, ease: 'power2.out' }, 3.18)

      // Chapter 3 — Evidence board: pan + slight dolly across the wall,
      // three captions in sequence (hold -> reveal -> breathe).
        .to(journey, { camX: 2.6, camY: 0.2, camZ: -8.6, lookX: 2.4, duration: 2.3, ease: 'none' }, 3.2)
        // Step 6: particles reform around the ring while the board is read.
        .to(journey, { particleDissolve: 0, duration: 1.4, ease: 'power1.inOut' }, 3.2);
      CAPTIONS.forEach((_, i) => {
        const at = 3.35 + i * 0.72;
        tl.fromTo(`.board-caption-${i}`,
          { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: 'power2.out' }, at)
          .to(`.board-caption-${i}`, { autoAlpha: 0, y: -50, duration: 0.28, ease: 'power2.in' }, at + 0.5);
      });

      // Chapter 4 — The Loop (promo beat): camera pulls back through the
      // ring to the full hero framing while the core loop steps land one
      // by one. This is the "how it plays" chapter of the promo page.
      tl.to(journey, { camX: 6.5, camY: 1.4, camZ: -2, lookX: 0, lookZ: 0, duration: 0.7 }, 5.5)
        .to(journey, {
          camX: 0, camY: 0.6, camZ: 13.5, ringAngle: 1.7, fogNear: 12, fogFar: 28,
          parallax: 0.6, framePull: 1, particleDissolve: 0.3, duration: 0.8,
        }, 6.2)
        .fromTo('.loop-overlay',
          { autoAlpha: 0, y: 60 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: 'power2.out' }, 5.85)
        .fromTo('.loop-step',
          { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.3, stagger: 0.09, ease: 'power2.out' }, 6.0)
        .to('.loop-overlay', { autoAlpha: 0, y: -60, duration: 0.35, ease: 'power2.in' }, 6.95)

      // Chapter 5 — Finale: arc to the ring's side, core returns glowing,
      // red light rises, ZERO title lands and holds for the footer cover.
      tl.to(journey, { camX: 8.5, camY: 2.0, camZ: 8, lookX: 0, lookZ: 0, duration: 0.8 }, 7.2)
        .to(journey, {
          camX: 11.5, camY: 2.4, camZ: 3.5, lookY: 0, lookZ: 0,
          ringAngle: 2.3, ringScale: 1, fogNear: 14, fogFar: 32, parallax: 0.5, framePull: 1, duration: 0.8,
        }, 8.0)
        .to(journey, {
          coreY: 0, coreScale: 1.35, coreGlow: 0.55, redIntensity: 42, duration: 0.9,
        }, 7.5)
        // Step 6: partial ink burst around the glowing core for ZERO.
        .to(journey, { particleDissolve: 0.65, duration: 1.0, ease: 'power2.out' }, 7.5)
        .fromTo('.zero-overlay',
          { autoAlpha: 0, scale: 0.86 }, { autoAlpha: 1, scale: 1, duration: 0.5, ease: 'power2.out' }, 7.9)
        // Step 7 kinetic type: Fraunces weight/optical size scrubbed with
        // scroll — ZERO literally gets heavier as you arrive at him.
        .to('.zero-name', {
          fontVariationSettings: '"opsz" 144, "wght" 880, "SOFT" 0, "WONK" 1',
          duration: 0.7, ease: 'power1.inOut',
        }, 7.9)
        // Pad the timeline to exactly 8.8 so units stay = 100vh of scroll.
        .to({}, { duration: 0.01 }, 8.79);

      const onLoad = () => ScrollTrigger.refresh();
      window.addEventListener('load', onLoad);
      return () => {
        window.removeEventListener('load', onLoad);
        splits.forEach((s) => s.revert());
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    }, root);

    return () => mm.revert();
  }, [entered, reducedMotion]);

  return (
    <div ref={root} className={reducedMotion ? 'reduced' : ''}>
      <div className="progress-bar" aria-hidden="true" />

      {/* Fixed canvas: the one continuous 3D world behind the whole story. */}
      <div className="canvas-wrap" aria-hidden="true">
        <Canvas
          dpr={isMobile ? [1, 1.5] : [1, 2]}
          camera={{ fov: 42, near: 0.1, far: 100, position: [0, 0.35, 13.5] }}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => { gl.toneMappingExposure = 1.05; }}
        >
          <color attach="background" args={[BG]} />
          <fog attach="fog" args={[BG, 12, 26]} />
          <ambientLight color="#fff2e0" intensity={0.85} />
          <directionalLight position={[4, 6, 8]} intensity={1.6} />
          <pointLight name="red-rim" position={[-5, 2, -4]} color="#c23b2e" intensity={18} distance={26} />
          <Suspense fallback={null}>
            <PosterRing reducedMotion={reducedMotion} />
            <EvidenceBoard />
            <Preload all />
          </Suspense>
          <Core reducedMotion={reducedMotion} />
          <Dust count={isMobile ? 300 : 700} />
          {fx.particles && (
            <DissolveParticles count={isMobile ? 2500 : 6000} reducedMotion={reducedMotion} />
          )}
          <CameraRig />
          {anyPost && <PostChain fx={fx} isMobile={isMobile} />}
        </Canvas>
      </div>

      {/* DOM chapter overlays: real text pinned over the canvas. */}
      <div className="overlays">
        <header className="overlay hero-overlay">
          <p className="kicker">Case File No. 0217 · National Reserve · 02:17 AM</p>
          <h1 className="hero-title">THE LAST MOVE</h1>
          <div className="hero-meta">
            <p>A third-person detective / stealth thriller.</p>
            <p className="hero-badge">In development · A solo game by Mayank Kumar</p>
            <p className="hero-scroll">Scroll — the camera follows the evidence ↓</p>
          </div>
        </header>

        <p className="overlay caption tunnel-caption">
          <span className="caption-n">02 / The Blackout</span>
          02:17 AM. Eleven seconds of darkness — and nothing was taken.
        </p>

        {CAPTIONS.map((text, i) => (
          <p key={text} className={`overlay caption board-caption-${i}`}>
            <span className="caption-n">03 / The Evidence Board</span>
            {text}
          </p>
        ))}

        <div className="blackout-overlay" aria-hidden="true">
          <p className="blackout-time">02:17</p>
          <p className="blackout-note">eleven seconds</p>
        </div>

        <section className="overlay loop-overlay" aria-label="How it plays">
          <p className="kicker kicker-red">04 / How it plays</p>
          <h2 className="loop-title">Every move leaves evidence.</h2>
          <ol className="loop-steps">
            {LOOP_STEPS.map((s, i) => (
              <li key={s} className="loop-step">
                <span className="loop-step-n">{String(i + 1).padStart(2, '0')}</span>{s}
              </li>
            ))}
          </ol>
          <p className="loop-copy">
            Investigate the Reserve, pin the evidence, deduce what ZERO wants —
            then act, and live with the consequence.
          </p>
        </section>

        <section className="overlay zero-overlay" aria-label="ZERO">
          <p className="kicker kicker-red">The name nobody would say</p>
          <h2 className="zero-name">ZERO</h2>
          <p className="zero-sub">“Good detective. Now find out why nothing was stolen.”</p>
        </section>
      </div>

      <div className="hud" aria-hidden="true">
        <span id="chapter-label">01 — The Ring</span>
        <span className="hud-step">The Last Move · in development</span>
      </div>

      {/* Scroll length: 150+170+230+170+260 = 980svh, 8.8 units of
          scroll travel — matching the timeline units. */}
      <main className="journey">
        <section className="chapter ch-hero" aria-label="Chapter 1: The Ring" />
        <section className="chapter ch-tunnel" aria-label="Chapter 2: The Blackout" />
        <section className="chapter ch-board" aria-label="Chapter 3: The Evidence Board" />
        <section className="chapter ch-loop" aria-label="Chapter 4: How it plays" />
        <section className="chapter ch-finale" aria-label="Chapter 5: ZERO" />
      </main>

      <footer className="footer">
        <p className="kicker">The Last Move · in development</p>
        <h2 className="footer-title">Nothing was stolen.<br />That was the crime.</h2>
        <p className="footer-copy">
          <strong>The Last Move</strong> is a third-person 3D narrative detective /
          stealth thriller. As Detective Aarav, you investigate an impossible
          robbery at the National Reserve: at 02:17 AM the building went dark
          for eleven seconds, and when the lights returned, nothing was
          missing. Follow the evidence to the mastermind who arranged it — ZERO.
        </p>
        <ul className="footer-features">
          <li><strong>Investigate → Consequence</strong> — a core loop built on evidence, deduction and decisions that bite back.</li>
          <li><strong>Stealth &amp; investigation</strong> — move through the Reserve unseen, then prove what happened in the dark.</li>
          <li><strong>One mastermind</strong> — every clue is a move ZERO already planned for.</li>
        </ul>
        <div className="footer-cta">
          <a
            className="cta-btn cta-primary"
            href="https://voxelsmith.itch.io/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Wishlist on itch.io
          </a>
          <span className="cta-note">Coming soon</span>
        </div>
        <p className="footer-dev">
          A solo game by <strong>Mayank Kumar</strong>, built in Godot.
          Currently in development — no release date announced yet.
        </p>
        <p className="footer-socials">
          <a href="https://www.linkedin.com/in/mayank-kumar-125222384/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <span aria-hidden="true"> · </span>
          <a href="https://github.com/God-of-Bugs" target="_blank" rel="noopener noreferrer">GitHub</a>
        </p>
        <p className="footer-legal">© Mayank Kumar · The Last Move · Case File No. 0217</p>
      </footer>
    </div>
  );
}
