import Habit from "../../schema/habitSchema.js";
import HabitLog from "../../schema/habitLogSchema.js";
import { clusterConnection } from "../../config/dbConfig.js";
import { isValidObjectId } from "../../utils/validation.js";

// DELETE /api/habits
export const deleteBulkHabits = async (req, res) => {
    // Extract parameters from request body and token
    const { habitIds } = req.body;
    const userId = req.user.userId || req.user.id;

    // validate that habitIds is a non-empty array
    if (!habitIds || !Array.isArray(habitIds) || habitIds.length === 0 || habitIds.length > 100) {
        return res.status(400).json({
            success: false,
            message: "habitIds must contain 1 to 100 items"
        });
    }

    // Validate that EVERY item in the array is a valid MongoDB format.
    // If even one is malformed (e.g., "123"), Mongoose will crash the whole batch operation.
    const hasInvalidId = habitIds.some(id => !isValidObjectId(id));
    if (hasInvalidId) {
        return res.status(400).json({
            success: false,
            message: "One or more habit IDs are in an invalid format"
        });
    }

    const counts = await clusterConnection.transaction(async session => {
        const habits = await Habit.deleteMany({_id: {$in: habitIds}, userId}, {session});
        if (!habits.deletedCount) return null;
        const logs = await HabitLog.deleteMany({habitId: {$in: habitIds}, userId}, {session});
        return {deletedCount: habits.deletedCount, deletedLogsCount: logs.deletedCount};
    });
    if (!counts) return res.status(404).json({success: false, message: "No matching habits found"});
    return res.json({success: true, ...counts, message: "Selected habits deleted successfully"});
};
