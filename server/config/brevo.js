import './env.js';
import { BrevoClient } from '@getbrevo/brevo';

const apiKey = process.env.BREVO_API_KEY;
if (!apiKey || !process.env.BREVO_SENDER_EMAIL) {
  console.warn('Email unavailable. Configure BREVO_API_KEY and BREVO_SENDER_EMAIL.');
}

export const brevoClient = new BrevoClient({apiKey: apiKey || ''});
export { BrevoClient };
export default brevoClient;
