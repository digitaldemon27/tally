import { z } from "zod";

// Legacy notes retain their label. New reflections can answer any prompt.
export const createEntrySchema = z.object({
    note:z.string().trim().max(500).default(''),
    helped:z.string().trim().max(200).optional(),
    blocked:z.string().trim().max(200).optional(),
    mood:z.enum(['','Hard','Low','Okay','Good','Great']).optional(),
    label: z.enum(["positive", "negative", "neutral"], {
        errorMap: () => ({ message: "Label must be one of: positive, negative, neutral" })
    })
 }).refine(v=>v.note||v.helped||v.blocked||v.mood,{message:'Choose a mood or answer one prompt.'});

// Edit has the exact same shape as create — both fields must be provided on update
export const editEntrySchema = createEntrySchema;
