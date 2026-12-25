import { DateTime } from 'luxon';
import { page } from '../../utils/page.js';
import { getDateInUserTimezoneUTC } from '../../utils/getUserMidnightUTC.js';
import Habit from '../../schema/habitSchema.js';
import HabitLog from '../../schema/habitLogSchema.js';

const localToday = req => DateTime.fromJSDate(req.todayForUser, {zone:req.timezone});

// Seven previous local dates are editable. Avoid subtracting fixed 24-hour periods across DST.
export function selectVoteDate(req,res,next) {
    const input = req.method === 'DELETE' ? req.query.date : req.body.date;
    const date = input === undefined ? req.todayForUser :
        typeof input === 'string' && getDateInUserTimezoneUTC(input,req.timezone);
    if (!date || date > req.todayForUser || date < localToday(req).minus({days:7}).toJSDate()) {
        return res.status(400).json({message:'Choose today or one of the previous seven days.'});
    }
    req.voteDate = date;
    req.voteEnd = DateTime.fromJSDate(date,{zone:req.timezone}).plus({days:1}).startOf('day').toJSDate();
    next();
}

export async function getDays(req,res) {
    const userId = req.user.userId;
    const today = localToday(req);
    const habits = await page(Habit.find({userId}).select('name identityId cue cueChangedAt createdAt isArchived'),req,res);
    const logs = await HabitLog.find({userId, habitId:{$in:habits.map(h=>h._id)},
        date:{$gte:today.minus({days:13}).toJSDate(),$lt:today.plus({days:1}).toJSDate()}})
        .select('habitId date').lean();
    const byHabit = new Map(habits.map(h => [String(h._id),[]]));
    // Many habits share the same local midnight.
    const labels = new Map();
    function label(date){
        const time = date.getTime();
        if(!labels.has(time)) labels.set(time,DateTime.fromJSDate(date,{zone:req.timezone}).toISODate());
        return labels.get(time);
    }
    for(const log of logs) byHabit.get(String(log.habitId)).push(label(log.date));
    res.json({dates:Array.from({length:14},(_,i)=>today.minus({days:i}).toISODate()),
        data:habits.map(h=>({...h,started:label(h.createdAt),cueDate:h.cueChangedAt && label(h.cueChangedAt),votes:byHabit.get(String(h._id))}))});
}
