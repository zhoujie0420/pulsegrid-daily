import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  InitResponse,
  LeaderboardEntry,
  ShareCommentResponse,
  SubmitScoreResponse,
  UserStats,
} from '../shared/api';
import {
  buildShareGrid,
  computeScoreAndStars,
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  evaluatePower,
  formatShareComment,
  generatePuzzle,
  getTileMask,
  getUtcDayKey,
  type DailyPuzzle,
  type Tile,
} from '../shared/puzzle';

// Lightweight Web Audio synth (zero external asset dependencies)
function playTone(freq: number, duration = 0.07, type: OscillatorType = 'triangle', muted = false) {
  if (muted) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    setTimeout(() => void ctx.close(), Math.ceil(duration * 1000) + 50);
  } catch {
    // ignore audio errors in headless/restricted environments
  }
}

function playWinChime(muted: boolean) {
  if (muted) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    setTimeout(() => playTone(f, 0.16, 'sine', false), i * 85);
  });
}

function TileSvg({ tile, powered, hinted }: { tile: Tile; powered: boolean; hinted: boolean }) {
  const mask = getTileMask(tile);
  const stroke = powered ? '#22d3ee' : hinted ? '#fbbf24' : '#475569';
  const glow = powered ? '#ff4500' : '#0f172a';
  const w = 12;

  return (
    <svg viewBox="0 0 100 100" className={`w-full h-full ${powered ? 'circuit-powered' : ''}`}>
      {/* Base circuit arms */}
      {Boolean(mask & DIR_N) && (
        <line x1="50" y1="50" x2="50" y2="0" stroke={stroke} strokeWidth={w} strokeLinecap="round" />
      )}
      {Boolean(mask & DIR_E) && (
        <line x1="50" y1="50" x2="100" y2="50" stroke={stroke} strokeWidth={w} strokeLinecap="round" />
      )}
      {Boolean(mask & DIR_S) && (
        <line x1="50" y1="50" x2="50" y2="100" stroke={stroke} strokeWidth={w} strokeLinecap="round" />
      )}
      {Boolean(mask & DIR_W) && (
        <line x1="50" y1="50" x2="0" y2="50" stroke={stroke} strokeWidth={w} strokeLinecap="round" />
      )}

      {/* Inner bright energy core when powered */}
      {powered && Boolean(mask & DIR_N) && (
        <line x1="50" y1="50" x2="50" y2="0" stroke="#e0f2fe" strokeWidth={4} strokeLinecap="round" />
      )}
      {powered && Boolean(mask & DIR_E) && (
        <line x1="50" y1="50" x2="100" y2="50" stroke="#e0f2fe" strokeWidth={4} strokeLinecap="round" />
      )}
      {powered && Boolean(mask & DIR_S) && (
        <line x1="50" y1="50" x2="50" y2="100" stroke="#e0f2fe" strokeWidth={4} strokeLinecap="round" />
      )}
      {powered && Boolean(mask & DIR_W) && (
        <line x1="50" y1="50" x2="0" y2="50" stroke="#e0f2fe" strokeWidth={4} strokeLinecap="round" />
      )}

      {/* Center hub / role indicator */}
      {tile.role === 'source' && (
        <>
          <circle cx="50" cy="50" r="24" fill="#ff4500" stroke="#fed7aa" strokeWidth="4" />
          <text x="50" y="59" textAnchor="middle" fontSize="28" fill="#ffffff">
            ⚡
          </text>
        </>
      )}
      {tile.role === 'target' && (
        <>
          <circle
            cx="50"
            cy="50"
            r="24"
            fill={powered ? '#10b981' : '#1e293b'}
            stroke={powered ? '#a7f3d0' : '#fb923c'}
            strokeWidth="4"
          />
          <text x="50" y="59" textAnchor="middle" fontSize="26">
            🎯
          </text>
        </>
      )}
      {tile.role === 'relay' && (
        <polygon
          points="50,26 74,50 50,74 26,50"
          fill={powered ? '#f59e0b' : '#1e293b'}
          stroke={powered ? '#fef3c7' : '#f59e0b'}
          strokeWidth="4"
        />
      )}
      {tile.role === 'normal' && (
        <circle cx="50" cy="50" r="9" fill={powered ? '#22d3ee' : '#334155'} stroke={glow} strokeWidth="2" />
      )}
    </svg>
  );
}

