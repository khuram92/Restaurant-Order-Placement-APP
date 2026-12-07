export interface BrandMenuSummary {
  restaurantId: string; // open it in the normal menu editor
  categories: number;
  items: number;
  branches: number;
}

export interface BrandSyncInput {
  all: boolean;
  branchIds: string[];
  removeMissing: boolean;
}

export interface BranchSyncResult {
  restaurantId: string;
  name: string;
  categoriesAdded: number;
  itemsAdded: number;
  itemsUpdated: number;
  itemsRemoved: number;
  itemsWithKeptChanges: number;
  examples: { added: string[]; updated: string[]; removed: string[] };
  error?: string;
}