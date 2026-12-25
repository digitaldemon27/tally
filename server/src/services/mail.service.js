import { queueEmail } from '../../services/mailQueue.js';
import { getOnboardingTemplate } from '../templates/onboarding.template.js';
import { getResetPasswordTemplate } from '../templates/resetPassword.template.js';
import { getVerificationTemplate } from '../templates/verification.template.js';

/**
 * Sends a welcome onboarding email to a new user.
 * 
 * @param {string} to - Recipient email
 * @param {Object} variables - Template variables
 * @param {string} variables.name - User's name
 * @param {string} variables.dashboardUrl - Landing page or dashboard URL
 */
export async function sendOnboardingEmail(to, { name, dashboardUrl }) {
  const subject = 'Welcome to Tally! 📊';
  const html = getOnboardingTemplate({ name, dashboardUrl });
  
  return queueEmail({
    to,
    subject,
    html,
    text: `Welcome to Tally, ${name || 'there'}! Relaunch your habits at: ${dashboardUrl}`,
  });
}

/**
 * Sends a password reset email to a user.
 * 
 * @param {string} to - Recipient email
 * @param {Object} variables - Template variables
 * @param {string} variables.name - User's name
 * @param {string} variables.resetUrl - Link to trigger password reset
 */
export async function sendResetPasswordEmail(to, { name, resetUrl }, session) {
  const subject = 'Reset your Tally Password 🔒';
  const html = getResetPasswordTemplate({ name, resetUrl });

  return queueEmail({
    to,
    subject,
    html,
    text: `Hi ${name || 'there'},\n\nUse this link to reset your password: ${resetUrl}\n\nThis link will expire in 60 minutes.`,
  }, session);
}


/**
 * Sends a registration email verification link.
 * 
 * @param {string} to - Recipient email
 * @param {Object} variables - Template variables
 * @param {string} variables.username - User's username
 * @param {string} variables.verificationUrl - Verification link
 */
export async function sendVerificationEmail(to, { username, verificationUrl }) {
  const subject = 'Verify Your Email Address ✉️';
  const html = getVerificationTemplate({ username, verificationUrl });

  return queueEmail({
    to,
    subject,
    html,
    text: `Hi @${username || 'there'},\n\nPlease use this link to complete your Tally registration: ${verificationUrl}\n\nThis link will expire in 15 minutes.`,
  });
}
