import redis from '../../config/redisConfig.js';
import User from '../../schema/userSchema.js';
import { cookie } from '../../services/authSession.js';
import { sessionKey } from '../../services/sessionService.js';
import { verifyRefreshToken } from '../../services/tokenService.js';

export async function logoutFromOnedevice(req, res) {
  let decoded;
  try { decoded = verifyRefreshToken(req.cookies.refreshToken); } catch { /* expired */ }
  if (decoded?.sessionId) await redis.del(sessionKey(decoded.sessionId));
  res.clearCookie('refreshToken', cookie).json({success: true});
}

export async function logoutFromAllDevices(req, res) {
  await User.updateOne({_id: req.user.userId}, {$inc: {authVersion: 1}});
  res.clearCookie('refreshToken', cookie).json({success: true});
}
