import Pairing from "../../schema/buddyPairingSchema.js";
import Message from "../../schema/nudgeMessageSchema.js";
import Suggestion from "../../models/AISuggestion.js";
import Identity from "../../schema/identitySchema.js";
import Habit from "../../schema/habitSchema.js";
import HabitLog from "../../schema/habitLogSchema.js";
import { isValidObjectId } from "../../utils/validation.js";
import { clusterConnection } from "../../config/dbConfig.js";

// DELETE /api/identities
export const deleteBulkIdentities = async (req, res) => {
    // Extract parameters from request body and token
    const { identityIds } = req.body;
    const userId = req.user.userId || req.user.id;

    // validate that identityIds is a non-empty array
    if (!identityIds || !Array.isArray(identityIds) || identityIds.length === 0 || identityIds.length > 100) {
        return res.status(400).json({
            success: false,
            message: "identityIds must contain 1 to 100 items"
        });
    }

    // Validate that EVERY item in the array is a valid MongoDB format.
    // If even one is malformed (e.g., "123"), Mongoose will crash the whole batch operation.
    const hasInvalidId = identityIds.some(id => !isValidObjectId(id));
    if (hasInvalidId) {
        return res.status(400).json({
            success: false,
            message: "One or more identity IDs are in an invalid format"
        });
    }

    const deletedCount = await clusterConnection.transaction(async session => {
        const scope = {identityId: {$in: identityIds}};
        const result = await Identity.deleteMany({_id: {$in: identityIds}, userId}, {session});
        if (!result.deletedCount) return 0;
        await Habit.deleteMany({...scope, userId}, {session});
        await HabitLog.deleteMany({...scope, userId}, {session});
        await Pairing.deleteMany({...scope, ownerUserId: userId}, {session});
        await Message.deleteMany({...scope, receiverId: userId}, {session});
        await Suggestion.deleteMany({...scope, userId}, {session});
        return result.deletedCount;
    });
    if (!deletedCount) return res.status(404).json({success: false, message: "No matching identities found"});
    return res.json({success: true, deletedCount, message: "Selected identities deleted successfully"});
};
