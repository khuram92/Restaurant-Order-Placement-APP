import { api } from "../lib/api";
import type {
  BranchSyncResult,
  BrandMenuSummary,
  BrandSyncInput,
} from "../types/brandMenu";

/** Super Admin: the Brand Menu id + counts */
export const getBrandMenu = async () => {
  const { data } = await api.get<BrandMenuSummary>("/admin/brand-menu");
  return data;
};

/** What "Update to branches" would change (nothing is saved) */
export const previewBrandSync = async (input: BrandSyncInput) => {
  const { data } = await api.post<{ results: BranchSyncResult[] }>(
    "/admin/brand-menu/preview",
    input,
  );
  return data.results;
};

/** Copy the Brand Menu into the branches */
export const applyBrandSync = async (input: BrandSyncInput) => {
  const { data } = await api.post<{ message: string; results: BranchSyncResult[] }>(
    "/admin/brand-menu/apply",
    input,
  );
  return data;
};