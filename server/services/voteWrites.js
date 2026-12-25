import Habit from '../schema/habitSchema.js';
import HabitLog from '../schema/habitLogSchema.js';

// Legacy habits have no counter. Initialize from the transaction snapshot
// on first change, then increment with the same transaction as the vote.
async function updateCount(habit, delta, session) {
    const totalVotes = habit.totalVotes == null
        ? await HabitLog.countDocuments({habitId: habit._id, userId: habit.userId}).session(session)
        : habit.totalVotes + delta;
    if (totalVotes < 0) throw Error('Vote count needs reconciliation');
    await Habit.updateOne({_id: habit._id}, {$set: {totalVotes}}, {session});
}

export function recordVote(data, end) {
    return Habit.db.transaction(async session => {
        const habit = await Habit.findOne({_id: data.habitId, userId: data.userId,
            identityId: data.identityId, ...(end ? {createdAt:{$lt:end}} : {}), isArchived: false}).session(session);
        if (!habit) return null;
        const [vote] = await HabitLog.create([data], {session});
        await updateCount(habit, 1, session);
        return vote;
    });
}

export function removeVote(filter) {
    return Habit.db.transaction(async session => {
        const vote = await HabitLog.findOneAndDelete(filter, {session});
        if (!vote) return null;
        const habit = await Habit.findOne({_id: vote.habitId, userId: vote.userId}).session(session);
        if (habit) await updateCount(habit, -1, session);
        return vote;
    });
}
