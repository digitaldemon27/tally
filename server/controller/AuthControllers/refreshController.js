import { currentSession, issueSession } from '../../services/authSession.js';
import { verifyRefreshToken, hashToken } from '../../services/tokenService.js';

export async function refreshToken(req, res) {
  const token = req.cookies.refreshToken;
  const reject = () => res.status(401).json({message: 'Sign in again'});
  let decoded;
  try { decoded = verifyRefreshToken(token); } catch { return reject(); }
  const session = await currentSession(decoded);
  if (!session || session.record.hashedToken !== hashToken(token)) return reject();
  const accessToken = await issueSession(res, {
    _id: decoded.userId, authVersion: session.record.version
  }, decoded.sessionId, session.raw);
  if (!accessToken) return reject();
  res.json({success: true, accessToken});
}
