import { limit } from "../middleware/rateLimit.js";
import { z } from "zod";
import express from "express";
import { registerUser } from "../controller/AuthControllers/registrationController.js";
import { verifyTokenStatus } from "../controller/AuthControllers/verifySignUpTokenController.js";
import { setPassword } from "../controller/AuthControllers/setPasswordController.js";
import { refreshToken } from "../controller/AuthControllers/refreshController.js";
import { authenticateJWT } from "../middleware/authenticate.js";
import { logoutFromOnedevice, logoutFromAllDevices } from "../controller/AuthControllers/logoutControllers.js"
import { login } from "../controller/AuthControllers/loginController.js"
import { forgotPassword } from "../controller/AuthControllers/forgotPasswordController.js";
import { resetPassword } from "../controller/AuthControllers/resetPasswordController.js";
import validate from "../middleware/validate.js";
import { signupSchema } from "../validators/signupValidator.js";
import { setPasswordSchema } from "../validators/setPasswordValidator.js";

const router = express.Router();

router.use(["/login", "/register", "/forgot-password", "/reset-password", "/set-password", "/verify-token"],
    limit("auth", 40, 60),
    limit("account", 10, 600, req => String(req.body?.email || req.ip).trim().toLowerCase()));
router.post("/register" , validate(signupSchema), registerUser);
router.post("/verify-token", validate(z.object({token: z.string().regex(/^[a-f0-9]{64}$/)})), verifyTokenStatus);
router.post("/set-password", validate(setPasswordSchema), setPassword);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", validate(z.object({token: z.string().length(64), password: setPasswordSchema.shape.password})), resetPassword);
router.post("/refresh", refreshToken);
router.post("/logout", logoutFromOnedevice);
router.post("/logout-all", authenticateJWT, logoutFromAllDevices);
router.post("/login", login);

export default router;
