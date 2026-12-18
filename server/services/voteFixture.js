import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

export async function runFixture(count) {
  const dbName = 'tally_fixture_' + randomUUID().replaceAll('-', '');
  const db = await mongoose.createConnection('mongodb://127.0.0.1:27017', {
    dbName, serverSelectionTimeoutMS: 3000
  }).asPromise();
  try {
    const logs = db.collection('habitlogs');
    const habitId = new mongoose.Types.ObjectId();
    await logs.insertMany(Array.from({length: count}, (_, i) => ({
      habitId, date: new Date(Date.now() - i * 86400000)
    })));
    if (await logs.countDocuments({habitId}) !== count) throw Error('Fixture mismatch');
    if (count === 1 && !(await logs.deleteOne({habitId})).deletedCount) throw Error('Undo failed');
    console.log('Disposable vote fixture passed');
  } finally {
    try { await db.dropDatabase(); } finally { await db.close(); }
  }
}
