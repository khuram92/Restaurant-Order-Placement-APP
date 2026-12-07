import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

/** Which branches get the Brand Menu */
export const brandSyncSchema = z
  .object({
    all: z.boolean().default(false), // true = every branch
    branchIds: z.array(objectId).max(200, "Pick at most 200 branches").default([]),
    removeMissing: z.boolean().default(true), // also remove items deleted from the Brand Menu
  })
  .refine((v) => v.all || v.branchIds.length > 0, {
    message: "Choose at least one branch",
    path: ["branchIds"],
  });