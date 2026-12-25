import brevoClient from '../../config/brevo.js';

const senderEmail = process.env.BREVO_SENDER_EMAIL;
const senderName = process.env.BREVO_SENDER_NAME || 'Tally';

export const SENDER = {
  name: senderName,
  email: senderEmail,
};

export { brevoClient };
export default brevoClient;
