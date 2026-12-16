import { useCallback, useEffect, useRef } from 'react';
import { useReducedMotion } from '../lib/motion.ts';
import { feedback } from '../lib/feedback.ts';

// Shared Pick-style tabletop roller for one six-sided die, ported from the
// original app's physics engine (fixed 1/120 s steps, wall restitution, drag,
// and a suspenseful final settle). The authoritative roll value always comes
// from game state; this component only presents it. A spin prop change starts
// a tumble even when the face repeats, and the tumble keeps running when props
// update mid-flight (for example a room snapshot arriving) so the settle can
// always land on the latest authoritative value.
const STEP = 1 / 120;
const RESTITUTION = 0.72;
const DRAG = 0.982;
const REVEAL_DELAY_MS = 850;
const MAX_TUMBLE_MS = 2100;
const DIE_SIZE = 41;
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
const ORIENTATION: Record<number, [number, number]> = {
  1: [0, 0],
  2: [0, -90],
  3: [-90, 0],
  4: [90, 0],
  5: [0, 90],
  6: [0, 180],
};

function face(value: number) {
  return (
    <span className={`arcade-die-face arcade-die-face-${value}`}>
      {Array.from({ length: 9 }, (_, index) => (
        <i
          key={index}
          className={`arcade-pip${PIPS[value].includes(index) ? '' : ' arcade-pip-hidden'}`}
        />
      ))}
    </span>
  );
}

export function Die({ value, spin = 0 }: { value: number; spin?: number }) {
  const reduced = useReducedMotion();
  const arena = useRef<HTMLSpanElement>(null),
    die = useRef<HTMLSpanElement>(null),
    cube = useRef<HTMLSpanElement>(null),
    target = useRef(value),
    rolling = useRef(false),
    frame = useRef(0),
    seen = useRef<{ spin: number; value: number } | null>(null);
  target.current = value;

  // Show the authoritative face centered, without a tumble.
  const showFace = useCallback(() => {
    const stage = arena.current,
      piece = die.current,
      spinning = cube.current;
    if (!stage || !piece || !spinning) return;
    const [rx, ry] = ORIENTATION[target.current];
    spinning.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    piece.style.transform = `translate3d(${stage.clientWidth / 2 - DIE_SIZE / 2}px, ${stage.clientHeight / 2 - DIE_SIZE / 2}px, 0)`;
  }, []);

  const stopTumble = useCallback(() => {
    rolling.current = false;
    cancelAnimationFrame(frame.current);
  }, []);

  // Start a tumble whenever the roll request changes; an in-flight tumble
  // keeps running so its settle uses the latest authoritative value.
  useEffect(() => {
    const stage = arena.current,
      piece = die.current,
      spinning = cube.current;
    if (!stage || !piece || !spinning) return;
    const width = stage.clientWidth,
      height = stage.clientHeight;
    if (!width || !height) return;
    if (reduced) {
      stopTumble();
      showFace();
      seen.current = { spin, value };
      return;
    }
    const first = seen.current === null;
    const changed =
      !first && (seen.current!.spin !== spin || seen.current!.value !== value);
    seen.current = { spin, value };
    if (!changed || rolling.current) {
      if (!changed) showFace();
      return;
    }
    rolling.current = true;
    piece.classList.remove('is-settled');
    const radius = DIE_SIZE * 0.72;
    const body = {
      x: width / 2,
      y: height / 2,
      vx: (Math.random() - 0.5) * 560,
      vy: -(230 + Math.random() * 250),
      rx: Math.random() * 180,
      ry: Math.random() * 180,
      rz: 0,
      angular: (Math.random() - 0.5) * 620,
    };
    let impactAt = 0;
    const audio = feedback.audio;
    void audio
      .prepare()
      .then((ready) => {
        if (ready) audio.rattle();
      })
      .catch(() => {
        /* Audio is optional presentation. */
      });
    let previous = performance.now(),
      elapsed = 0,
      accumulator = 0;
    const revealAt = previous + REVEAL_DELAY_MS;
    const center = `translate3d(${width / 2 - DIE_SIZE / 2}px, ${height / 2 - DIE_SIZE / 2}px, 0)`;
    const step = (now: number) => {
      if (!rolling.current) return;
      const dt = Math.min((now - previous) / 1000, 0.05);
      previous = now;
      elapsed += dt;
      accumulator += dt;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        body.x += body.vx * STEP;
        body.y += body.vy * STEP;
        body.rx += (body.vy / DIE_SIZE) * 180 * STEP;
        body.ry -= (body.vx / DIE_SIZE) * 180 * STEP;
        body.rz += body.angular * STEP;
        body.vx *= DRAG;
        body.vy *= DRAG;
        body.angular *= DRAG * 0.997;
        for (const axis of ['x', 'y'] as const) {
          const limit = axis === 'x' ? width : height;
          if (body[axis] < radius || body[axis] > limit - radius) {
            body[axis] = Math.max(radius, Math.min(limit - radius, body[axis]));
            if (axis === 'x') body.vx *= -RESTITUTION;
            else body.vy *= -RESTITUTION;
            body.angular *= -0.82;
            if (now - impactAt > 42) {
              impactAt = now;
              audio.impact(
                Math.min(1, Math.abs(axis === 'x' ? body.vx : body.vy) / 430),
              );
              feedback.vibrate('light');
            }
          }
        }
      }
      piece.style.transform = `translate3d(${body.x - DIE_SIZE / 2}px, ${body.y - DIE_SIZE / 2}px, 0)`;
      spinning.style.transform = `rotateX(${body.rx}deg) rotateY(${body.ry}deg) rotateZ(${body.rz}deg)`;
      const calm =
        Math.hypot(body.vx, body.vy) < 15 && Math.abs(body.angular) < 22;
      // Hold the tumble until the suspense delay passes or the die settles.
      if ((now < revealAt || !calm) && elapsed < MAX_TUMBLE_MS / 1000) {
        frame.current = requestAnimationFrame(step);
        return;
      }
      rolling.current = false;
      // Settle on the authoritative face with a short, snappy rotation.
      const [rx, ry] = ORIENTATION[target.current];
      const before = spinning.style.transform;
      const rotation = `rotateX(${rx}deg) rotateY(${ry}deg)`;
      spinning.style.transform = rotation;
      piece.style.transform = center;
      try {
        spinning.animate([{ transform: before }, { transform: rotation }], {
          duration: 240,
          easing: 'cubic-bezier(.2,.9,.3,1)',
        });
      } catch {
        /* Web Animations is optional; the final transform is already set. */
      }
      piece.classList.add('is-settled');
      piece.setAttribute('aria-label', `Rolled ${target.current}`);
    };
    frame.current = requestAnimationFrame(step);
  }, [value, spin, reduced, showFace, stopTumble]);

  // Cancel an in-flight tumble only on unmount or when reduced motion turns on.
  useEffect(() => stopTumble, [stopTumble]);

  return (
    <span className="arcade-die-arena" ref={arena} aria-hidden="true">
      <span className="arcade-die" ref={die}>
        <span className="arcade-die-cube" ref={cube}>
          {[1, 2, 3, 4, 5, 6].map(face)}
        </span>
      </span>
    </span>
  );
}
