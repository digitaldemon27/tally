import Habit from "../../schema/habitSchema.js";
import { validateObjectId } from "../../utils/validation.js";

// PATCH /api/habits/:id
export const updateHabit = async (req, res) => {
    // Extract parameters from request
    const { id } = req.params;
    const userId = req.user.userId || req.user.id;

    //Validate MongoDB ObjectId format to prevent CastError server crashes
    if (!validateObjectId(id, res, "habit")) return;
    // Extract allowed fields
    const { name } = req.body;
    const updateFields = {};
    for (const field of ['cue','privateHabit']) {
        if (req.body[field] !== undefined) updateFields[field] = req.body[field];
    }
    if (name !== undefined) updateFields.name = name;

    if (updateFields.cue !== undefined) {
        const current = await Habit.findOne({_id:id,userId}).select('cue').lean();
        if (current && (current.cue || '') !== updateFields.cue) updateFields.cueChangedAt = new Date();
    }
    // Check if payload is completely empty
    if (Object.keys(updateFields).length === 0) {
        return res.status(400).json({
            success: false,
            message: "No valid fields provided for update"
        });
    }

    try {
        // The unique identity/name index also covers concurrent renames.
        const updatedHabit = await Habit.findOneAndUpdate(
            { _id: id, userId },
            { $set: updateFields },
            { returnDocument: "after", runValidators: true }
        );

        // If habit is not found (though already checked if name was provided)
        if (!updatedHabit) {
            return res.status(404).json({
                success: false,
                message: "habit not found"
            });
        }

        // Return successful response with updated habit object
        return res.status(200).json({
            success: true,
            message: "Habit updated successfully",
            habit: updatedHabit
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "A habit with this name already exists under the same identity"
            });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
        // Log the internal error stack trace
        console.error("error occurred while updating habit:", error.message);

        // Return clean internal server error response
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }
};