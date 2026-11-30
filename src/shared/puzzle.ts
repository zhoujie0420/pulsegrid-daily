export type PipeKind = 'straight' | 'corner' | 'tee' | 'cross' | 'end';
export type NodeRole = 'normal' | 'source' | 'target' | 'relay';

// Bitmask directions: N=1, E=2, S=4, W=8
export const DIR_N = 1;
export const DIR_E = 2;
export const DIR_S = 4;
export const DIR_W = 8;

export type Tile = {
  row: number;
  col: number;
  kind: PipeKind;
  role: NodeRole;
  /** Current rotation in 90-degree clockwise steps: 0, 1, 2, 3 */
  rotation: number;
  /** Solution rotation for hint / par verification */
  solutionRotation: number;
  /** Locked tiles (source/target can also rotate or stay fixed; we keep source & target fixed for crisp readability) */
  locked: boolean;
};

export type DailyPuzzle = {
  dayKey: string;
  puzzleNumber: number;
  size: number;
  par: number;
  tiles: Tile[][];
};

const LAUNCH_EPOCH_UTC = Date.UTC(2026, 10, 11); // Nov 11, 2026 (Hackathon start)

export function getUtcDayKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPuzzleNumber(dayKey: string): number {
  const parts = dayKey.split('-').map(Number);
  const ts = Date.UTC(parts[0] ?? 2026, (parts[1] ?? 11) - 1, parts[2] ?? 11);
  return Math.max(1, Math.floor((ts - LAUNCH_EPOCH_UTC) / 86_400_000) + 1);
}

export function hashStringToSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Base connection bitmask at rotation = 0 */
export function baseMask(kind: PipeKind): number {
  switch (kind) {
    case 'end':
      return DIR_E;
    case 'straight':
      return DIR_N | DIR_S;
    case 'corner':
      return DIR_N | DIR_E;
    case 'tee':
      return DIR_N | DIR_E | DIR_W;
    case 'cross':
      return DIR_N | DIR_E | DIR_S | DIR_W;
  }
}

export function rotateMask(mask: number, steps: number): number {
  const s = ((steps % 4) + 4) % 4;
  let m = mask;
  for (let i = 0; i < s; i++) {
    let next = 0;
    if (m & DIR_N) next |= DIR_E;
    if (m & DIR_E) next |= DIR_S;
    if (m & DIR_S) next |= DIR_W;
    if (m & DIR_W) next |= DIR_N;
    m = next;
  }
  return m;
}

export function getTileMask(tile: Tile): number {
  return rotateMask(baseMask(tile.kind), tile.rotation);
}

function maskToKindAndRotation(mask: number): { kind: PipeKind; rotation: number } {
  const kinds: PipeKind[] = ['end', 'straight', 'corner', 'tee', 'cross'];
  for (const kind of kinds) {
    for (let rot = 0; rot < 4; rot++) {
      if (rotateMask(baseMask(kind), rot) === mask) {
        return { kind, rotation: rot };
      }
    }
  }
  return { kind: 'cross', rotation: 0 };
}

function minClicksToMatch(kind: PipeKind, fromRot: number, targetRot: number): number {
  const targetMask = rotateMask(baseMask(kind), targetRot);
  for (let clicks = 0; clicks < 4; clicks++) {
    if (rotateMask(baseMask(kind), fromRot + clicks) === targetMask) {
      return clicks;
    }
  }
  return 0;
}

type Cell = { r: number; c: number };

const DIRS: Array<{ dr: number; dc: number; bit: number; opp: number }> = [
  { dr: -1, dc: 0, bit: DIR_N, opp: DIR_S },
  { dr: 0, dc: 1, bit: DIR_E, opp: DIR_W },
  { dr: 1, dc: 0, bit: DIR_S, opp: DIR_N },
  { dr: 0, dc: -1, bit: DIR_W, opp: DIR_E },
];

/**
 * Generates a guaranteed-solvable 5x5 PulseGrid puzzle from any deterministic seedKey
 * (e.g., "2026-11-29" for Daily Mode or "practice-12345" for Practice Mode).
 */
