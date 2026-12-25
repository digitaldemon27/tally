import { DateTime } from 'luxon';
import mongoose from 'mongoose';
import HabitLog from '../schema/habitLogSchema.js';
import Habit from '../schema/habitSchema.js';
import User from '../schema/userSchema.js';

export function summarize(habit, counts, today, windowStart = today.minus({days: 29}).toJSDate()) {
    // Both consistency windows are full after 30 local calendar days.
    let days = 30;
    if (habit.createdAt > windowStart) {
        const created = DateTime.fromJSDate(habit.createdAt, {zone: today.zoneName}).startOf('day');
        days = Math.max(1, Math.round(today.diff(created, 'days').days) + 1);
    }
    const {weeklyCount = 0, monthlyCount = 0, totalVotes = 0, votedToday = false, yesterday = false} = counts || {};
    const percent = (votes, window) => Math.min(100, Math.round(100 * votes / Math.min(window, days)));
    return {weeklyCount, monthlyCount, totalVotes, votedToday,
        missedYesterday: days > 1 && !yesterday && !votedToday,
        rollingConsistency: percent(monthlyCount, 30), weeklyConsistency: percent(weeklyCount, 7)};
}

// Callers supply only habits already scoped to the owner.
export async function summaries(habits, userId, zone) {
    if (!habits.length) return {};
    zone ||= (await User.findById(userId).select('timezone').lean())?.timezone || 'UTC';
    const today = DateTime.now().setZone(zone).startOf('day');
    if (!today.isValid) throw Object.assign(Error('Invalid timezone'), {status: 400});
    const since = n => ({$gte: ['$date', today.minus({days: n}).toJSDate()]});
    const count = n => ({$sum: {$cond: [since(n), 1, 0]}});
    const legacy = habits.filter(h => h.totalVotes == null).map(h => h._id);
    const recent = {date: {$gte: today.minus({days: 29}).toJSDate()}};
    const rows = await HabitLog.aggregate([
        {$match: {userId: new mongoose.Types.ObjectId(userId), habitId: {$in: habits.map(h => h._id)},
            $or: legacy.length ? [recent, {habitId: {$in: legacy}}] : [recent],
            date: {$lt: today.plus({days: 1}).toJSDate()}}},
        {$group: {_id: '$habitId', totalVotes: {$sum: 1}, weeklyCount: count(6), monthlyCount: count(29),
            votedToday: {$max: since(0)}, yesterday: {$max: since(1)}}}
    ]);
    const byHabit = new Map(rows.map(row => [String(row._id), row]));
    return Object.fromEntries(habits.map(h => [h._id, summarize(h, {...byHabit.get(String(h._id)),
        totalVotes: h.totalVotes ?? byHabit.get(String(h._id))?.totalVotes ?? 0}, today, recent.date.$gte)]));
}

export async function getVoteSummaryForHabit(habitId, userId, zone) {
    const habit = await Habit.findOne({_id: habitId, userId}).lean();
    return habit ? (await summaries([habit], userId, zone))[habitId] : null;
}
