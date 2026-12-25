import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Resolve relative to the backend, preserving explicit deployment settings.
if (process.env.NODE_ENV !== "production") dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

if (process.env.NODE_ENV === 'production') {
  if (!process.env.FRONTEND_URL && process.env.RENDER_EXTERNAL_URL) {
    process.env.FRONTEND_URL = new URL(process.env.RENDER_EXTERNAL_URL).origin;
  }
  const required = ['FRONTEND_URL','MONGODB_URL','REDIS_URL','JWT_ACCESS_SECRET','JWT_REFRESH_SECRET',
    'BREVO_API_KEY','BREVO_SENDER_EMAIL','GEMINI_API_KEY'];
  const missing = required.filter(key=>!process.env[key]?.trim());
  if (missing.length) throw Error('Missing production settings: '+missing.join(', '));
  const origin = new URL(process.env.FRONTEND_URL);
  if (origin.protocol !== 'https:' || origin.origin !== process.env.FRONTEND_URL) {
    throw Error('FRONTEND_URL must be an HTTPS origin without a path or trailing slash');
  }
}
