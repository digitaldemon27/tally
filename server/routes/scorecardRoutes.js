import { validateObjectId } from "../middleware/validateObjectId.js";
import express from "express";
import { authenticateJWT } from "../middleware/authenticate.js";
import validate from "../middleware/validate.js";
import { createEntrySchema, editEntrySchema } from "../validators/scorecard.validator.js";
import { createEntryController } from "../controller/ScorecardControllers/createEntryController.js";
import { editEntryController } from "../controller/ScorecardControllers/editEntryController.js";
import { deleteEntryController } from "../controller/ScorecardControllers/deleteEntryController.js";
import { deleteBulkEntriesController } from "../controller/ScorecardControllers/deleteBulkEntriesController.js";
import { getTodayController } from "../controller/ScorecardControllers/getTodayController.js";
import { getByDateController } from "../controller/ScorecardControllers/getByDateController.js";
import { requireTimezone } from "../middleware/requireTimezone.js";

const router = express.Router();

router.post("/", authenticateJWT, requireTimezone, validate(createEntrySchema), createEntryController);
router.patch("/:entryId", authenticateJWT, validateObjectId, requireTimezone, validate(editEntrySchema), editEntryController);
router.delete("/", authenticateJWT, requireTimezone, deleteBulkEntriesController);
router.delete("/:entryId", authenticateJWT, validateObjectId, requireTimezone, deleteEntryController);

// /today MUST be registered before /:date — Express matches top-to-bottom, and /:date would capture
// the literal string "today" as a param value if this order were reversed, breaking this route entirely.
router.get("/today", authenticateJWT, requireTimezone, getTodayController);
router.get("/:date", authenticateJWT, requireTimezone, getByDateController);

export default router;
