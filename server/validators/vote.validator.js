import { z } from "zod";

/**
 * Zod validation schema for casting a vote.
 * Validates the `identityId`, `habitId`, and optionally `note`.
 */
export const castVoteSchema = z.object({
  date: z.string().optional(),
  identityId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid identityId"),
  habitId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid habitId"),
  note: z.string().max(2000).optional()
});

/**
 * Zod validation schema for editing a vote.
 * Validates that only `note` can be updated.
 */
export const editVoteSchema = z.object({
  note: z.string().max(2000)
});
