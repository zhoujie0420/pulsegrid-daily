import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { getPuzzleNumber, getUtcDayKey } from '../shared/puzzle';

export const Splash = () => {
  const [data, setData] = useState<InitResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/init')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: InitResponse | null) => {
        if (active && d && d.type === 'init') setData(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const dayKey = data?.dayKey ?? getUtcDayKey();
  const puzzleNumber = data?.puzzleNumber ?? getPuzzleNumber(dayKey);
  const username = data?.username ?? context.username ?? 'redditor';
  const streak = data?.userStats.streak ?? 0;
  const solvedToday = data?.solvedCountToday ?? 0;
  const completed = Boolean(data?.todayCompletion);

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-2.5 relative overflow-hidden">
      {/* Subtle radial glow */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 rounded-full bg-orange-500/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-80 h-80 rounded-full bg-cyan-500/15 blur-3xl" />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 backdrop-blur-md p-3.5 shadow-2xl flex flex-col items-center gap-2.5">
        {/* Header Badge */}
        <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider uppercase text-cyan-400 bg-cyan-950/60 border border-cyan-500/30 px-2.5 py-0.5 rounded-full">
          <span>⚡ Daily Circuit #{puzzleNumber}</span>
          <span className="text-slate-500">•</span>
          <span className="text-slate-300">{dayKey}</span>
        </div>

        {/* Title */}
        <div className="text-center space-y-0.5">
          <h1 className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-orange-400 via-amber-300 to-cyan-400 bg-clip-text text-transparent">
            PulseGrid Daily
          </h1>
          <p className="text-xs text-slate-400">
            Rotate conduits to power all <span className="text-amber-300 font-semibold">◆ Relays</span> and hit the{' '}
            <span className="text-orange-400 font-semibold">🎯 Core</span> in Par moves.
          </p>
        </div>

        {/* Mini animated circuit preview */}
        <div className="grid grid-cols-5 gap-1 p-2 rounded-xl bg-slate-950/80 border border-slate-800">
          {[
            '⚡', '━', '┓', '┃', '┛',
            '┃', '┏', '┻', '━', '◆',
            '◆', '┛', '┃', '┏', '┃',
            '┗', '━', '╋', '┛', '┃',
            '━', '┓', '┗', '━', '🎯',
          ].map((glyph, idx) => {
            const lit = [0, 1, 2, 7, 8, 9, 12, 17, 22, 23, 24].includes(idx);
            return (
              <div
                key={idx}
                className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-mono font-bold border ${
                  lit
                    ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-300 shadow-[0_0_8px_rgba(6,182,212,0.3)]'
                    : 'bg-slate-900 border-slate-800 text-slate-600'
                }`}
              >
                {glyph}
              </div>
            );
          })}
        </div>

        {/* Stats Strip */}
        <div className="w-full grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 py-1.5 px-1">
            <div className="text-[10px] text-slate-400">Player</div>
            <div className="text-xs font-bold text-slate-100 truncate px-1">u/{username}</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 py-1.5 px-1">
            <div className="text-[10px] text-slate-400">Streak</div>
            <div className="text-xs font-extrabold text-orange-400">🔥 {streak}d</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 py-1.5 px-1">
            <div className="text-[10px] text-slate-400">Solved Today</div>
            <div className="text-xs font-extrabold text-cyan-400">{solvedToday}</div>
          </div>
        </div>

        {/* CTA Button */}
        <button
          className="w-full py-2.5 px-5 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-[#FF4500] to-orange-500 hover:from-orange-500 hover:to-amber-500 shadow-lg shadow-orange-600/30 cursor-pointer transition-all active:scale-[0.98]"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          {completed
            ? `View Today's Result (${'⭐'.repeat(data?.todayCompletion?.stars ?? 1)}) & Practice`
            : `⚡ Play Daily Puzzle #${puzzleNumber}`}
        </button>

        {/* Top 3 Preview */}
        {data && data.leaderboard.length > 0 && (
          <div className="w-full rounded-xl bg-slate-950/60 border border-slate-800/80 p-2.5 text-xs">
            <div className="text-slate-400 font-semibold mb-1.5 flex justify-between">
              <span>🏆 Today&apos;s Fastest Circuits</span>
              <span>Score</span>
            </div>
            <div className="space-y-1">
              {data.leaderboard.slice(0, 3).map((row, i) => (
                <div key={row.username} className="flex justify-between items-center text-slate-200">
                  <span className="truncate">
                    {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} u/{row.username}
                  </span>
                  <span className="font-mono text-cyan-300 font-semibold">
                    {row.score} pts ({row.moves}/{row.par})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
