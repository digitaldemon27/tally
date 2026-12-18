import { issueSession } from "../../services/authSession.js";
import User from "../../schema/userSchema.js";
import bcrypt from "bcryptjs";


//------------- End point POST /api/login --------------------------------------
export const login = async (req, res) => {
    //we will recieve email and the entered password from the request body
    const { email, password } = req.body;
    try {
        //if any field is not present we will give 400 missing credential
        if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
            return res.status(400).json({
                success: false,
                message: "Password or Email missing"
            })
        }

        const loginIdentifier = email.trim().toLowerCase();
        // find user by email or username
        const user = await User.findOne({
            $or: [
                { email: loginIdentifier },
                { username: email.trim() }
            ]
        }).select("+hashed_password");

        //if user does not exist than send 401 invalid credential
        if (!user || !user.is_active) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials"
            })
        }

        //if user exists than comapre the rawPassword and the hasedPassord from the DB with
        //the help of the function called bycrypt.compare() , which automatically handles the salt and hashing
        const hashedPassword = user.hashed_password;

        const isPasswordMatched = await bcrypt.compare(password, hashedPassword);

        if (!isPasswordMatched) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials"
            })
        }

        const accessToken = await issueSession(res, user);
        return res.status(200).json({
            success: true,
            message: "logged in successfully!",
            accessToken
        })

    } catch (error) {
        console.error("Error finalizing login:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error encountered while logging in."
        });
    }
}