import Identity from "../../schema/identitySchema.js";

export const getIdentity = async (req, res) => {
    const identity = await Identity.findOne({ _id: req.params.id, userId: req.user.userId });
    if (!identity) return res.status(404).json({ success: false, message: "Identity not found" });
    return res.json({ success: true, data: identity });
};
