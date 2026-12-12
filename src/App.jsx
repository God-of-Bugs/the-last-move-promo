import {
  Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { ambient } from './audio.js';
import './styles.css';

/**
 * Step 9 promo shell — everything that must exist BEFORE the heavy 3D chunk:
 *
 *  1. Capability detection: no-WebGL -> DOM story fallback (the lazy chunk
 *     is never even downloaded); reduced-motion -> gate skipped, static
 *     readable story, sound never auto-started.
 *  2. Loader bound to REAL progress: the 8 poster textures (native Image
 *     preload, so Three's TextureLoader later hits the HTTP cache), the
 *     font load, and the lazy Journey chunk itself. No fake percentages.
 *  3. Sound gate: the consent moment. "Enter with sound" creates/resumes
 *     the AudioContext inside the click (autoplay policy); "Enter
 *     silently" starts the story mute. A SOUND ON/OFF pill stays visible
 *     for the whole visit.
 *  4. Code-splitting: Journey.jsx (three + R3F + drei + postprocessing +
 *     GSAP + Lenis, ~1.37 MB in Step 6) is React.lazy, so first paint is
 *     this shell + React only. Bundle numbers are in the Step 8 notes.
 */

const POSTER_URLS = Array.from({ length: 8 }, (_, i) => `/textures/poster-${i + 1}.jpg`);

// Start fetching the heavy chunk immediately, in parallel with textures,
// but keep it out of the initial bundle. The promise is shared so the
// loader can count it as progress units.
let journeyPromise = null;
function loadJourney() {
  if (!journeyPromise) journeyPromise = import('./Journey.jsx');
  return journeyPromise;
}
const Journey = lazy(loadJourney);

function webglSupported() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext
      && (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

/** If the lazy chunk fails (offline, old browser), tell the story in DOM. */
class JourneyBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return <FallbackStory reason="The 3D scene could not load, so here is the story in print." />;
    return this.props.children;
  }
}

/**
 * No-WebGL / load-failure fallback: the same four chapters as an editorial
 * DOM page with the poster art as plain images. Story first, tech second —
 * a canvas site that shows nothing without WebGL has failed its reader.
 */
function FallbackStory({ reason }) {
  const chapters = [
    {
      n: '01 / The Ring', title: 'Eleven seconds of darkness',
      copy: 'At 02:17 AM the National Reserve went dark for eleven seconds. When the lights returned, nothing was missing — and that was the crime.',
      img: POSTER_URLS[0],
    },
    {
      n: '02 / The Tunnel', title: 'The evidence does not wait',
      copy: 'Detective Aarav walks the blackout backwards: every camera blinked at once, every lock reported itself sealed, and one ledger page was signed by nobody.',
      img: POSTER_URLS[1],
    },
    {
      n: '03 / The Evidence Board', title: 'Exhibits A, B, C',
      copy: 'Exhibit A: eleven seconds of darkness, and nothing taken. Exhibit B: every camera in the Reserve blinked at once. Exhibit C: the ledger page nobody remembers signing.',
      img: POSTER_URLS[2],
    },
    {
      n: '04 / How it plays', title: 'Every move leaves evidence.',
      copy: 'Investigate → Evidence → Deduce → Decide → Act → Consequence. Pin the evidence, deduce what ZERO wants, then act — and live with it.',
      img: POSTER_URLS[4],
    },
    {
      n: '05 / ZERO', title: 'ZERO',
      copy: '“Good detective. Now find out why nothing was stolen.”',
      img: POSTER_URLS[3],
    },
  ];
  return (
    <main className="fallback">
      <p className="micro-label red">Case File No. 0217 · National Reserve</p>
      <h1 className="fallback-title">THE LAST MOVE</h1>
      <p className="fallback-reason">{reason}</p>
      {chapters.map((c) => (
        <article key={c.n} className="fallback-chapter">
          <img src={c.img} alt="" loading="lazy" />
          <div>
            <p className="micro-label">{c.n}</p>
            <h2>{c.title}</h2>
            <p>{c.copy}</p>
          </div>
        </article>
      ))}
      <footer className="fallback-footer">
        <p className="micro-label">The Last Move · in development</p>
        <p>
          A third-person 3D narrative detective / stealth thriller by solo
          developer Mayank Kumar, built in Godot. Coming soon — no release
          date announced yet.
        </p>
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
        <p className="footer-socials">
          <a href="https://www.linkedin.com/in/mayank-kumar-125222384/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <span aria-hidden="true"> · </span>
          <a href="https://github.com/God-of-Bugs" target="_blank" rel="noopener noreferrer">GitHub</a>
        </p>
      </footer>
    </main>
  );
}

