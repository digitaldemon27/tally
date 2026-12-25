import { page } from "../../utils/page.js";
import BuddyPairing from "../../schema/buddyPairingSchema.js";
import NudgeMessage from "../../schema/nudgeMessageSchema.js";

// POST /api/buddy/message/:identityId
export const sendNudgeController = async (req, res) => {
    const { identityId } = req.params;
    const { message } = req.body;
    const buddyUserId = req.user.id || req.user.userId;

    try {
        // Serialize a message with revocation and cascading deletion.
        const nudge = await BuddyPairing.db.transaction(async session => {
            const pairing = await BuddyPairing.findOneAndUpdate(
                {identityId, buddyUserId, status: "active"},
                {$inc: {__v: 1}, $unset:{requestedAt:1}}, {session, timestamps: false}
            );
            if (!pairing) return null;
            const [saved] = await NudgeMessage.create([{
                senderId: buddyUserId, receiverId: pairing.ownerUserId, identityId, message
            }], {session});
            return saved;
        });
        if (!nudge) return res.status(404).json({success: false, message: "Not found"});

        return res.status(201).json({
            success: true,
            nudge
        });

    } catch (error) {
        console.error("error occurred while sending nudge:", error.message);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }
};

// GET /api/buddy/messages/:identityId
export const getReceivedNudgesController = async (req, res) => {
    const { identityId } = req.params;
    const receiverId = req.user.id || req.user.userId;

    try {
        const rawMessages = await page(NudgeMessage.find({ receiverId, identityId })
            .populate("senderId", "username"), req, res, -1);
        const active = await BuddyPairing.findOne({ownerUserId: receiverId, identityId, status: 'active'})
            .select('buddyUserId').lean();
        const messages = rawMessages.map(msg => {
            const msgObj = msg;
            const senderIdStr = (msg.senderId?._id || msg.senderId)?.toString();
            const matchingPairing = active && String(active.buddyUserId) === senderIdStr;

            return {
                _id: msgObj._id,
                identityId: msgObj.identityId,
                senderId: senderIdStr,
                senderUsername: msg.senderId?.username || "Past Buddy",
                message: msgObj.message,
                createdAt: msgObj.createdAt,
                pairingStatus: matchingPairing ? "active" : "revoked"
            };
        });

        return res.status(200).json({
            success: true,
            messages
        });

    } catch (error) {
        console.error("Error occurred while fetching nudges:", error.message);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};
