import { Types } from "mongoose";
import { MenuCategory, type MenuCategoryDoc } from "../models/MenuCategory.js";
import { MenuItem, type MenuItemDoc } from "../models/MenuItem.js";
import { Restaurant } from "../models/Restaurant.js";
import { CATEGORY_SYNC_FIELDS, ITEM_SYNC_FIELDS } from "./brandOverrides.js";
import { deleteMenuItemImage } from "./cloudinary.js";

export interface BranchSyncResult {
  restaurantId: string;
  name: string;
  categoriesAdded: number;
  itemsAdded: number;
  itemsUpdated: number;
  itemsRemoved: number;
  /** Items where this branch's own changes were kept (e.g. its own price) */
  itemsWithKeptChanges: number;
  /** A few example names for the preview */
  examples: { added: string[]; updated: string[]; removed: string[] };
  /** Set if this branch failed (the other branches still continue) */
  error?: string;
}

interface SyncOptions {
  brandId: string;
  branchIds: string[];
  removeMissing: boolean;
  dryRun: boolean; // true = preview only, nothing is saved
}

const key = (name: string) => name.trim().toLowerCase();

/** JSON without Mongo _ids, so equal content compares equal */
const plain = (value: unknown): unknown => {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .filter(([k]) => k !== "_id")
          .map(([k, x]) => [k, strip(x)]),
      );
    }
    return v;
  };
  return value === undefined || value === null
    ? null
    : strip(JSON.parse(JSON.stringify(value)));
};
const same = (a: unknown, b: unknown) =>
  JSON.stringify(plain(a)) === JSON.stringify(plain(b));

const pushExample = (list: string[], name: string) => {
  if (list.length < 5) list.push(name);
};

