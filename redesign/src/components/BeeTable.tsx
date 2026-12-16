import { useEffect, useRef, useState } from 'react';
import type { BeeState } from '../lib/bee.ts';
import { beeProgress, beePuzzle } from '../lib/bee.ts';
import { shuffle } from '../lib/daily.ts';

// Hive cell centers as percentages of the hive box; shared by the trail SVG
// and the swipe hit-test so both stay aligned with the hexagon layout.
const CELLS: [number, number][] = [
  [50, 50],
  [50, 17],
  [80, 33],
  [80, 67],
  [50, 83],
  [20, 67],
  [20, 33],
];
const SWIPE_RADIUS = 46; // percentage-space distance that counts as touching a cell

export function BeeTable({
  state,
  blocked,
  action,
}: {
  state: BeeState;
  blocked: boolean;
  action: (input: unknown) => void;
}) {
  const puzzle = beePuzzle(state.seed),
    progress = beeProgress(state);
  const [word, setWord] = useState(''),
    [outer, setOuter] = useState(() =>
      [...puzzle.letters].filter((c) => c !== puzzle.center),
    ),
    [trail, setTrail] = useState<{ x: number; y: number }[] | null>(null),
    [last, setLast] = useState(-1);
  const hive = useRef<HTMLDivElement>(null);
  const letters = [puzzle.center, ...outer];
  useEffect(() => {
    setWord('');
    setOuter(
      [...beePuzzle(state.seed).letters].filter(
        (c) => c !== beePuzzle(state.seed).center,
      ),
    );
    setTrail(null);
  }, [state.seed]);
  useEffect(() => {
    setWord('');
  }, [state.words.length]);
  // Pointer position in hive-box percentage space, so the trail survives any
  // responsive resize of the hive.
  function pointAt(e: React.PointerEvent): { x: number; y: number } | null {
    const box = hive.current?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return null;
    return {
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    };
  }
  function cellNear(point: { x: number; y: number }): number {
    let best = -1,
      bestDistance = SWIPE_RADIUS;
    CELLS.forEach(([cx, cy], i) => {
      const d = Math.hypot(point.x - cx, point.y - cy);
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    return best;
  }
  function onPointerDown(e: React.PointerEvent) {
    if (blocked || progress.done || e.button !== 0) return;
    const point = pointAt(e);
    const cell = point ? cellNear(point) : -1;
    if (cell < 0) return;
    e.preventDefault();
    hive.current?.setPointerCapture(e.pointerId);
    setLast(cell);
    setTrail([point!]);
    setWord((w) => (w + letters[cell]).slice(0, 40));
  }
  function onPointerMove(e: React.PointerEvent) {
    if (last < 0) return;
    const point = pointAt(e);
    if (!point) return;
    setTrail((t) => [...(t ?? []), point]);
    const cell = cellNear(point);
    // Letters may repeat in a word, but each new hive cell must differ from
    // the previous one, matching the Spelling Bee swipe rule.
    if (cell >= 0 && cell !== last) {
      setLast(cell);
      setWord((w) => (w + letters[cell]).slice(0, 40));
    }
  }
  function endSwipe() {
    setLast(-1);
    setTrail(null);
  }
  return (
    <>
      <p className="challenge-edition">
        {state.date ? `Daily · ${state.date}` : 'Practice'} · {progress.rank}
      </p>
      <h3>
        {progress.score} points · {progress.max} available
      </h3>
      <progress
        aria-label="Hive score"
        value={progress.score}
        max={progress.max}
      />
      <div
        className="bee-hive"
        ref={hive}
        role="group"
        aria-label="Seven letter hive"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endSwipe}
        onPointerCancel={endSwipe}
      >
        <svg
          className="bee-trail"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {trail && trail.length > 1 && (
            <polyline
              points={trail.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
            />
          )}
        </svg>
        {letters.map((letter, i) => (
          <button
            className={`bee-cell bee-cell-${i}${last === i ? ' active' : ''}`}
            key={letter}
            disabled={blocked || progress.done}
            aria-label={i === 0 ? `${letter}, required center letter` : letter}
            onClick={() => setWord((w) => (w + letter).slice(0, 40))}
          >
            {letter}
          </button>
        ))}
      </div>
      <p className="bee-preview" aria-live="polite">
        {word ? (
          <>
            Selected: <b>{word}</b>
          </>
        ) : (
          'Tap letters or swipe across the hive to build a word.'
        )}
      </p>
      {!progress.done && (
        <form
          className="challenge-form"
          onSubmit={(e) => {
            e.preventDefault();
            action({ type: 'word', word });
          }}
        >
          <label>
            Hive word
            <input
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={40}
              value={word}
              disabled={blocked}
              onChange={(e) =>
                setWord(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))
              }
            />
          </label>
          <div className="actions">
            <button
              className="quiet"
              type="button"
              disabled={blocked || !word}
              onClick={() => setWord(word.slice(0, -1))}
            >
              Delete letter
            </button>
            <button
              className="quiet"
              type="button"
              disabled={blocked}
              onClick={() => setOuter(shuffle(outer, Math.random))}
            >
              Shuffle letters
            </button>
            <button className="primary" disabled={blocked || word.length < 4}>
              Submit word
            </button>
          </div>
        </form>
      )}
      <details className="help-card" open>
        <summary>
          Found words ({state.words.length} of {puzzle.words.length})
        </summary>
        <p className="challenge-word-list">
          {[...state.words].sort().join(' · ') ||
            'Your accepted words will appear here.'}
        </p>
      </details>
    </>
  );
}