export function generatePuzzle(seedKey: string, size = 5): DailyPuzzle {
  const rng = mulberry32(hashStringToSeed(`pulsegrid-v1:${seedKey}`));
  const masks: number[][] = Array.from({ length: size }, () => Array(size).fill(0));
  const visited: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  // Source on left column, Target on right column
  const startRow = Math.floor(rng() * size);
  const start: Cell = { r: startRow, c: 0 };

  // Build a spanning tree using randomized DFS so every cell has clean connectivity
  // and then pick a deep path from start -> target plus 2-3 relay nodes along branches.
  const parent = new Map<string, Cell | null>();
  const depth = new Map<string, number>();
  const keyOf = (c: Cell) => `${c.r},${c.c}`;

  const stack: Cell[] = [start];
  visited[start.r]![start.c] = true;
  parent.set(keyOf(start), null);
  depth.set(keyOf(start), 0);

  while (stack.length > 0) {
    const cur = stack[stack.length - 1]!;
    const neighbors = DIRS.map((d) => ({
      r: cur.r + d.dr,
      c: cur.c + d.dc,
      bit: d.bit,
      opp: d.opp,
    })).filter((n) => n.r >= 0 && n.r < size && n.c >= 0 && n.c < size && !visited[n.r]![n.c]);

    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }

    const pick = neighbors[Math.floor(rng() * neighbors.length)]!;
    visited[pick.r]![pick.c] = true;
    masks[cur.r]![cur.c]! |= pick.bit;
    masks[pick.r]![pick.c]! |= pick.opp;
    parent.set(keyOf(pick), cur);
    depth.set(keyOf(pick), (depth.get(keyOf(cur)) ?? 0) + 1);
    stack.push({ r: pick.r, c: pick.c });
  }

  // Pick target on the right edge (col = size - 1) with maximum path depth from source
  let target: Cell = { r: size - 1, c: size - 1 };
  let maxDepth = -1;
  for (let r = 0; r < size; r++) {
    const d = depth.get(`${r},${size - 1}`) ?? 0;
    if (d > maxDepth) {
      maxDepth = d;
      target = { r, c: size - 1 };
    }
  }

  // Trace main path from source to target
  const mainPath: Cell[] = [];
  let walk: Cell | null | undefined = target;
  while (walk) {
    mainPath.push(walk);
    walk = parent.get(keyOf(walk));
  }
  mainPath.reverse();

  // Pick 3 relay nodes: 1 on main path, 2 on interesting off-path nodes (making T-junctions matter!)
  const relays = new Set<string>();
  if (mainPath.length >= 4) {
    const mid = mainPath[Math.floor(mainPath.length / 2)]!;
    relays.add(keyOf(mid));
  }
  const offCandidates: Cell[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const k = `${r},${c}`;
      if (k === keyOf(start) || k === keyOf(target) || relays.has(k)) continue;
      if ((depth.get(k) ?? 0) >= 3) offCandidates.push({ r, c });
    }
  }
  for (let i = offCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [offCandidates[i], offCandidates[j]] = [offCandidates[j]!, offCandidates[i]!];
  }
  for (const cand of offCandidates.slice(0, 2)) {
    relays.add(keyOf(cand));
  }

  // Prune dead-end branches not needed to reach target or relays? Keep all tiles populated
  // so the 5x5 board looks rich and tactile, and scramble non-locked tiles!
  const tiles: Tile[][] = [];
  let par = 0;

  for (let r = 0; r < size; r++) {
    const row: Tile[] = [];
    for (let c = 0; c < size; c++) {
      const k = `${r},${c}`;
      const role: NodeRole =
        k === keyOf(start)
          ? 'source'
          : k === keyOf(target)
            ? 'target'
            : relays.has(k)
              ? 'relay'
              : 'normal';

      const { kind, rotation: solutionRotation } = maskToKindAndRotation(masks[r]![c]!);
      const locked = role === 'source' || role === 'target';

      let startRotation = solutionRotation;
      if (!locked && kind !== 'cross') {
        // Scramble 75% of rotatable tiles (always scramble relays so player must engage them)
        const shouldScramble = role === 'relay' || rng() < 0.78;
        if (shouldScramble) {
          const period = kind === 'straight' ? 2 : 4;
          const offset = 1 + Math.floor(rng() * (period - 1));
          startRotation = (solutionRotation + offset) % 4;
        }
      }

      par += minClicksToMatch(kind, startRotation, solutionRotation);

      row.push({
        row: r,
        col: c,
        kind,
        role,
        rotation: startRotation,
        solutionRotation,
        locked,
      });
    }
    tiles.push(row);
  }

  return {
    dayKey: seedKey,
    puzzleNumber: seedKey.match(/^\d{4}-\d{2}-\d{2}$/) ? getPuzzleNumber(seedKey) : 0,
    size,
    par: Math.max(1, par),
    tiles,
  };
}

