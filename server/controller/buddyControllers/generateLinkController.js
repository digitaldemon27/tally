import { withOwnedIdentity } from "../../services/identityWrites.js";
import BuddyPairing from "../../schema/buddyPairingSchema.js";
import { generateToken, hashToken } from "../../services/tokenService.js";

// POST /api/buddy/:identityId/generate-link
export const generateLinkController = async (req, res) => {
    const { identityId } = req.params;
    const ownerUserId = req.user.id || req.user.userId;

    try {
        const newToken = generateToken();
        const pairing = await withOwnedIdentity(identityId, ownerUserId, session =>
            BuddyPairing.findOneAndUpdate(
                {ownerUserId, identityId, status: "pending"},
                {$set: {token: hashToken(newToken), expiresAt: new Date(Date.now() + 86400000)}},
                {session, upsert: true, returnDocument: "after"}
            )
        );
        if (!pairing) return res.status(404).json({success: false, message: "Identity not found"});

        const baseUrl = process.env.FRONTEND_URL || "http://localhost:5173";
        const claimLink = `${baseUrl}/buddy-claim.html?token=${newToken}`;

        return res.status(200).json({
            success: true,
            token: newToken,
            claimLink
        });

    } catch (error) {
        // 11000 = MongoDB duplicate key error — happens when an ACTIVE pairing already exists for this owner+identity
        // the upsert's insert path collides with the unique { ownerUserId, identityId } index
        // this means the user already has an active buddy for this identity and must revoke it first
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "You already have an active buddy for this identity. Revoke the current one before generating a new link."
            });
        }

        console.error("error occurred while generating buddy link:", error.message);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }
};
