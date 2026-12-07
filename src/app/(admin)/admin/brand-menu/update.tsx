import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cardShadow, colors } from "../../../../constants/theme";
import { getErrorMessage } from "../../../../lib/api";
import {
  applyBrandSync,
  previewBrandSync,
} from "../../../../services/adminBrandMenuApi";
import { getOrderFilterRestaurants } from "../../../../services/adminOrderApi";
import type { BranchSyncResult } from "../../../../types/brandMenu";
import type { AdminOrderRestaurant } from "../../../../types/order";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function ResultCard({ r }: { r: BranchSyncResult }) {
  const nothing =
    !r.error &&
    r.categoriesAdded + r.itemsAdded + r.itemsUpdated + r.itemsRemoved === 0;
  return (
    <View className="mb-2 rounded-2xl bg-white p-4" style={cardShadow}>
      <Text className="text-base font-bold text-brand-dark">{r.name}</Text>
      {r.error ? (
        <Text className="mt-1 text-sm" style={{ color: colors.danger }}>
          Couldn't update: {r.error}
        </Text>
      ) : nothing ? (
        <Text className="mt-1 text-sm text-brand-light">
          Already up to date
        </Text>
      ) : (
        <View className="mt-1">
          {r.itemsAdded > 0 && (
            <Text className="text-sm text-brand-dark">
              ➕ {plural(r.itemsAdded, "new item")}
              <Text className="text-brand-light">
                {" "}
                · {r.examples.added.join(", ")}
              </Text>
            </Text>
          )}
          {r.itemsUpdated > 0 && (
            <Text className="text-sm text-brand-dark">
              ✏️ {plural(r.itemsUpdated, "item")} updated
              <Text className="text-brand-light">
                {" "}
                · {r.examples.updated.join(", ")}
              </Text>
            </Text>
          )}
          {r.itemsRemoved > 0 && (
            <Text className="text-sm" style={{ color: colors.danger }}>
              🗑 {plural(r.itemsRemoved, "item")} removed
              <Text className="text-brand-light">
                {" "}
                · {r.examples.removed.join(", ")}
              </Text>
            </Text>
          )}
          {r.categoriesAdded > 0 && (
            <Text className="text-sm text-brand-dark">
              📂 {plural(r.categoriesAdded, "new category")}
            </Text>
          )}
        </View>
      )}
      {r.itemsWithKeptChanges > 0 && (
        <Text className="mt-1 text-xs text-brand-light">
          Keeps the manager's own changes on{" "}
          {plural(r.itemsWithKeptChanges, "item")}
        </Text>
      )}
    </View>
  );
}

/** Super Admin: pick branches → preview → update */
export default function UpdateBranchesScreen() {
  const insets = useSafeAreaInsets();
  const [branches, setBranches] = useState<AdminOrderRestaurant[] | null>(null);
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [removeMissing, setRemoveMissing] = useState(true);
  const [preview, setPreview] = useState<BranchSyncResult[] | null>(null);
  const [busy, setBusy] = useState<"preview" | "apply" | null>(null);

  useEffect(() => {
    getOrderFilterRestaurants()
      .then(setBranches)
      .catch((err) =>
        Alert.alert("Couldn't load branches", getErrorMessage(err)),
      );
  }, []);

  // Any change to the choices makes the old preview out of date
  useEffect(() => setPreview(null), [all, picked, removeMissing]);

  const input = { all, branchIds: all ? [] : picked, removeMissing };
  const count = all ? (branches?.length ?? 0) : picked.length;
  const canRun = count > 0 && !busy;

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const runPreview = async () => {
    setBusy("preview");
    try {
      setPreview(await previewBrandSync(input));
    } catch (err) {
      Alert.alert("Couldn't preview", getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const apply = () =>
    Alert.alert(
      "Update branches?",
      `The Brand Menu will be copied to ${plural(count, "branch")}.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Update",
          onPress: async () => {
            setBusy("apply");
            try {
              const res = await applyBrandSync(input);
              Alert.alert("Done", res.message, [
                { text: "OK", onPress: () => router.back() },
              ]);
            } catch (err) {
              Alert.alert("Couldn't update", getErrorMessage(err));
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );

  if (!branches) {
    return (
      <View
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: colors.mist }}>
        <Stack.Screen options={{ title: "Update to branches" }} />
        <ActivityIndicator color={colors.brand} size="large" />
      </View>
    );
  }

  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: "Update to branches" }} />
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 110,
        }}>
        {/* Which branches */}
        <View className="rounded-3xl bg-white p-4" style={cardShadow}>
          <View className="flex-row items-center">
            <Text className="flex-1 text-base font-bold text-brand-dark">
              All branches ({branches.length})
            </Text>
            <Switch
              value={all}
              onValueChange={setAll}
              trackColor={{ false: colors.mistDark, true: colors.switchOn }}
              thumbColor={all ? colors.brand : colors.white}
            />
          </View>
          {!all &&
            branches.map((b) => {
              const on = picked.includes(b._id);
              return (
                <Pressable
                  key={b._id}
                  onPress={() => toggle(b._id)}
                  className="mt-2 flex-row items-center py-2">
                  <Ionicons
                    name={on ? "checkbox" : "square-outline"}
                    size={22}
                    color={on ? colors.brand : colors.mistDark}
                  />
                  <Text className="ml-3 flex-1 text-base text-brand-dark">
                    {b.name}
                  </Text>
                  {b.isActive === false && (
                    <Text className="text-xs text-brand-light">Inactive</Text>
                  )}
                </Pressable>
              );
            })}
        </View>

        {/* Deleted items */}
        <View
          className="mt-3 flex-row items-center rounded-3xl bg-white p-4"
          style={cardShadow}>
          <View className="flex-1 pr-3">
            <Text className="text-base font-bold text-brand-dark">
              Remove deleted items
            </Text>
            <Text className="text-xs text-brand-light">
              Items you deleted from the Brand Menu are removed from these
              branches too
            </Text>
          </View>
          <Switch
            value={removeMissing}
            onValueChange={setRemoveMissing}
            trackColor={{ false: colors.mistDark, true: colors.switchOn }}
            thumbColor={removeMissing ? colors.brand : colors.white}
          />
        </View>

        {/* Preview */}
        {preview && (
          <View className="mt-5">
            <Text className="mb-2 text-xs font-bold uppercase tracking-wide text-brand-light">
              Preview
            </Text>
            {preview.map((r) => (
              <ResultCard key={r.restaurantId} r={r} />
            ))}
          </View>
        )}
      </ScrollView>

      {/* Bottom button: Preview first, then Update */}
      <View
        className="absolute bottom-0 left-0 right-0 px-4 pt-3"
        style={{
          paddingBottom: insets.bottom + 12,
          backgroundColor: colors.mist,
        }}>
        <Pressable
          onPress={preview ? apply : runPreview}
          disabled={!canRun}
          className="items-center rounded-2xl py-4"
          style={{ backgroundColor: canRun ? colors.brand : colors.mistDark }}>
          {busy ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text className="text-base font-bold text-white">
              {count === 0
                ? "Choose a branch"
                : preview
                  ? `Update ${plural(count, "branch")}`
                  : "Preview changes"}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
