import { useEffect, useRef, useState } from 'react';

// Keep scripted travel in step with live OS/browser accessibility changes.
export function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return reduced;
}

export interface SpringPoint {
  x: number;
  y: number;
}

// Critically-damped-ish spring integration for animated SVG polylines.
// Points chase their targets with velocity, overshoot slightly and settle,
// which reads as a plucked string. Reduced motion snaps straight to targets.
export function useSpringPoints(
  targets: SpringPoint[],
  reduced: boolean,
): SpringPoint[] {
  const [points, setPoints] = useState<SpringPoint[]>(targets);
  const velocity = useRef<SpringPoint[]>([]);
  const frame = useRef(0);
  const current = useRef<SpringPoint[]>(targets);
  const goal = useRef<SpringPoint[]>(targets);
  goal.current = targets;
  useEffect(() => {
    if (reduced) {
      current.current = goal.current;
      velocity.current = [];
      setPoints(goal.current);
      return;
    }
    // Grow/shrink the simulated point list to match the new target length,
    // seeding new points at the previous last position so the string appears
    // to extend from its tip.
    const keep = Math.min(current.current.length, goal.current.length);
    current.current = goal.current
      .slice(0, keep)
      .map(
        (_, i) =>
          current.current[i] ?? current.current.at(-1) ?? goal.current[i],
      );
    velocity.current = current.current.map(() => ({ x: 0, y: 0 }));
    cancelAnimationFrame(frame.current);
    const STEP = 1 / 120; // fixed physics step
    const STIFFNESS = 320;
    const DAMPING = 22;
    let last = performance.now();
    let accumulator = 0;
    const tick = (now: number) => {
      accumulator += Math.min((now - last) / 1000, 0.1);
      last = now;
      let settled = true;
      const next = current.current.map((point, i) => {
        const target = goal.current[i];
        if (!target) return point;
        const v = velocity.current[i] ?? { x: 0, y: 0 };
        let { x, y } = point;
        while (accumulator >= STEP) {
          accumulator -= STEP;
          const ax = (target.x - x) * STIFFNESS - v.x * DAMPING;
          const ay = (target.y - y) * STIFFNESS - v.y * DAMPING;
          v.x += ax * STEP;
          v.y += ay * STEP;
          x += v.x * STEP;
          y += v.y * STEP;
          if (
            Math.abs(target.x - x) > 0.05 ||
            Math.abs(target.y - y) > 0.05 ||
            Math.abs(v.x) > 0.05 ||
            Math.abs(v.y) > 0.05
          )
            settled = false;
        }
        velocity.current[i] = v;
        return { x, y };
      });
      if (settled) {
        current.current = goal.current.map((t) => ({ ...t }));
        velocity.current = [];
        setPoints(current.current);
        return;
      }
      current.current = next;
      setPoints(next);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
    // Targets are compared by value; a new array identity every render would
    // otherwise restart the simulation on unrelated re-renders.
  }, [JSON.stringify(targets), reduced]);
  return points;
}