export const App = () => {
  const [mode, setMode] = useState<'daily' | 'practice'>('daily');
  const [practiceNonce, setPracticeNonce] = useState(1);
  const [dayKey, setDayKey] = useState(() => getUtcDayKey());
  const [username, setUsername] = useState('redditor');
  const [solvedCountToday, setSolvedCountToday] = useState(0);
  const [userStats, setUserStats] = useState<UserStats>({
    streak: 0,
    bestStreak: 0,
    totalSolved: 0,
    lastPlayedDay: null,
  });
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [alreadySolvedDaily, setAlreadySolvedDaily] = useState(false);

  const [puzzle, setPuzzle] = useState<DailyPuzzle>(() => generatePuzzle(getUtcDayKey()));
  const [tiles, setTiles] = useState<Tile[][]>(() => puzzle.tiles);
  const [moves, setMoves] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintCell, setHintCell] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [won, setWon] = useState(false);
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [finalStars, setFinalStars] = useState<number>(3);
  const [finalRank, setFinalRank] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [tab, setTab] = useState<'play' | 'leaderboard'>('play');
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const submittedRef = useRef(false);

  // Load Devvit server state on mount
  useEffect(() => {
    let active = true;
    fetch('/api/init')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: InitResponse | null) => {
        if (!active || !d || d.type !== 'init') return;
        setDayKey(d.dayKey);
        setUsername(d.username);
        setSolvedCountToday(d.solvedCountToday);
        setUserStats(d.userStats);
        setLeaderboard(d.leaderboard);

        const daily = generatePuzzle(d.dayKey);
        setPuzzle(daily);
        if (d.todayCompletion) {
          setAlreadySolvedDaily(true);
          setTiles(daily.tiles.map((row) => row.map((t) => ({ ...t, rotation: t.solutionRotation }))));
          setMoves(d.todayCompletion.moves);
          setElapsedMs(d.todayCompletion.elapsedMs);
          setHintsUsed(d.todayCompletion.hintsUsed);
          setFinalScore(d.todayCompletion.score);
          setFinalStars(d.todayCompletion.stars);
          setWon(true);
          submittedRef.current = true;
        } else {
          setTiles(daily.tiles);
        }
      })
      .catch(() => {
        // Offline / standalone preview fallback works seamlessly
      });
    return () => {
      active = false;
    };
  }, []);

  // Live timer while playing
  useEffect(() => {
    if (!startedAt || won) return;
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => window.clearInterval(id);
  }, [startedAt, won]);

  const power = useMemo(() => evaluatePower(tiles), [tiles]);

  const startMode = useCallback(
    (nextMode: 'daily' | 'practice', nonce = practiceNonce) => {
      const seed = nextMode === 'daily' ? dayKey : `practice-${dayKey}-${nonce}`;
      const p = generatePuzzle(seed);
      setMode(nextMode);
      setPuzzle(p);
      setTiles(p.tiles);
      setMoves(0);
      setHintsUsed(0);
      setHintCell(null);
      setElapsedMs(0);
      setStartedAt(null);
      setWon(false);
      setFinalScore(null);
      setFinalRank(null);
      setShareStatus(null);
      submittedRef.current = false;
      setTab('play');
    },
    [dayKey, practiceNonce]
  );

  const handleRotate = useCallback(
    (r: number, c: number) => {
      if (won) return;
      const targetTile = tiles[r]?.[c];
      if (!targetTile || targetTile.locked) return;

      const now = Date.now();
      const effectiveStart = startedAt ?? now;
      if (!startedAt) setStartedAt(now);

      const nextTiles = tiles.map((row, ri) =>
        row.map((t, ci) => (ri === r && ci === c ? { ...t, rotation: (t.rotation + 1) % 4 } : t))
      );
      const nextMoves = moves + 1;
      setTiles(nextTiles);
      setMoves(nextMoves);
      if (hintCell === `${r},${c}`) setHintCell(null);

      const nextEval = evaluatePower(nextTiles);
      if (nextEval.solved) {
        const finalElapsed = Math.max(500, now - effectiveStart);
        setElapsedMs(finalElapsed);
        setWon(true);
        playWinChime(muted);

        const { score, stars } = computeScoreAndStars(nextMoves, puzzle.par, finalElapsed, hintsUsed);
        setFinalScore(score);
        setFinalStars(stars);

        if (mode === 'daily' && !submittedRef.current) {
          submittedRef.current = true;
          const shareGrid = buildShareGrid(nextTiles, nextEval.powered);
          fetch('/api/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dayKey,
              moves: nextMoves,
              par: puzzle.par,
              elapsedMs: finalElapsed,
              hintsUsed,
              shareGrid,
            }),
          })
            .then((res) => (res.ok ? res.json() : null))
            .then((d: SubmitScoreResponse | null) => {
              if (!d || d.type !== 'submit') return;
              setFinalScore(d.score);
              setFinalStars(d.stars);
              setFinalRank(d.rank);
              setSolvedCountToday(d.solvedCountToday);
              setUserStats(d.userStats);
              setLeaderboard(d.leaderboard);
              setAlreadySolvedDaily(true);
            })
            .catch(() => {});
        }
      } else {
        const gainedPower = nextEval.powered.size > power.powered.size;
        playTone(gainedPower ? 580 : 320, 0.06, 'triangle', muted);
      }
    },
    [won, tiles, startedAt, moves, hintCell, muted, puzzle.par, hintsUsed, mode, dayKey, power.powered.size]
  );

  const handleHint = () => {
    if (won) return;
    // Find a misaligned rotatable tile (prefer relay first)
    const candidates: Tile[] = [];
    for (const row of tiles) {
      for (const t of row) {
        if (t.locked || t.kind === 'cross') continue;
        const curMask = getTileMask(t);
        const solMask = getTileMask({ ...t, rotation: t.solutionRotation });
        if (curMask !== solMask) candidates.push(t);
      }
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => (a.role === 'relay' ? -1 : b.role === 'relay' ? 1 : 0));
    const pick = candidates[0]!;
    setHintsUsed((h) => h + 1);
    setHintCell(`${pick.row},${pick.col}`);
    playTone(440, 0.09, 'sine', muted);
  };

  const shareText = useMemo(() => {
    const shareGrid = buildShareGrid(tiles, power.powered);
    return formatShareComment({
      puzzleNumber: puzzle.puzzleNumber || 1,
      dayKey,
      stars: finalStars,
      score: finalScore ?? 1000,
      moves,
      par: puzzle.par,
      elapsedMs,
      streak: Math.max(1, userStats.streak),
      shareGrid,
    });
  }, [tiles, power.powered, puzzle.puzzleNumber, puzzle.par, dayKey, finalStars, finalScore, moves, elapsedMs, userStats.streak]);

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setShareStatus('Copied spoiler-free circuit card to clipboard!');
    } catch {
      setShareStatus('Select and copy your card below.');
    }
  };

  const handlePostRedditComment = async () => {
    setSharing(true);
    setShareStatus(null);
    try {
      const res = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayKey, commentText: shareText }),
      });
      const data = (await res.json()) as ShareCommentResponse;
      setShareStatus(data.message);
      if (!data.ok) {
        await navigator.clipboard.writeText(shareText).catch(() => {});
      }
    } catch {
      await navigator.clipboard.writeText(shareText).catch(() => {});
      setShareStatus('Copied card to clipboard — paste it in the comments!');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col items-center p-3 sm:p-4 select-none">
      {/* Top Bar */}
      <div className="w-full max-w-md flex items-center justify-between gap-2 mb-3">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-lg font-extrabold bg-gradient-to-r from-orange-400 to-cyan-400 bg-clip-text text-transparent">
              ⚡ PulseGrid
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 border border-cyan-500/30">
              {mode === 'daily' ? `Daily #${puzzle.puzzleNumber}` : `Practice #${practiceNonce}`}
            </span>
          </div>
          <div className="text-[11px] text-slate-400">
            u/{username} · 🔥 {userStats.streak}d streak · {solvedCountToday} solved today
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setTab(tab === 'play' ? 'leaderboard' : 'play')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
              tab === 'leaderboard'
                ? 'bg-orange-500/20 border-orange-400 text-orange-300'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            🏆 Ranks
          </button>
          <button
            onClick={() => setMuted((m) => !m)}
            className="px-2 py-1.5 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-300 hover:border-slate-500 cursor-pointer"
            title={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="w-full max-w-md grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800 mb-3">
        <button
          onClick={() => {
            if (mode !== 'daily') startMode('daily');
          }}
          className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
            mode === 'daily'
              ? 'bg-[#FF4500] text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          📅 Daily Challenge {alreadySolvedDaily ? '✓' : ''}
        </button>
        <button
          onClick={() => {
            const next = mode === 'practice' ? practiceNonce + 1 : practiceNonce;
            setPracticeNonce(next);
            startMode('practice', next);
          }}
          className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
            mode === 'practice'
              ? 'bg-cyan-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          ♾️ {mode === 'practice' ? 'New Practice Grid' : 'Unlimited Practice'}
        </button>
      </div>

      {tab === 'leaderboard' ? (
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-100">
              🏆 Daily #{puzzle.puzzleNumber} Leaderboard
            </h2>
            <span className="text-xs text-slate-400">{dayKey}</span>
          </div>

          {leaderboard.length === 0 ? (
            <div className="text-center py-8 text-sm text-slate-400">
              No circuits completed yet today — be the first to claim #1! ⚡
            </div>
          ) : (
            <div className="space-y-1.5">
              {leaderboard.map((row, idx) => (
                <div
                  key={row.username}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs ${
                    row.username === username
                      ? 'bg-cyan-950/50 border-cyan-500/50'
                      : 'bg-slate-950/60 border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-slate-400 w-5">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                    </span>
                    <span className="font-semibold text-slate-100 truncate">u/{row.username}</span>
                    <span>{'⭐'.repeat(row.stars)}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono shrink-0">
                    <span className="text-slate-400">
                      {row.moves}/{row.par}m · {(row.elapsedMs / 1000).toFixed(1)}s
                    </span>
                    <span className="font-bold text-cyan-300">{row.score}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            onClick={() => setTab('play')}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
          >
            Back to Grid
          </button>
        </div>
      ) : (
        <div className="w-full max-w-md flex flex-col items-center gap-3">
          {/* HUD */}
          <div className="w-full grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-xl bg-slate-900 border border-slate-800 py-1.5 px-1">
              <div className="text-[10px] uppercase text-slate-400">Moves / Par</div>
              <div
                className={`text-sm font-mono font-bold ${
                  moves <= puzzle.par ? 'text-cyan-300' : 'text-amber-400'
                }`}
              >
                {moves} / {puzzle.par}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900 border border-slate-800 py-1.5 px-1">
              <div className="text-[10px] uppercase text-slate-400">Relays</div>
              <div className="text-sm font-mono font-bold text-amber-300">
                ◆ {power.relaysPowered}/{power.relaysTotal}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900 border border-slate-800 py-1.5 px-1">
              <div className="text-[10px] uppercase text-slate-400">Time</div>
              <div className="text-sm font-mono font-bold text-slate-200">
                {(elapsedMs / 1000).toFixed(1)}s
              </div>
            </div>
            <div className="rounded-xl bg-slate-900 border border-slate-800 py-1.5 px-1">
              <div className="text-[10px] uppercase text-slate-400">Core</div>
              <div
                className={`text-sm font-bold ${
                  power.targetPowered ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {power.targetPowered ? 'ONLINE' : 'OFF'}
              </div>
            </div>
          </div>

          {/* 5x5 Interactive Circuit Board */}
          <div className="w-full aspect-square max-w-[360px] p-2.5 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl grid grid-cols-5 gap-1.5">
            {tiles.map((row, r) =>
              row.map((tile, c) => {
                const key = `${r},${c}`;
                const isPowered = power.powered.has(key);
                const isHinted = hintCell === key;
                return (
                  <button
                    key={key}
                    disabled={tile.locked || won}
                    onClick={() => handleRotate(r, c)}
                    aria-label={`Row ${r + 1} Col ${c + 1} ${tile.role} ${tile.kind}`}
                    className={`tile-btn relative aspect-square rounded-xl border flex items-center justify-center p-0.5 ${
                      tile.locked
                        ? 'bg-slate-950 border-orange-500/50 cursor-default'
                        : isHinted
                          ? 'bg-amber-500/20 border-amber-400 ring-2 ring-amber-400/60 cursor-pointer'
                          : isPowered
                            ? 'bg-cyan-950/40 border-cyan-500/50 hover:border-cyan-300 cursor-pointer'
                            : 'bg-slate-950/90 border-slate-800 hover:border-slate-600 cursor-pointer'
                    }`}
                  >
                    <TileSvg tile={tile} powered={isPowered} hinted={isHinted} />
                  </button>
                );
              })
            )}
          </div>

          {/* Action Controls */}
          {!won ? (
            <div className="w-full max-w-[360px] flex items-center justify-between gap-2">
              <button
                onClick={handleHint}
                className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-300 cursor-pointer"
              >
                💡 Hint (-100 pts)
              </button>
              <button
                onClick={() => startMode(mode, practiceNonce)}
                className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                ↺ Reset Grid
              </button>
            </div>
          ) : (
            /* Victory & Reddit Comment Share Card */
            <div className="w-full max-w-[360px] rounded-2xl bg-gradient-to-b from-slate-900 to-slate-950 border border-emerald-500/40 p-4 space-y-3 shadow-xl">
              <div className="text-center space-y-1">
                <div className="text-2xl">{'⭐'.repeat(finalStars)}</div>
                <h3 className="text-lg font-extrabold text-emerald-400">
                  Circuit Synchronized!
                </h3>
                <p className="text-xs text-slate-300">
                  <strong className="text-cyan-300">{finalScore} pts</strong> · {moves}/{puzzle.par}{' '}
                  moves · {(elapsedMs / 1000).toFixed(1)}s
                  {finalRank ? ` · Rank #${finalRank}` : ''}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {mode === 'daily' && (
                  <button
                    disabled={sharing}
                    onClick={handlePostRedditComment}
                    className="py-2.5 px-3 rounded-xl bg-[#FF4500] hover:bg-orange-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {sharing ? 'Posting…' : '💬 Post to Comments'}
                  </button>
                )}
                <button
                  onClick={handleCopyShare}
                  className={`${
                    mode === 'daily' ? '' : 'col-span-2'
                  } py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold cursor-pointer`}
                >
                  📋 Copy Emoji Card
                </button>
              </div>

              {shareStatus && (
                <div className="text-center text-[11px] text-cyan-300 font-medium">{shareStatus}</div>
              )}

              <button
                onClick={() => {
                  const next = practiceNonce + 1;
                  setPracticeNonce(next);
                  startMode('practice', next);
                }}
                className="w-full py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-300 text-xs font-bold cursor-pointer"
              >
                ♾️ Play Another Practice Grid
              </button>
            </div>
          )}

          {/* Legend */}
          <div className="text-[11px] text-slate-500 text-center">
            Tap any tile to rotate 90° · Power ⚡ → all ◆ Relays → 🎯 Core
          </div>
        </div>
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
