import bcrypt from "bcryptjs";
import redisClient from "../../config/redisConfig.js";
import User from "../../schema/userSchema.js";
import { sendOnboardingEmail } from "../../src/services/mail.service.js";
import { pendingUserKey } from "../../services/sessionService.js";
import { issueSession } from "../../services/authSession.js";
//after successfully checking the token exists in redis we use this controller to set the password
//and save the user details in mongoDB

//endpoint : POST /api/set-password
export const setPassword = async (req, res) => {
    const { signupToken, password } = req.body;

    try {

        //if any of the field is missing
        if (!signupToken || !password) {
            return res.status(400).json({
                success: false,
                message: "signupToken and password are required",
            });
        }

        const pendingKey = pendingUserKey(signupToken);

        const rawData = await redisClient.get(pendingKey);
        if (!rawData) {
            return res.status(400).json({
                success: false,
                message: "This registration link has expired or is invalid.",
            });
        }

        //if the above condition is not true it means the data exists on redis, now extract it
        //take a note : the data was parsed into JSON we have to parse it back into js object to save it into DB

        //parsing it back
        const { email, username } = JSON.parse(rawData);
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);

        const newUser = await User.create({
            username,
            email,
            hashed_password: hashedPassword,
            timezone: req.body.timezone,
            is_email_verified: true
        });

        //removing the redis pending-signup key now that the user doc exists in mongo
        await redisClient.del(pendingKey);

        const accessToken = await issueSession(res, newUser);
        //sending the onboarding mail after the successful first time sign up!
        try {
            await sendOnboardingEmail(email, {
                name: username,
                dashboardUrl: (process.env.FRONTEND_URL || "http://localhost:5173") + "/dashboard.html",
            });
        } catch (emailError) {
            //log clearly so the team can investigate/retry, but do not surface this to the user
            console.error("Onboarding email failed to send (account was still created):", emailError);
        }

        // return success along with the access token in JSON
        return res.status(201).json({
            success: true,
            message: "Your account has been created successfully!",
            accessToken,
            user: {
                username: newUser.username,
                email: newUser.email
            }
        });

    } catch (error) {
        if (error.code === 11000) return res.status(409).json({message: "Account already exists"});
        console.error("Error finalizing signup:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error encountered while creating your account."
        });
    }
};