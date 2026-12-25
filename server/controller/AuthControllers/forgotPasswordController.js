import User from "../../schema/userSchema.js";
import { sendResetPasswordEmail } from "../../src/services/mail.service.js";
import { generateToken, hashToken } from "../../services/tokenService.js";

export const forgotPassword = async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email) return res.status(400).json({success: false, message: "Email is required"});

    try {
        // If enqueueing fails, the previous link must remain usable.
        await User.db.transaction(async session => {
            const token = generateToken();
            const user = await User.findOneAndUpdate(
                {email, is_active: true},
                {$set: {resetHash: hashToken(token), resetExpires: new Date(Date.now() + 3600000)}},
                {session, projection: {username: 1}}
            );
            if (!user) return;
            const origin = process.env.FRONTEND_URL || "http://localhost:5173";
            await sendResetPasswordEmail(email, {
                name: user.username,
                resetUrl: `${origin}/set-password.html?token=${token}&reset=true`
            }, session);
        });
        return res.json({
            success: true,
            message: "If an account exists with this email, a reset link has been sent."
        });
    } catch (error) {
        console.error("Password reset unavailable", error.name);
        return res.status(503).json({success: false, message: "Password reset unavailable. Please retry."});
    }
};
