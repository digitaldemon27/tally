import { page } from "../../utils/page.js";
import { summaries } from "../../utils/voteSummaryUtil.js";
import { validateObjectId } from "../../utils/validation.js";
import Habit from "../../schema/habitSchema.js";

// Fetch habits matching identity and user constraints
export const getHabitsByIdentity = async (req, res) => {
    const { identityId } = req.params;
    const userId = req.user.userId || req.user.id;
    const { archived } = req.query;

    if (!identityId) {
        return res.status(400).json({
            success: false,
            message: "missing parameters"
        });
    }

    if (!validateObjectId(identityId, res, "identity")) return;

    try {
        const habits = await page(Habit.find({identityId, userId, isArchived: archived === 'true'}), req, res);
        if (req.query.stats === 'true') {
            return res.json({data: habits, stats: await summaries(habits, userId, req.get('X-Timezone'))});
        }
        return res.status(200).json(habits);
    } catch (error) {
        console.error("error occurred while fetching habits for identity:", error.message);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }
};
