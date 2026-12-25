import ScorecardEntry from "../../schema/ScorecardEntry.js";

// POST /scorecard
export const createEntryController = async (req, res) => {
    // note and label are already validated by Zod middleware — safe to destructure directly

    const userId = req.user.id || req.user.userId;

    // date is computed server-side using the user's timezone (injected by requireTimezone middleware) — never trust client for this
    const date = req.todayForUser;

    try {
        // Duplicates are allowed by design — no uniqueness check before creating
        const entry = await ScorecardEntry.create({ ...req.body,userId,date });

        return res.status(201).json({
            success: true,
            entry
        });
    } catch (error) {
        console.error("error occurred while creating scorecard entry:", error.message);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }
};
