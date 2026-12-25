import { recordVote } from "../../services/voteWrites.js";
// POST /votes
export const castVote = async (req, res) => {
    const { identityId, habitId, note } = req.body;
    const userId = req.user.id || req.user.userId;

    try {
        const newVote = await recordVote({userId, identityId, habitId, note, date: req.voteDate}, req.voteEnd);
        if (!newVote) return res.status(404).json({message: 'No active habit on that date'});

        return res.status(201).json({
            success: true,
            message: "Vote cast successfully",
            vote: newVote
        });

    } catch (error) {
        // Handle MongoDB duplicate key error for the unique compound index { habitId: 1, date: 1 } , if user tries to cast duplicate vote
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "already voted for this habit on that date"
            });
        }

        console.error("error occurred while casting vote:", error.message);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }
};
