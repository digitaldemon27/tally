import redis from '../config/redisConfig.js';
import { hashToken } from '../services/tokenService.js';

export const limit = (scope, maximum, seconds, identify = req => req.ip) => async (req, res, next) => {
  const key = 'limit:' + scope + ':' + hashToken(String(identify(req)));
  const hits = await redis.eval(`
    local n = redis.call('INCR', KEYS[1])
    if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
    return n`, {keys: [key], arguments: [String(seconds)]});
  if (hits > maximum) return res.set('Retry-After', String(seconds)).status(429)
    .json({message: 'Too many requests. Please try again later.'});
  next();
};
