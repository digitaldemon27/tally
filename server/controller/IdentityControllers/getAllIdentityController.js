import { page } from "../../utils/page.js";
import Habit from "../../schema/habitSchema.js";
import { summaries } from "../../utils/voteSummaryUtil.js";
import Identity from "../../schema/identitySchema.js";


// GET /api/identities
//--------- Middleware : authenticateJWT ------------------------
export const getAllIdentities = async (req, res) => {
    const { userId } = req.user;

    try {
        //finding all the indentities belongs to a user
        const allIdentities = await page(Identity.find({userId}), req, res);
        if (req.query.stats === 'true') {
            const habits = await Habit.find({userId, identityId: {$in: allIdentities.map(i => i._id)}}).select('identityId createdAt totalVotes isArchived').lean();
            const stats = await summaries(habits, userId, req.get('X-Timezone'));
            const groups = new Map();
            for (const item of allIdentities) {
                item.stats = {habits: 0, votes: 0, consistency: 0};
                groups.set(String(item._id), item.stats);
            }
            for (const habit of habits) {
                const group = groups.get(String(habit.identityId));
                if (!group) continue;
                group.votes += stats[habit._id].totalVotes;
                if (habit.isArchived) continue;
                group.habits++;
                group.consistency += stats[habit._id].rollingConsistency;
            }
            for (const group of groups.values()) {
                group.consistency = Math.round(group.consistency / (group.habits || 1));
            }
        }

        return res.status(200).json({
            status: true,
            data: allIdentities,
        })
    } catch (error) {
        console.error("error fetching identities:", error.message);
        return res.status(500).json({
            status: false,
            message: "failed to fetch identities"
        });
    }
}