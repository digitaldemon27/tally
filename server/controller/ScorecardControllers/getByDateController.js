import { page } from "../../utils/page.js";
import ScorecardEntry from "../../schema/ScorecardEntry.js";
import User from "../../schema/userSchema.js";
import { getDateInUserTimezoneUTC } from "../../utils/getUserMidnightUTC.js";
import { DateTime } from "luxon";

// GET /scorecard/:date
export const getByDateController = async (req, res) => {
    const userId = req.user.id || req.user.userId;

    // Step 1: Parse the date string from the route param in the user's timezone
    // getDateInUserTimezoneUTC handles both parse and validate in one call — returns null if the date string or timezone is bad
    const parsedDate = getDateInUserTimezoneUTC(req.params.date, req.timezone);

    // Step 2: Reject if the date string wasn't valid
    if (!parsedDate) {
        return res.status(400).json({
            success: false,
            message: "Invalid date"
        });
    }

    // Step 3: Use the timezone-aware today already computed by requireTimezone middleware as the upper bound
    const todayNormalized = req.todayForUser;

    try {
        // Step 5: Fetch the user's account creation date — needed to enforce the lower bound.
        // JWT only carries userId, not createdAt, so a separate User query is necessary here.
        // Q: Why not a $lookup inside the scorecard query?
        // A: These hit two different collections. A $lookup adds complexity for fetching one field off one document. Two simple queries are cleaner.
        const user = await User.findOne({ _id: userId }).select("createdAt");
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // Convert user's account creation to the local date string in their timezone
        const userLocalCreationDateStr = DateTime.fromJSDate(user.createdAt).setZone(req.timezone).toFormat("yyyy-MM-dd");
        
        // Get midnight UTC representation of that creation date in user's timezone
        const normalizedAccountCreation = getDateInUserTimezoneUTC(userLocalCreationDateStr, req.timezone);

        // Step 6: Reject dates before account was created, or in the future — only dates where data could possibly exist
        if (parsedDate < normalizedAccountCreation || parsedDate > todayNormalized) {
            return res.status(400).json({
                success: false,
                message: "Date out of range"
            });
        }

        // Step 7: Fetch entries for that date, sorted ascending by creation time
        const entries = await page(ScorecardEntry
            .find({ userId, date: parsedDate })
            , req, res);

        return res.status(200).json({
            success: true,
            entries
        });
    } catch (error) {
        console.error("error occurred while fetching scorecard entries by date:", error.message);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }
};
