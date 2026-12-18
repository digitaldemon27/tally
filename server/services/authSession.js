import redis from '../config/redisConfig.js';
import User from '../schema/userSchema.js';
import { sessionKey, generateSessionId } from './sessionService.js';
import { generateRefreshToken, generateAccessToken, hashToken } from './tokenService.js';

const ttl = 30 * 86400;
export const cookie = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' };

export async function currentSession({userId, sessionId}) {
  if (!userId || !sessionId) return null;
  const raw = await redis.get(sessionKey(sessionId));
  if (!raw) return null;
  const record = JSON.parse(raw);
  if (record.userId !== String(userId) || record.version === undefined) return null;
  const user = await User.findById(userId).select('authVersion is_active').lean();
  return user?.is_active && (user.authVersion ?? 0) === record.version ? {raw, record} : null;
}

export async function issueSession(res, user, sessionId = generateSessionId(), previous = null) {
  const userId = String(user._id);
  const refresh = generateRefreshToken(userId, sessionId);
  const data = JSON.stringify({userId, version: user.authVersion ?? 0, hashedToken: hashToken(refresh)});
  const key = sessionKey(sessionId);
  if (previous) {
    const changed = await redis.eval(`
      if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
      redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
      return 1`, {keys: [key], arguments: [previous, data, String(ttl)]});
    if (!changed) return null;
  } else {
    await redis.set(key, data, {EX: ttl});
  }
  res.cookie('refreshToken', refresh, {...cookie, maxAge: ttl * 1000});
  return generateAccessToken(userId, sessionId);
}
