import bcrypt from "bcryptjs";

import User from "../../schema/userSchema.js";
import { hashToken } from "../../services/tokenService.js";
// Endpoint: POST /api/auth/reset-password
export const resetPassword = async (req, res) => {
    const { token, password } = req.body;

    try {
        if (!token || !password) {
            return res.status(400).json({
                success: false,
                message: "token and password are required"
            });
        }

        const resetHash = hashToken(token);
        const invalid = () => res.status(400).json({message: "Invalid or expired link"});
        if (!await User.exists({resetHash, resetExpires: {$gt: new Date()}})) return invalid();
        const hashed_password = await bcrypt.hash(password, 10);
        const result = await User.updateOne({resetHash, resetExpires: {$gt: new Date()}}, {
            $set: {hashed_password}, $inc: {authVersion: 1}, $unset: {resetHash: 1, resetExpires: 1}
        });
        if (!result.modifiedCount) return invalid();

        return res.status(200).json({
            success: true,
            message: "Password reset successful! You can now log in."
        });

    } catch (error) {
        console.error("Error in resetPassword:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error encountered while resetting your password."
        });
    }
};
