import jwt from 'jsonwebtoken';
import { currentSession } from '../services/authSession.js';

export async function authenticateJWT(req, res, next) {
  const deny = () => res.status(401).json({success: false, message: 'Sign in again'});
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  if (!match) return deny();
  try {
    req.user = jwt.verify(match[1], process.env.JWT_ACCESS_SECRET, {algorithms: ['HS256']});
  } catch { return deny(); }
  if (!await currentSession(req.user)) return deny();
  next();
}