export type PowerEvaluation = {
  powered: Set<string>;
  relaysTotal: number;
  relaysPowered: number;
  targetPowered: boolean;
  solved: boolean;
};

export function evaluatePower(tiles: Tile[][]): PowerEvaluation {
  const size = tiles.length;
  const powered = new Set<string>();
  let source: Cell | null = null;
  let targetKey = '';
  const relayKeys: string[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const t = tiles[r]![c]!;
      if (t.role === 'source') source = { r, c };
      if (t.role === 'target') targetKey = `${r},${c}`;
      if (t.role === 'relay') relayKeys.push(`${r},${c}`);
    }
  }

  if (source) {
    const queue: Cell[] = [source];
    powered.add(`${source.r},${source.c}`);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curMask = getTileMask(tiles[cur.r]![cur.c]!);
      for (const d of DIRS) {
        if (!(curMask & d.bit)) continue;
        const nr = cur.r + d.dr;
        const nc = cur.c + d.dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        const nk = `${nr},${nc}`;
        if (powered.has(nk)) continue;
        const nMask = getTileMask(tiles[nr]![nc]!);
        if (nMask & d.opp) {
          powered.add(nk);
          queue.push({ r: nr, c: nc });
        }
      }
    }
  }

  const relaysPowered = relayKeys.filter((k) => powered.has(k)).length;
  const targetPowered = targetKey !== '' && powered.has(targetKey);
  const solved = targetPowered && relaysPowered === relayKeys.length;

  return {
    powered,
    relaysTotal: relayKeys.length,
    relaysPowered,
    targetPowered,
    solved,
  };
}

export function computeScoreAndStars(
  moves: number,
  par: number,
  elapsedMs: number,
  hintsUsed: number
): { score: number; stars: number } {
  const extraMoves = Math.max(0, moves - par);
  const timePenalty = Math.min(250, Math.floor(elapsedMs / 1000) * 2);
  const movePenalty = extraMoves * 35;
  const hintPenalty = hintsUsed * 100;
  const score = Math.max(100, 1200 - movePenalty - timePenalty - hintPenalty);

  let stars = 1;
  if (extraMoves === 0 && hintsUsed === 0) {
    stars = 3;
  } else if (extraMoves <= 4 && hintsUsed <= 1) {
    stars = 2;
  }
  return { score, stars };
}

export function buildShareGrid(tiles: Tile[][], powered: Set<string>): string {
  return tiles
    .map((row) =>
      row
        .map((t) => {
          const k = `${t.row},${t.col}`;
          if (t.role === 'source') return '⚡';
          if (t.role === 'target') return '🎯';
          if (t.role === 'relay') return powered.has(k) ? '🔶' : '🔸';
          return powered.has(k) ? '🟦' : '⬛';
        })
        .join('')
    )
    .join('\n');
}

export function formatShareComment(params: {
  puzzleNumber: number;
  dayKey: string;
  stars: number;
  score: number;
  moves: number;
  par: number;
  elapsedMs: number;
  streak: number;
  shareGrid: string;
}): string {
  const starStr = '⭐'.repeat(params.stars);
  const sec = (params.elapsedMs / 1000).toFixed(1);
  return [
    `⚡ **PulseGrid Daily #${params.puzzleNumber}** (${params.dayKey})`,
    `${starStr} **${params.score} pts** · ${params.moves}/${params.par} moves · ${sec}s · 🔥 ${params.streak}-day streak`,
    '',
    params.shareGrid,
    '',
    'Can you beat my circuit score? Tap the post above to play!',
  ].join('\n');
}