export default function App() {
  const reducedMotion = useMemo(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const isMobile = useMemo(() => window.innerWidth < 700, []);
  const hasWebGL = useMemo(webglSupported, []);

  // phase: 'loading' -> 'gate' -> 'entered'. Reduced-motion skips the gate:
  // content first, no ceremony, no sound unless explicitly toggled on.
  const [phase, setPhase] = useState(reducedMotion ? 'entered' : 'loading');
  const [progress, setProgress] = useState(0); // 0..1, real units below
  const [soundOn, setSoundOn] = useState(false);
  const entered = phase === 'entered';
  const lastMood = useRef(-1);

  // --- Real loading progress: 8 textures + fonts + lazy chunk (2 units).
  useEffect(() => {
    if (!hasWebGL || reducedMotion) return undefined;
    let done = 0;
    const total = POSTER_URLS.length + 1 + 2;
    let cancelled = false;
    const bump = (units = 1) => {
      done += units;
      if (!cancelled) setProgress(Math.min(1, done / total));
    };

    POSTER_URLS.forEach((url) => {
      const img = new Image();
      img.onload = () => bump();
      img.onerror = () => bump(); // a missing texture must not hang the gate
      img.src = url;
    });
    if (document.fonts?.ready) document.fonts.ready.then(() => bump());
    else bump();
    loadJourney().then(() => bump(2)).catch(() => bump(2));

    return () => { cancelled = true; };
  }, [hasWebGL, reducedMotion]);

  useEffect(() => {
    if (phase === 'loading' && progress >= 1) {
      // Small beat so 100% is seen, then the gate replaces the loader.
      const t = window.setTimeout(() => setPhase('gate'), 350);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [phase, progress]);

  // Scroll locked until the gate is passed — the story starts at chapter 1.
  useEffect(() => {
    document.documentElement.style.overflow = entered ? '' : 'hidden';
    if (!entered) window.scrollTo(0, 0);
    return () => { document.documentElement.style.overflow = ''; };
  }, [entered]);

  const enter = useCallback(async (withSound) => {
    setPhase('entered');
    if (withSound) {
      const ok = await ambient.start(); // inside the click = autoplay-safe
      setSoundOn(Boolean(ok));
    } else if (soundOn) {
      // Pill was toggled on behind the gate, then "silently" chosen:
      // the gate choice wins.
      await ambient.stop();
      setSoundOn(false);
    }
  }, [soundOn]);

  const toggleSound = useCallback(async () => {
    if (soundOn) {
      await ambient.stop();
      setSoundOn(false);
    } else {
      const ok = await ambient.start();
      setSoundOn(Boolean(ok));
    }
  }, [soundOn]);

  // Scroll progress -> ambient mood, throttled so we don't spam the
  // audio graph with setTargetAtTime calls every scroll frame.
  const onProgress = useCallback((p) => {
    if (Math.abs(p - lastMood.current) > 0.02) {
      lastMood.current = p;
      ambient.setMood(p);
    }
  }, []);

  if (!hasWebGL) {
    return (
      <FallbackStory reason="This browser could not start WebGL, so here is the story in print." />
    );
  }

  const pct = Math.round(progress * 100);

  return (
    <>
      <JourneyBoundary>
        <Suspense fallback={null}>
          <Journey
            entered={entered}
            reducedMotion={reducedMotion}
            isMobile={isMobile}
            onProgress={onProgress}
          />
        </Suspense>
      </JourneyBoundary>

      {/* Loader + sound gate overlay. The canvas hero renders blurred
          behind it once the chunk lands; before that it is flat noir. */}
      {!entered && (
        <div className="gate" role="dialog" aria-modal="true" aria-label="Enter the story">
          <p className="micro-label gate-kicker">Case File No. 0217 · National Reserve</p>
          {phase === 'loading' ? (
            <>
              <p className="gate-pct" aria-live="polite">{pct}%</p>
              <div className="gate-bar" aria-hidden="true">
                <span style={{ transform: `scaleX(${progress})` }} />
              </div>
              <p className="gate-note">Opening the file — loading evidence…</p>
            </>
          ) : (
            <>
              <h1 className="gate-title">This story has a sound.</h1>
              <p className="gate-note">
                The Last Move — a detective / stealth thriller, in development.
                A low room tone, rain, and a clock that remembers eleven seconds.
              </p>
              <div className="gate-actions">
                <button type="button" className="gate-btn gate-btn-primary" onClick={() => enter(true)}>
                  Enter with sound
                </button>
                <button type="button" className="gate-btn" onClick={() => enter(false)}>
                  Enter silently
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Always-visible sound toggle (also the reduced-motion opt-in). */}
      <button
        type="button"
        className="sound-pill"
        onClick={toggleSound}
        aria-pressed={soundOn}
        aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}
      >
        <span className={`sound-eq ${soundOn ? 'on' : ''}`} aria-hidden="true">
          <i /><i /><i /><i />
        </span>
        SOUND {soundOn ? 'ON' : 'OFF'}
      </button>
    </>
  );
}
