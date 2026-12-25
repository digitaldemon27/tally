import express from "express";
import { authenticateJWT } from "../middleware/authenticate.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import validate from "../middleware/validate.js";
import { sendNudgeSchema } from "../validators/buddy.validator.js";
import { generateLinkController } from "../controller/buddyControllers/generateLinkController.js";
import { claimLinkController } from "../controller/buddyControllers/claimLinkController.js";
import { getBuddyDashboardController } from "../controller/buddyControllers/getBuddyDashboardController.js";
import { viewPartnerDataController } from "../controller/buddyControllers/viewPartnerDataController.js";
import { revokeBuddyController } from "../controller/buddyControllers/revokeBuddyController.js";
import { sendNudgeController, getReceivedNudgesController } from "../controller/buddyControllers/nudgeController.js";
import { getBuddyHistoryController } from "../controller/buddyControllers/getBuddyHistoryController.js";

import {z} from 'zod';
import BuddyPairing from '../schema/buddyPairingSchema.js';
const router = express.Router();

const checkIn=z.object({commitment:z.string().trim().min(2).max(120),
    checkDay:z.enum(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])});
router.put('/:identityId/plan',authenticateJWT,validateObjectId,validate(checkIn),async(req,res)=>{
    const result=await BuddyPairing.updateOne({ownerUserId:req.user.userId,identityId:req.params.identityId,
        status:'active'},{$set:{...req.body,accepted:false}});
    if(!result.matchedCount) return res.status(404).json({message:'No active buddy'});
    res.json({success:true});
});
router.post('/:identityId/accept',authenticateJWT,validateObjectId,validate(checkIn),async(req,res)=>{
    const result=await BuddyPairing.updateOne({buddyUserId:req.user.userId,identityId:req.params.identityId,
        status:'active',...req.body},{$set:{accepted:true}});
    if(!result.matchedCount) return res.status(409).json({message:'This plan changed. Refresh to review it.'});
    res.json({success:true});
});
router.delete('/:identityId/plan',authenticateJWT,validateObjectId,async(req,res)=>{
    const user=req.user.userId;
    const result=await BuddyPairing.updateOne({$or:[{ownerUserId:user},{buddyUserId:user}],
        identityId:req.params.identityId,status:'active'},{$unset:{commitment:1,checkDay:1,accepted:1}});
    if(!result.matchedCount) return res.status(404).json({message:'No active buddy'});
    res.json({success:true});
});

router.put('/:identityId/request', authenticateJWT, validateObjectId, async (req,res)=>{
    const result = await BuddyPairing.updateOne({identityId:req.params.identityId,
        ownerUserId:req.user.userId,status:'active'},{$set:{requestedAt:new Date()}});
    if(!result.matchedCount) return res.status(404).json({message:'No active buddy'});
    res.json({success:true});
});

// generate/rotate the shareable claim link for a specific identity (owner action)
router.post("/:identityId/generate-link", authenticateJWT, validateObjectId, generateLinkController);

// claim a link using its token (buddy action) — token is a random string, not an ObjectId, no ObjectId middleware needed
router.post("/claim/:token", authenticateJWT, claimLinkController);

// send a nudge message to an identity's owner (buddy action)
router.post("/message/:identityId", authenticateJWT, validateObjectId, validate(sendNudgeSchema), sendNudgeController);

// owner views full pairing history for an identity
router.get("/history/:identityId", authenticateJWT, validateObjectId, getBuddyHistoryController);

// owner views received nudge messages for a specific identity
router.get("/messages/:identityId", authenticateJWT, validateObjectId, getReceivedNudgesController);

// list all identities this user is a buddy for (buddy's dashboard) — bare / registered before /:identityId so Express matches correctly
router.get("/", authenticateJWT, getBuddyDashboardController);

// view one partner's habit data for a specific identity (buddy action)
router.get("/:identityId", authenticateJWT, validateObjectId, viewPartnerDataController);

// revoke the buddy pairing for a specific identity (owner action)
router.delete("/:identityId", authenticateJWT, validateObjectId, revokeBuddyController);

export default router;
