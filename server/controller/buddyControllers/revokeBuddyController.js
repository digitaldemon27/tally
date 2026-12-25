import BuddyPairing from "../../schema/buddyPairingSchema.js";
import Notification from "../../schema/notificationSchema.js";
import Identity from "../../schema/identitySchema.js";

// DELETE /api/buddy/:identityId
export const revokeBuddyController = async (req, res) => {
    const { identityId } = req.params;
    const userId = req.user.id || req.user.userId;

    try {
        const pairing = await BuddyPairing.findOne({
            identityId,
            status: req.query.pending === 'true' ? 'pending' : 'active',
            $or: [{ ownerUserId: userId }, { buddyUserId: userId }]
        });

        if (!pairing) {
            return res.status(404).json({
                success: false,
                message: "Buddy pairing not found"
            });
        }

        const isOwner = pairing.ownerUserId.toString() === userId.toString();
        const otherPartyId = isOwner ? pairing.buddyUserId : pairing.ownerUserId;

        const identity = await Identity.findById(identityId);
        const identityName = identity ? identity.name : "an identity";

        // Soft delete pairing — preserve nudge history and change status to 'revoked'
        const revoked = await BuddyPairing.db.transaction(async session => {
            const changed = await BuddyPairing.updateOne(
                { _id: pairing._id, status: pairing.status },
                { $set: {status: 'revoked'} }, {session}
            );
            if (changed.modifiedCount && otherPartyId) {
                await Notification.create([{
                    userId: otherPartyId,
                    message: `Your buddy pairing for "${identityName}" has ended.`,
                    read: false
                }], {session});
            }
            return changed.modifiedCount;
        });
        if (!revoked) return res.status(409).json({success: false, message: "Pairing changed. Please refresh."});

        return res.status(200).json({
            success: true,
            message: "Buddy pairing revoked successfully"
        });

    } catch (error) {
        console.error("Error occurred while revoking buddy:", error.message);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};
