import { withOwnedIdentity } from "../../services/identityWrites.js";
import Habit from "../../schema/habitSchema.js";
import { validateObjectId } from "../../utils/validation.js";

// POST /api/identities/:identityId/habits
// ------ called middleware authenticateJWT to allow only verified user to create-----
export const createHabitController = async (req, res) => {
    //destructuring name from req.body, identityId from req.params, and userId from verified user token
    const { name } = req.body;
    const { identityId } = req.params;
    const { userId } = req.user;

    try {
        //if any of the fields are missing in the request payload
        if (!name || !identityId || !userId) {
            return res.status(400).json({
                success: false,
                message: "name, identityId and userId are required"
            });
        }

        //validate that the identityId parameter is a valid 24-character hexadecimal MongoDB ObjectId
        if (!validateObjectId(identityId, res, "identity")) {
            return;
        }

        const newHabit = await withOwnedIdentity(identityId, userId, async session => {
            const [habit] = await Habit.create([{totalVotes: 0, userId, identityId, name, cue:req.body.cue, privateHabit:req.body.privateHabit}], {session});
            return habit;
        });
        if (!newHabit) return res.status(404).json({success: false, message: "Identity not found"});

        //return the successful response with a 201 status code along with the habit document
        return res.status(201).json({
            success: true,
            message: "Habit created successfully",
            data: newHabit
        });

    } catch (error) {
        //if duplicate habit name is found under the same identity (compound unique index violation)
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "A habit with this name already exists under this identity"
            });
        }

        //log the full error stack trace internally and return 500 status code
        console.error("error occurred while creating the habit:", error.message);
        return res.status(500).json({
            success: false,
            message: "failed to create habit"
        });
    }
};
