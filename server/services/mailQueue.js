import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { clusterConnection } from '../config/dbConfig.js';
import brevoClient from '../config/brevo.js';
import { SENDER } from '../src/config/mail.config.js';
export async function sendEmail({ to, subject, html, text }) {
  if (!process.env.BREVO_API_KEY || !SENDER.email) {
    const errorMsg = '❌ Cannot send email: Brevo client is not configured (missing Brevo key or sender).';
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  const recipients = Array.isArray(to) ? to.map(e => ({ email: e })) : [{ email: to }];

  return brevoClient.transactionalEmails.sendTransacEmail({
      sender: SENDER,
      to: recipients,
      subject,
      htmlContent: html,
      ...(text && { textContent: text }),
    }, {timeoutInSeconds: 15, maxRetries: 0});

}

const schema = new mongoose.Schema({
  payload: Buffer, attempts: {type: Number, default: 0},
  due: {type: Date, default: Date.now, index: true}, lease: String,
  expires: {type: Date, expires: 0}
});
const Job = clusterConnection.model('MailJob', schema);
const key = () => hkdfSync('sha256', process.env.JWT_REFRESH_SECRET, '', 'tally-mail-v1', 32);

export async function queueEmail(mail, session) {
  if (!process.env.BREVO_API_KEY || !SENDER.email) throw Error('Email is not configured');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(mail)), cipher.final()]);
  const job = {payload: Buffer.concat([iv, cipher.getAuthTag(), data]),
    expires: new Date(Date.now() + 10 * 60000)};
  if (session) await Job.create([job], {session});
  else await Job.create(job);
}

export async function deliverNext() {
  const lease = randomUUID();
  const job = await Job.findOneAndUpdate({
    due: {$lte: new Date()}, expires: {$gt: new Date()}, attempts: {$lt: 5}
  }, {$set: {lease, due: new Date(Date.now() + 60000)}, $inc: {attempts: 1}},
  {sort: {due: 1}, returnDocument: "after"});
  if (!job) return false;
  const filter = {_id: job._id, lease};
  try {
    const bytes = Buffer.from(job.payload);
    const cipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    const mail = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
    await sendEmail(mail);
    await Job.deleteOne(filter);
  } catch (error) {
    const safeCode = value => typeof value === 'string' && /^[A-Za-z][A-Za-z_]{1,47}$/.test(value)
      ? value : undefined;
    const status = error?.statusCode ?? error?.status;
    console.error('Mail delivery failed', job.id, job.attempts, {
      status: Number.isInteger(status) ? status : undefined,
      code: safeCode(error?.body?.code) ?? safeCode(error?.cause?.code) ?? safeCode(error?.code),
      name: safeCode(error?.name)
    });
    await Job.updateOne(filter, {$set: {due: new Date(Date.now() + 5000 * 2 ** job.attempts)}});
  }
  return true;
}

export async function runMailWorker() {
  let busy = false;
  try { busy = await deliverNext(); } catch { console.error('Mail queue unavailable'); }
  setTimeout(runMailWorker, busy ? 100 : 2000).unref();
}
