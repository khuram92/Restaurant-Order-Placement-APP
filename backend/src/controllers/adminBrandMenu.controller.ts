import * as Sentry from "@sentry/node";
import type { Request, Response } from "express";
import { MenuCategory } from "../models/MenuCategory.js";
import { MenuItem } from "../models/MenuItem.js";
import { Restaurant } from "../models/Restaurant.js";
import { syncBrandMenu } from "../utils/brandMenuSync.js";
import { brandSyncSchema } from "../validators/brandMenu.validators.js";

const firstIssue = (error: { issues: { message: string }[] }) =>
  error.issues[0]?.message ?? "Invalid input";

/** The hidden Brand Menu record (created the first time it's opened) */
const getOrCreateBrand = async () => {
  const existing = await Restaurant.findOne({ isBrandMenu: true }).setOptions({
    includeBrand: true,
  });
  if (existing) return existing;
  return Restaurant.create({
    name: "DailyBrew Brand Menu",
    address: { street: "Brand Menu", city: "All branches" },
    services: { dineIn: false, takeaway: true, delivery: false },
    isActive: false, // never shown to customers
    isBrandMenu: true,
  });
};

// /** GET /api/admin/brand-menu: id to open in the menu editor + quick counts */
// export const getBrandMenu = async (_req: Request, res: Response) => {
//   const brand = await getOrCreateBrand();
//   const [categories, items, branches] = await Promise.all([
//     MenuCategory.countDocuments({ restaurantId: brand._id }),
//     MenuItem.countDocuments({ restaurantId: brand._id }),
//     Restaurant.countDocuments(), // brand record is hidden, so these are real branches
//   ]);
//   res.json({ restaurantId: brand.id, categories, items, branches });
// };

// const branchIdsFor = async (all: boolean, branchIds: string[]) =>
//   all ? (await Restaurant.find().select("_id").lean()).map((r) => String(r._id)) : branchIds;

// /** POST /api/admin/brand-menu/preview: what would change, nothing is saved */
// export const previewBrandSync = async (req: Request, res: Response) => {
//   const parsed = brandSyncSchema.safeParse(req.body ?? {});
//   if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) });

//   const brand = await getOrCreateBrand();
//   const results = await syncBrandMenu({
//     brandId: brand.id,
//     branchIds: await branchIdsFor(parsed.data.all, parsed.data.branchIds),
//     removeMissing: parsed.data.removeMissing,
//     dryRun: true,
//   });
//   res.json({ results });
// };

// // One update at a time, so two taps can't create items twice
// let syncing = false;

// /** POST /api/admin/brand-menu/apply: copy the Brand Menu into the branches */
// export const applyBrandSync = async (req: Request, res: Response) => {
//   const parsed = brandSyncSchema.safeParse(req.body ?? {});
//   if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) });
//   if (syncing) {
//     return res.status(409).json({ message: "An update is already running. Try again in a moment." });
//   }

//   syncing = true;
//   try {
//     const brand = await getOrCreateBrand();
//     const results = await syncBrandMenu({
//       brandId: brand.id,
//       branchIds: await branchIdsFor(parsed.data.all, parsed.data.branchIds),
//       removeMissing: parsed.data.removeMissing,
//       dryRun: false,
//     });
//     const failed = results.filter((r) => r.error);
//     if (failed.length) {
//       Sentry.captureMessage(`Brand menu update failed for ${failed.length} branch(es)`, {
//         level: "warning",
//         extra: { failed },
//       });
//     }
//     res.json({
//       message:
//         failed.length === 0
//           ? `Menu updated in ${results.length} branch${results.length === 1 ? "" : "es"}`
//           : `Updated ${results.length - failed.length} of ${results.length} branches`,
//       results,
//     });
//   } finally {
//     syncing = false;
//   }
// };