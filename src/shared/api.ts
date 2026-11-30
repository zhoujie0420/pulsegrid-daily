export type LeaderboardEntry = {
  username: string;
  score: number;
  moves: number;
  par: number;
  elapsedMs: number;
  stars: number;
};

export type UserStats = {
  streak: number;
  bestStreak: number;
  totalSolved: number;
  lastPlayedDay: string | null;
};

export type DailyCompletion = {
  score: number;
  moves: number;
  par: number;
  elapsedMs: number;
  stars: number;
  hintsUsed: number;
  shareGrid: string;
  commentPosted?: boolean;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  dayKey: string;
  puzzleNumber: number;
  solvedCountToday: number;
  userStats: UserStats;
  todayCompletion: DailyCompletion | null;
  leaderboard: LeaderboardEntry[];
};

export type SubmitScoreRequest = {
  dayKey: string;
  moves: number;
  par: number;
  elapsedMs: number;
  hintsUsed: number;
  shareGrid: string;
};

export type SubmitScoreResponse = {
  type: 'submit';
  score: number;
  stars: number;
  rank: number;
  solvedCountToday: number;
  userStats: UserStats;
  leaderboard: LeaderboardEntry[];
};

export type ShareCommentRequest = {
  dayKey: string;
  commentText: string;
};

export type ShareCommentResponse = {
  type: 'share-comment';
  ok: boolean;
  commentId?: string;
  message: string;
};
