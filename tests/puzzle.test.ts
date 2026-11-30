import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareGrid,
  computeScoreAndStars,
  evaluatePower,
  generatePuzzle,
  getPuzzleNumber,
} from '../src/shared/puzzle.ts';

describe('PulseGrid Daily puzzle engine', () => {
  it('generates identical deterministic puzzles for the same dayKey', () => {
    const a = generatePuzzle('2026-11-29');
    const b = generatePuzzle('2026-11-29');
    assert.deepEqual(a, b);
    assert.equal(a.size, 5);
    assert.ok(a.par >= 1);
    assert.equal(getPuzzleNumber('2026-11-29'), 19);
  });

  it('is guaranteed solvable when every tile is set to its solutionRotation', () => {
    for (const day of ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-08']) {
      const puzzle = generatePuzzle(day);
      const solvedTiles = puzzle.tiles.map((row) =>
        row.map((t) => ({ ...t, rotation: t.solutionRotation }))
      );
      const evalRes = evaluatePower(solvedTiles);
      assert.equal(evalRes.solved, true, `Day ${day} should be solvable`);
      assert.equal(evalRes.targetPowered, true);
      assert.equal(evalRes.relaysPowered, evalRes.relaysTotal);
      assert.ok(evalRes.relaysTotal >= 2);

      const grid = buildShareGrid(solvedTiles, evalRes.powered);
      assert.ok(grid.includes('⚡'));
      assert.ok(grid.includes('🎯'));
    }
  });

  it('awards 3 stars for par moves with 0 hints and penalizes extra moves/hints', () => {
    const perfect = computeScoreAndStars(14, 14, 15_000, 0);
    assert.equal(perfect.stars, 3);
    assert.ok(perfect.score > 1100);

    const withHint = computeScoreAndStars(16, 14, 25_000, 1);
    assert.equal(withHint.stars, 2);
    assert.ok(withHint.score < perfect.score);
  });
});