/** Copy the Brand Menu into one branch (or just count what would change) */
const syncOneBranch = async (
  branch: { _id: Types.ObjectId; name: string },
  brandCategories: MenuCategoryDoc[],
  brandItems: MenuItemDoc[],
  removeMissing: boolean,
  dryRun: boolean,
): Promise<BranchSyncResult> => {
  const restaurantId = branch._id;
  const result: BranchSyncResult = {
    restaurantId: String(restaurantId),
    name: branch.name,
    categoriesAdded: 0,
    itemsAdded: 0,
    itemsUpdated: 0,
    itemsRemoved: 0,
    itemsWithKeptChanges: 0,
    examples: { added: [], updated: [], removed: [] },
  };

  const [branchCategories, branchItems] = await Promise.all([
    MenuCategory.find({ restaurantId }),
    MenuItem.find({ restaurantId }),
  ]);

  // ---------- Categories: brand category → branch category ----------
  const categoryMap = new Map<string, Types.ObjectId>(); // brand cat id → branch cat id
  let nextCategoryOrder =
    Math.max(-1, ...branchCategories.map((c) => c.sortOrder)) + 1;

  for (const brandCat of brandCategories) {
    let branchCat =
      branchCategories.find(
        (c) => String(c.brandCategoryId) === String(brandCat._id),
      ) ??
      // First sync: link a category the branch already has with the same name
      branchCategories.find(
        (c) => !c.brandCategoryId && key(c.name) === key(brandCat.name),
      );

    if (!branchCat) {
      result.categoriesAdded++;
      if (dryRun) {
        categoryMap.set(String(brandCat._id), new Types.ObjectId()); // placeholder
        continue;
      }
      branchCat = new MenuCategory({
        restaurantId,
        name: brandCat.name,
        description: brandCat.description,
        isActive: brandCat.isActive,
        sortOrder: nextCategoryOrder++,
        brandCategoryId: brandCat._id,
      });
      await branchCat.save();
      branchCategories.push(branchCat);
    } else {
      branchCat.brandCategoryId = brandCat._id;
      for (const field of CATEGORY_SYNC_FIELDS) {
        if (branchCat.overrides.includes(field)) continue;
        if (same(branchCat.get(field), brandCat.get(field))) continue;
        // Don't rename onto a name another category of this branch already uses
        if (
          field === "name" &&
          branchCategories.some(
            (c) => c.id !== branchCat!.id && key(c.name) === key(brandCat.name),
          )
        ) {
          continue;
        }
        branchCat.set(field, brandCat.get(field));
      }
      if (!dryRun && branchCat.isModified()) await branchCat.save();
    }
    categoryMap.set(String(brandCat._id), branchCat._id);
  }

  // ---------- Items ----------
  const brandItemIds = new Set(brandItems.map((i) => String(i._id)));

  for (const brandItem of brandItems) {
    const branchCategoryId = categoryMap.get(String(brandItem.categoryId));
    if (!branchCategoryId) continue; // its category wasn't synced

    let branchItem =
      branchItems.find((i) => String(i.brandItemId) === String(brandItem._id)) ??
      // First sync: link an item the branch already has with the same name
      branchItems.find(
        (i) =>
          !i.brandItemId &&
          key(i.name) === key(brandItem.name) &&
          String(i.categoryId) === String(branchCategoryId),
      );

    if (!branchItem) {
      result.itemsAdded++;
      pushExample(result.examples.added, brandItem.name);
      if (dryRun) continue;
      const created = new MenuItem({
        restaurantId,
        brandItemId: brandItem._id,
        isAvailable: true,
        sortOrder: brandItem.sortOrder,
      });
      for (const field of ITEM_SYNC_FIELDS) {
        const value =
          field === "categoryId" ? branchCategoryId : plain(brandItem.get(field));
        if (value !== null) created.set(field, value);
      }
      await created.save();
      continue;
    }

    branchItem.brandItemId = brandItem._id;
    let changed = false;
    let kept = false;
    for (const field of ITEM_SYNC_FIELDS) {
      const brandValue =
        field === "categoryId" ? branchCategoryId : brandItem.get(field);
      if (same(branchItem.get(field), brandValue)) continue;
      if (branchItem.overrides.includes(field)) {
        kept = true; // this branch changed it → keep the branch's version
        continue;
      }
      const value = field === "categoryId" ? brandValue : plain(brandValue);
      branchItem.set(field, value === null ? undefined : value);
      changed = true;
    }
    if (kept) result.itemsWithKeptChanges++;
    if (changed) {
      result.itemsUpdated++;
      pushExample(result.examples.updated, brandItem.name);
    }
    if (!dryRun && branchItem.isModified()) await branchItem.save();
  }

  // ---------- Items deleted from the Brand Menu ----------
  if (removeMissing) {
    const gone = branchItems.filter(
      (i) => i.brandItemId && !brandItemIds.has(String(i.brandItemId)),
    );
    for (const item of gone) {
      result.itemsRemoved++;
      pushExample(result.examples.removed, item.name);
      if (dryRun) continue;
      await item.deleteOne();
      // Only this branch's own photo is deleted (shared brand photos are left alone)
      if (item.overrides.includes("image") && item.image) {
        deleteMenuItemImage(String(restaurantId), item.id).catch(() => {});
      }
    }

    // Brand categories that no longer exist: delete them if they're now empty
    if (!dryRun) {
      const brandCategoryIds = new Set(brandCategories.map((c) => String(c._id)));
      for (const cat of branchCategories) {
        if (!cat.brandCategoryId || brandCategoryIds.has(String(cat.brandCategoryId)))
          continue;
        const left = await MenuItem.countDocuments({ categoryId: cat._id });
        if (left === 0) await cat.deleteOne();
        else {
          cat.set("brandCategoryId", undefined); // keep it as the branch's own category
          await cat.save();
        }
      }
    }
  }

  return result;
};

/** Preview (dryRun) or apply the Brand Menu to the chosen branches */
export const syncBrandMenu = async ({
  brandId,
  branchIds,
  removeMissing,
  dryRun,
}: SyncOptions) => {
  const [brandCategories, brandItems, branches] = await Promise.all([
    MenuCategory.find({ restaurantId: brandId }).sort({ sortOrder: 1 }),
    MenuItem.find({ restaurantId: brandId }).sort({ sortOrder: 1 }),
    Restaurant.find({ _id: { $in: branchIds } }).select("name"), // the brand record is never a branch
  ]);

  const results: BranchSyncResult[] = [];
  for (const branch of branches) {
    try {
      results.push(
        await syncOneBranch(branch, brandCategories, brandItems, removeMissing, dryRun),
      );
    } catch (error) {
      results.push({
        restaurantId: String(branch._id),
        name: branch.name,
        categoriesAdded: 0,
        itemsAdded: 0,
        itemsUpdated: 0,
        itemsRemoved: 0,
        itemsWithKeptChanges: 0,
        examples: { added: [], updated: [], removed: [] },
        error: (error as Error).message,
      });
    }
  }
  return results;
};