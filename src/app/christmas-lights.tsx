"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import styles from "./christmas-lights.module.css";
import { useReducedMotion } from "./reduced-motion";

// New York is on EST throughout this window. The end is exclusive.
const startsAt = Date.parse("2026-12-22T00:00:00-05:00");
const endsAt = Date.parse("2026-12-27T00:00:00-05:00");
const maxTimeout = 2_147_483_647;
const accumulationDuration = 10_000;

function getSnapshot() {
  const now = Date.now();
  return now >= startsAt && now < endsAt;
}

const getServerSnapshot = () => false;

function subscribe(onChange: () => void) {
  let timer: number | undefined;

  function refresh() {
    window.clearTimeout(timer);
    const now = Date.now();
    if (now < endsAt) {
      const boundary = now < startsAt ? startsAt : endsAt;
      timer = window.setTimeout(refresh, Math.min(boundary - now, maxTimeout));
    }
    onChange();
  }

  refresh();
  window.addEventListener("pageshow", refresh);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);

  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("pageshow", refresh);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

const snowflakes = [
  [3, 13, 4, 13, 12],
  [14, 36, 3, 16, -9],
  [25, 8, 5, 12, 19],
  [34, 70, 3, 15, -11],
  [48, 22, 4, 17, 14],
  [60, 6, 3, 14, 7],
  [72, 39, 5, 16, -18],
  [83, 14, 3, 13, 13],
  [94, 63, 4, 11, -8],
  [97, 27, 5, 15, -12],
  [5, 61, 3, 12, 18],
  [11, 48, 5, 17, -13],
  [19, 78, 4, 16, 9],
  [31, 26, 3, 13, -13],
  [41, 48, 3, 14, 15],
  [55, 54, 4, 16, -12],
  [65, 76, 3, 11, 10],
  [76, 21, 4, 15, -15],
  [88, 45, 3, 14, 17],
  [95, 84, 5, 12, -14],
  [8, 77, 4, 13, 11],
  [91, 9, 3, 17, -9],
] as const;

function flakeOpacity(index: number) {
  if ((index + 1) % 5 === 0) return 0.92;
  if ((index + 1) % 3 === 0) return 0.88;
  return 0.7;
}

function Snowfall({ paused }: { paused: boolean }) {
  const snowRef = useRef<HTMLDivElement>(null);
  const snowbankRef = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const snowbank = snowbankRef.current;
    if (!snowbank || snowbank.hidden) return;

    const listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal };
    const dismiss = () => {
      snowbank.hidden = true;
      listeners.abort();
    };

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && (event.deltaX !== 0 || event.deltaY !== 0)) {
        dismiss();
      }
    };

    window.addEventListener("wheel", onWheel, options);
    window.addEventListener("scroll", dismiss, options);

    return () => listeners.abort();
  }, []);

  useEffect(() => {
    const container = snowRef.current;
    const snowbank = snowbankRef.current;
    if (!container || !snowbank || reducedMotion) return;
    const snow = container;
    const bank = snowbank;

    const flakes = Array.from(snow.children) as HTMLElement[];
    const mobile = window.matchMedia("(max-width: 639px)");
    let height = snow.clientHeight;
    let accumulation = 0;
    let inView = true;
    let pageActive = true;
    let frame: number | undefined;
    let lastTimestamp: number | undefined;

    function paint() {
      const step = mobile.matches ? 2 : 1;
      for (let index = 0; index < flakes.length; index += step) {
        const [, phase, , duration, drift] = snowflakes[index];
        const progress = (phase / 100 + elapsed.current / (duration * 1000)) % 1;
        const x = Math.sin(progress * 2 * Math.PI) * drift;
        const y = -24 + (height + 48) * progress;
        const fade = Math.min(1, progress / 0.08, (1 - progress) / 0.08);
        flakes[index].style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
        flakes[index].style.opacity = (flakeOpacity(index) * fade).toFixed(3);
      }
    }

    function canAnimate() {
      return !paused && pageActive && !document.hidden && inView && getSnapshot();
    }

    function stop() {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      frame = undefined;
      lastTimestamp = undefined;
    }

    function tick(timestamp: number) {
      frame = undefined;
      if (!canAnimate()) {
        stop();
        return;
      }

      if (lastTimestamp !== undefined) {
        // Discard excess time on long frames so recovery never jumps ahead.
        elapsed.current += Math.min(50, Math.max(0, timestamp - lastTimestamp));
      }
      lastTimestamp = timestamp;
      paint();
      if (!bank.hidden && accumulation < 1) {
        accumulation = Math.min(1, elapsed.current / accumulationDuration);
        bank.style.transform = `scaleY(${accumulation})`;
      }
      frame = window.requestAnimationFrame(tick);
    }

    function sync() {
      if (!canAnimate()) {
        stop();
      } else if (frame === undefined) {
        frame = window.requestAnimationFrame(tick);
      }
    }

    function measure() {
      height = snow.clientHeight;
      paint();
    }

    function pageHide() {
      pageActive = false;
      sync();
    }

    function pageShow() {
      pageActive = true;
      sync();
    }

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(snow);
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    intersectionObserver.observe(snow);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", pageHide);
    window.addEventListener("pageshow", pageShow);
    mobile.addEventListener("change", paint);

    snow.dataset.animated = "true";
    paint();
    sync();

    return () => {
      stop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener("pageshow", pageShow);
      mobile.removeEventListener("change", paint);
    };
  }, [paused, reducedMotion]);

  return (
    <>
      <div ref={snowRef} className={styles.snow} data-paused={paused}>
        {snowflakes.map(([left, phase, size], index) => (
          <span
            key={left}
            className={styles.flake}
            style={{
              "--flake-x": `${left}%`,
              "--flake-y": `${phase}%`,
              "--flake-size": `${size}px`,
              "--flake-opacity": flakeOpacity(index),
            } as CSSProperties}
          />
        ))}
      </div>
      <div ref={snowbankRef} className={styles.snowbank} />
    </>
  );
}

export function ChristmasLights() {
  const visible = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [paused, setPaused] = useState(false);

  if (!visible) return null;

  return (
    <>
      <div className={styles.decorations} aria-hidden="true">
        <div className={`${styles.swag} ${styles.left}`} />
        <div className={`${styles.swag} ${styles.right}`} />
        <div className={styles.garland} />
        <div className={styles.bow} />
        <Snowfall paused={paused} />
      </div>
      <button
        className={styles.snowToggle}
        type="button"
        onClick={() => setPaused((current) => !current)}
      >
        {paused ? "Resume snow" : "Pause snow"}
      </button>
    </>
  );
}

export function ChristmasButtonBow() {
  const visible = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return visible ? (
    <span className={styles.buttonBow} aria-hidden="true" />
  ) : null;
}
