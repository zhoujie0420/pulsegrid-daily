import { reddit } from '@devvit/web/server';
import { getPuzzleNumber, getUtcDayKey } from '../../shared/puzzle';

export const createPost = async () => {
  const dayKey = getUtcDayKey();
  const num = getPuzzleNumber(dayKey);
  return await reddit.submitCustomPost({
    title: `⚡ PulseGrid Daily #${num} — Route the Circuit! (${dayKey})`,
  });
};
