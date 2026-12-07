import type { Document } from "mongoose";

/** Fields "Update to branches" copies from the Brand Menu (availability is never copied) */
export const ITEM_SYNC_FIELDS = [
  "categoryId",
  "name",
  "description",
  "image",
  "price",
  "serves",
  "sizes",
  "addOnGroups",
  "isBestseller",
  "isChefSpecial",
  "isNewDish",
  "isSpicy",
] as const;
export const CATEGORY_SYNC_FIELDS = ["name", "description"] as const;

/** Plain JSON without Mongo _ids, so a re-sent size/add-on doesn't count as "changed" */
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
  return value === undefined ? null : strip(JSON.parse(JSON.stringify(value)));
};

export const snapshot = (doc: Document, fields: readonly string[]) =>
  Object.fromEntries(fields.map((f) => [f, plain(doc.get(f))]));

/**
 * Branch copy of a brand item/category: remember which fields this branch changed,
 * so the next "Update to branches" keeps the branch's version of them.
 */
export const markOverrides = (
  doc: Document,
  before: Record<string, unknown>,
  fields: readonly string[],
) => {
  const changed = fields.filter(
    (f) => JSON.stringify(before[f]) !== JSON.stringify(plain(doc.get(f))),
  );
  if (changed.length === 0) return;
  const current = (doc.get("overrides") as string[] | undefined) ?? [];
  doc.set("overrides", [...new Set([...current, ...changed])]);
};