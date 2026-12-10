import { File, Paths } from "expo-file-system";
import type { CartLine, CartRestaurant } from "../types/cart";

/** Carts older than this are thrown away (menus and prices change) */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface SavedCart {
  restaurant: CartRestaurant;
  lines: CartLine[];
  savedAt: number;
}

/** One file per customer, so people sharing a phone never see each other's cart */
const fileFor = (userId: string) =>
  new File(Paths.document, `cart-${userId}.json`);

/** This customer's saved cart, or null (none, too old, or unreadable) */
export const loadCart = (userId: string): SavedCart | null => {
  try {
    const file = fileFor(userId);
    if (!file.exists) return null;

    const saved = JSON.parse(file.textSync()) as SavedCart;
    const usable =
      !!saved?.restaurant &&
      Array.isArray(saved.lines) &&
      saved.lines.length > 0 &&
      Date.now() - saved.savedAt < MAX_AGE_MS;

    if (!usable) {
      file.delete();
      return null;
    }
    return saved;
  } catch {
    return null; // a broken file never breaks the app, just start empty
  }
};

/** Save the cart (an empty cart deletes the file) */
export const saveCart = (
  userId: string,
  restaurant: CartRestaurant | null,
  lines: CartLine[],
) => {
  try {
    const file = fileFor(userId);
    if (!restaurant || lines.length === 0) {
      if (file.exists) file.delete();
      return;
    }
    if (!file.exists) file.create();
    file.writeSync(JSON.stringify({ restaurant, lines, savedAt: Date.now() }));
  } catch {
    // Saving is a convenience: if it fails, the cart still works in memory
  }
};

/** Remove a customer's saved cart from this phone (on logout) */
export const deleteCart = (userId: string) => {
  try {
    const file = fileFor(userId);
    if (file.exists) file.delete();
  } catch {}
};
