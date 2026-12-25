import express from "express";
import validate from "../middleware/validate.js";
import { authenticateJWT } from "../middleware/authenticate.js";
import { identityNameSchema } from "../validators/identityValidator.js";
import { createIdentityContoller } from "../controller/IdentityControllers/createIdentityController.js"
import { getAllIdentities } from "../controller/IdentityControllers/getAllIdentityController.js";
import { getIdentity } from "../controller/IdentityControllers/getIdentityByIdController.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import { deleteBulkIdentities } from "../controller/IdentityControllers/deleteIdentityController.js";
import { updateIdentity } from "../controller/IdentityControllers/updateIdentityController.js";
import habitRoutes from "./habitRoutes.js";

import {start,starterSchema,journey} from '../controller/IdentityControllers/start.js';
const router = express.Router();
router.post('/start', authenticateJWT, validate(starterSchema), start);
router.get('/:id/journey', authenticateJWT, validateObjectId, journey);

router.post("/", authenticateJWT, validate(identityNameSchema), createIdentityContoller);
router.get("/", authenticateJWT, getAllIdentities);
router.get("/:id", authenticateJWT, validateObjectId, getIdentity);
router.patch("/:id", authenticateJWT, validateObjectId, validate(identityNameSchema.partial()), updateIdentity);
router.delete("/", authenticateJWT, deleteBulkIdentities);

// Mount the habit router under the specific identity ID
router.use("/:identityId/habits", habitRoutes);

export default router;
