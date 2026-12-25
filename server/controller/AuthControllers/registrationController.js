import User from "../../schema/userSchema.js";
import redisClient from "../../config/redisConfig.js";
import { sendVerificationEmail } from "../../src/services/mail.service.js";
import { pendingUserKey, cooldownKey } from "../../services/sessionService.js";
import { generateToken, hashToken } from "../../services/tokenService.js";


//----- Registering the new user -------------------
//----- Route : POST /api/auth/register -------------

export const registerUser = async (req, res) => {
    const email = req.body.email?.trim().toLowerCase();
    const username = req.body.username?.trim();


    try {
        if (!email || !username) {
            return res.status(400).json({
                success: false,
                message: "fields missing"
            })
        }

        //if username or/and email already exists
        // const exsitingUser = await user.findOne({ email, username }); -> this is an and operation if both exist than only returns 1
        const exisitingUser = await User.findOne({ $or: [{ email }, { username }] });
        if (exisitingUser) {
            return res.status(400).json({
                success: false,
                message: "Email or username already exists",
            });
        }
        const token = generateToken();
        const lock = cooldownKey(email);
        const key = pendingUserKey(token);
        if (!await redisClient.set(lock, hashToken(token), {NX: true, EX: 60})) {
            return res.status(429).json({
                success: false,
                message: "Please wait 60 seconds before requesting another verification link.",
            });
        }

        try {
            await redisClient.set(key, JSON.stringify({ email, username }), { EX: 15 * 60 });
            const verificationUrl = `${process.env.FRONTEND_URL || "http://localhost:5173"}/verify-email.html?token=${token}`;
            await sendVerificationEmail(email, {username, verificationUrl});
        } catch {
            // A delayed failure must not release a later request's cooldown.
            await redisClient.eval(`
                redis.call('DEL', KEYS[1])
                if redis.call('GET', KEYS[2]) == ARGV[1] then
                    redis.call('DEL', KEYS[2])
                end
                return 1`, {keys: [key, lock], arguments: [hashToken(token)]});
            return res.status(503).json({success: false, message: "Verification email unavailable. Please retry."});
        }

        return res.status(200).json({
            success: true,
            message: "Verification link sent to your email address.",
        });

    } catch (error) {
        console.error("Error in registration request:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error encountered during registration.",
        });
    }
}
