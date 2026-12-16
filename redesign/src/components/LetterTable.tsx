import { useEffect, useMemo, useState } from 'react';
import { letterDone, letterPuzzle, letterUsed } from '../lib/letter-boxed.ts';
import { useReducedMotion, useSpringPoints } from '../lib/motion.ts';
import type { LetterState } from '../lib/letter-boxed.ts';
export function LetterTable({
  state,
  blocked,
  action,
}: {
  state: LetterState;
  blocked: boolean;
  action: (input: unknown) => void;
}) {
  const puzzle = letterPuzzle(state.seed),
    used = letterUsed(state),
    done = letterDone(state),
    last = state.words.at(-1)?.at(-1) ?? '';
  const [input, setInput] = useState(last);
  const reduced = useReducedMotion();
  useEffect(() => {
    setInput(last);
  }, [state.seed, state.words.length, last]);
  function point(letter: string) {
    const side = puzzle.sides.findIndex((value) => value.includes(letter));
    if (side < 0) return null;
    const position = 26 + puzzle.sides[side].indexOf(letter) * 24;
    return side === 0
      ? `${position},0`
      : side === 1
        ? `100,${position}`
        : side === 2
          ? `${position},100`
          : `0,${position}`;
  }
  // The in-progress chain is a spring-simulated string: each new letter is a
  // new anchor the trailing points chase, giving the polyline a plucked feel.
  const targets = useMemo(
    () =>
      [...input]
        .map(point)
        .filter((v): v is string => v !== null)
        .map((v) => {
          const [x, y] = v.split(',').map(Number);
          return { x, y };
        }),
    [input, puzzle],
  );
  const spring = useSpringPoints(targets, reduced);
  return (
    <>
      <p className="challenge-edition">
        {state.date ? `Daily · ${state.date}` : 'Practice'} · {used.size} of 12
        letters · {state.words.length} words
      </p>
      <div
        className="letter-square"
        role="group"
        aria-label="Letters around the square"
      >
        <svg
          className="letter-paths"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {state.words.map((word, index) => (
            <polyline
              key={index}
              className="found-line"
              points={[...word].map(point).filter(Boolean).join(' ')}
            />
          ))}
          {spring.length > 1 && (
            <polyline
              className="active-line"
              points={spring.map((p) => `${p.x},${p.y}`).join(' ')}
            />
          )}
        </svg>
        {puzzle.sides.map((side, i) => (
          <div
            className={`letter-side letter-side-${i}`}
            key={i}
            aria-label={`Side ${i + 1}`}
            role="group"
          >
            {[...side].map((letter) => (
              <button
                className={`${used.has(letter) ? 'used' : ''} ${input.includes(letter) ? 'selected' : ''}`}
                aria-pressed={input.includes(letter)}
                key={letter}
                disabled={blocked || done}
                aria-label={`${letter}, side ${i + 1}${used.has(letter) ? ', used' : ''}`}
                onClick={() =>
                  setInput((value) => (value + letter).slice(0, 40))
                }
              >
                {letter}
              </button>
            ))}
          </div>
        ))}
        <span className="letter-square-center" aria-hidden="true">
          {used.size}/12
        </span>
      </div>
      {!done && (
        <form
          className="challenge-form"
          onSubmit={(e) => {
            e.preventDefault();
            action({ type: 'word', word: input });
          }}
        >
          <label>
            Chain word{last ? ` · start with ${last}` : ''}
            <input
              aria-label="Chain word"
              autoComplete="off"
              maxLength={40}
              value={input}
              disabled={blocked}
              onChange={(e) =>
                setInput(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))
              }
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="quiet"
              disabled={blocked}
              onClick={() => setInput(last)}
            >
              Clear word
            </button>
            <button
              type="button"
              className="quiet"
              disabled={blocked || !state.words.length}
              onClick={() => action({ type: 'undo' })}
            >
              Undo word
            </button>
            <button className="primary" disabled={blocked || input.length < 3}>
              Submit word
            </button>
          </div>
        </form>
      )}
      <ol className="letter-chain" aria-label="Word chain">
        {state.words.map((word, i) => (
          <li key={i}>{word}</li>
        ))}
      </ol>
      <p>
        Try to cover the square in two words. Any complete legal chain wins.
      </p>
    </>
  );
}
