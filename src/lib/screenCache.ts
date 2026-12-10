const cache = new Map<string, unknown>();

export const getCached = <T>(key: string): T | undefined =>
  cache.get(key) as T | undefined;

export const setCached = <T>(key: string, data: T) => {
  cache.set(key, data);
};

/** Forget everything (logout / another user logs in) */
export const clearScreenCache = () => cache.clear();
