import Identity from "../../schema/identitySchema.js";

export const updateIdentity = async (req, res) => {
    // The route schema strips unknown fields and trims all editable values.
    if (!Object.keys(req.body).length) {
        return res.status(400).json({ success: false, message: "No editable fields provided" });
    }
    try {
        const identity = await Identity.findOneAndUpdate(
            { _id: req.params.id, userId: req.user.userId },
            { $set: req.body },
            { returnDocument: "after", runValidators: true }
        );
        if (!identity) return res.status(404).json({ success: false, message: "Identity not found" });
        return res.json({ success: true, message: "Identity updated successfully", identity });
    } catch (error) {
        if (error.code !== 11000) throw error;
        return res.status(409).json({ success: false, message: "An identity with this name already exists" });
    }
};
