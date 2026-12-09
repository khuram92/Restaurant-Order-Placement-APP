import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "authToken";


let cached: string | null | undefined;
let reading: Promise<string | null> | null = null;

export const getToken = async (): Promise<string | null> => {
  if (cached !== undefined) return cached;

  // Several calls at app start share ONE read instead of each decrypting
  if (!reading) {
    reading = SecureStore.getItemAsync(TOKEN_KEY)
      .catch(() => null) // unreadable (e.g. damaged storage) → treat as logged out
      .then((token) => {
        cached = token;
        reading = null;
        return token;
      });
  }
  return reading;
};

export const saveToken = async (token: string) => {
  cached = token;
  await SecureStore.setItemAsync(TOKEN_KEY, token);
};

export const removeToken = async () => {
  cached = null;
  await SecureStore.deleteItemAsync(TOKEN_KEY);
};