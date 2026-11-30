import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  DailyCompletion,
  InitResponse,
  LeaderboardEntry,
  ShareCommentRequest,
  ShareCommentResponse,
  SubmitScoreRequest,
  SubmitScoreResponse,
  UserStats,
} from '../../shared/api';
import {
  computeScoreAndStars,
  getPuzzleNumber,
  getUtcDayKey,
} from '../../shared/puzzle';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

function prevDayKey(dayKey: string): string {
  const parts = dayKey.split('-').map(Number);
  const ts = Date.UTC(parts[0] ?? 2026, (parts[1] ?? 11) - 1, parts[2] ?? 11) - 86_400_000;
  return getUtcDayKey(new Date(ts));
}

async function loadUserStats(username: string): Promise<UserStats> {
  const raw = await redis.hGetAll(`pg:user:${username}`);
  return {
    streak: Number(raw?.streak ?? 0),
    bestStreak: Number(raw?.bestStreak ?? 0),
    totalSolved: Number(raw?.totalSolved ?? 0),
    lastPlayedDay: raw?.lastPlayedDay || null,
  };
}

async function loadLeaderboard(dayKey: string): Promise<LeaderboardEntry[]> {
  const top = await redis.zRange(`pg:lb:${dayKey}`, 0, 9, {
    by: 'rank',
    reverse: true,
  });
  if (!top || top.length === 0) return [];

  const metaAll = await redis.hGetAll(`pg:lbmeta:${dayKey}`);
  return top.map((entry) => {
    let meta: Partial<LeaderboardEntry> = {};
    const raw = metaAll?.[entry.member];
    if (raw) {
      try {
        meta = JSON.parse(raw) as Partial<LeaderboardEntry>;
      } catch {
        // ignore malformed metadata
      }
    }
    return {
      username: entry.member,
      score: Math.round(entry.score),
      moves: meta.moves ?? 0,
      par: meta.par ?? 0,
      elapsedMs: meta.elapsedMs ?? 0,
      stars: meta.stars ?? 1,
    };
  });
}

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required but missing from context' },
      400
    );
  }

  try {
    const dayKey = getUtcDayKey();
    const puzzleNumber = getPuzzleNumber(dayKey);
    const username = (await reddit.getCurrentUsername()) ?? 'redditor';

    const [userStats, todayRaw, solvedCountRaw, leaderboard] = await Promise.all([
      loadUserStats(username),
      redis.get(`pg:done:${dayKey}:${username}`),
      redis.zCard(`pg:lb:${dayKey}`),
      loadLeaderboard(dayKey),
    ]);

    let todayCompletion: DailyCompletion | null = null;
    if (todayRaw) {
      try {
        todayCompletion = JSON.parse(todayRaw) as DailyCompletion;
      } catch {
        todayCompletion = null;
      }
    }

    return c.json<InitResponse>({
      type: 'init',
      postId,
      username,
      dayKey,
      puzzleNumber,
      solvedCountToday: Number(solvedCountRaw ?? 0),
      userStats,
      todayCompletion,
      leaderboard,
    });
  } catch (error) {
    console.error('API Init Error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Initialization failed',
      },
      500
    );
  }
});

api.post('/submit', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }

  try {
    const body = (await c.req.json()) as SubmitScoreRequest;
    const dayKey = body.dayKey || getUtcDayKey();
    const username = (await reddit.getCurrentUsername()) ?? 'redditor';

    const moves = Math.max(1, Math.min(999, Math.round(Number(body.moves) || 1)));
    const par = Math.max(1, Math.min(200, Math.round(Number(body.par) || 1)));
    const elapsedMs = Math.max(500, Math.min(3_600_000, Math.round(Number(body.elapsedMs) || 1000)));
    const hintsUsed = Math.max(0, Math.min(25, Math.round(Number(body.hintsUsed) || 0)));

    const { score, stars } = computeScoreAndStars(moves, par, elapsedMs, hintsUsed);

    const existingRaw = await redis.get(`pg:done:${dayKey}:${username}`);
    const stats = await loadUserStats(username);

    if (!existingRaw) {
      // First completion today: update daily streak and totalSolved
      const yesterday = prevDayKey(dayKey);
      const nextStreak =
        stats.lastPlayedDay === yesterday
          ? stats.streak + 1
          : stats.lastPlayedDay === dayKey
            ? Math.max(1, stats.streak)
            : 1;
      const nextBest = Math.max(stats.bestStreak, nextStreak);
      const nextTotal = stats.totalSolved + 1;

      await redis.hSet(`pg:user:${username}`, {
        streak: String(nextStreak),
        bestStreak: String(nextBest),
        totalSolved: String(nextTotal),
        lastPlayedDay: dayKey,
      });

      const completion: DailyCompletion = {
        score,
        moves,
        par,
        elapsedMs,
        stars,
        hintsUsed,
        shareGrid: body.shareGrid ?? '',
      };

      await Promise.all([
        redis.set(`pg:done:${dayKey}:${username}`, JSON.stringify(completion)),
        redis.zAdd(`pg:lb:${dayKey}`, { member: username, score }),
        redis.hSet(`pg:lbmeta:${dayKey}`, {
          [username]: JSON.stringify({ moves, par, elapsedMs, stars }),
        }),
      ]);
    }

    const [updatedStats, leaderboard, solvedCountRaw] = await Promise.all([
      loadUserStats(username),
      loadLeaderboard(dayKey),
      redis.zCard(`pg:lb:${dayKey}`),
    ]);

    const rankIdx = leaderboard.findIndex((e) => e.username === username);
    const rank = rankIdx >= 0 ? rankIdx + 1 : Math.max(1, Number(solvedCountRaw ?? 1));

    return c.json<SubmitScoreResponse>({
      type: 'submit',
      score,
      stars,
      rank,
      solvedCountToday: Number(solvedCountRaw ?? 1),
      userStats: updatedStats,
      leaderboard,
    });
  } catch (error) {
    console.error('API Submit Error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Submit failed',
      },
      500
    );
  }
});

api.post('/share-comment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }

  try {
    const body = (await c.req.json()) as ShareCommentRequest;
    const text = (body.commentText ?? '').trim().slice(0, 1200);
    if (!text) {
      return c.json<ShareCommentResponse>(
        { type: 'share-comment', ok: false, message: 'Comment text is empty.' },
        400
      );
    }

    const comment = await reddit.submitComment({
      id: postId,
      text,
      runAs: 'USER',
    });

    return c.json<ShareCommentResponse>({
      type: 'share-comment',
      ok: true,
      commentId: comment.id,
      message: 'Posted your spoiler-free circuit card to the thread!',
    });
  } catch (error) {
    console.error('Share comment failed:', error);
    return c.json<ShareCommentResponse>({
      type: 'share-comment',
      ok: false,
      message: 'Could not auto-post comment — copied to clipboard instead!',
    });
  }
});
