import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { cardShadow, colors } from "../../../../constants/theme";
import { getErrorMessage } from "../../../../lib/api";
import { getBrandMenu } from "../../../../services/adminBrandMenuApi";
import type { BrandMenuSummary } from "../../../../types/brandMenu";
import { getCached, setCached } from "../../../../lib/screenCache";

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View
      className="flex-1 items-center rounded-2xl py-3"
      style={{ backgroundColor: colors.brandSoft }}>
      <Text className="text-2xl font-extrabold text-brand-dark">{value}</Text>
      <Text className="text-xs text-brand-light">{label}</Text>
    </View>
  );
}

/** Super Admin: one menu for every branch */
export default function BrandMenuScreen() {
  const [summary, setSummary] = useState<BrandMenuSummary | null>(
    () => getCached<BrandMenuSummary>("admin:brand-menu") ?? null,
  );
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      setError("");
      getBrandMenu()
        .then((fresh) => {
          setCached("admin:brand-menu", fresh);
          setSummary(fresh);
        })
        .catch((err) => setError(getErrorMessage(err)));
    }, []),
  );

  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: "Brand Menu" }} />

      {!summary ? (
        <View className="flex-1 items-center justify-center px-8">
          {error ? (
            <Text className="text-center text-brand-dark">{error}</Text>
          ) : (
            <ActivityIndicator color={colors.brand} size="large" />
          )}
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <View className="rounded-3xl bg-white p-5" style={cardShadow}>
            <View className="flex-row items-center">
              <View
                className="h-12 w-12 items-center justify-center rounded-2xl"
                style={{ backgroundColor: colors.brand }}>
                <Ionicons name="book" size={24} color={colors.white} />
              </View>
              <View className="ml-3 flex-1">
                <Text className="text-lg font-bold text-brand-dark">
                  DailyBrew Brand Menu
                </Text>
                <Text className="text-sm text-brand-light">
                  One menu for all branches. Customers never see it directly.
                </Text>
              </View>
            </View>
            <View className="mt-4 flex-row gap-2">
              <Stat value={summary.categories} label="Categories" />
              <Stat value={summary.items} label="Items" />
              <Stat value={summary.branches} label="Branches" />
            </View>
          </View>

          <Pressable
            onPress={() =>
              router.push({
                pathname: "/admin/menu/[restaurantId]",
                params: {
                  restaurantId: summary.restaurantId,
                  name: "Brand Menu",
                },
              })
            }
            className="mt-4 flex-row items-center rounded-3xl bg-white p-5 active:opacity-90"
            style={cardShadow}>
            <Ionicons name="create" size={22} color={colors.brand} />
            <View className="ml-3 flex-1">
              <Text className="text-base font-bold text-brand-dark">
                Edit Brand Menu
              </Text>
              <Text className="text-sm text-brand-light">
                Add or change categories, drinks and prices
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.brandLight}
            />
          </Pressable>

          <Pressable
            onPress={() => router.push("/admin/brand-menu/update")}
            disabled={summary.items === 0}
            className="mt-3 flex-row items-center rounded-3xl p-5 active:opacity-90"
            style={[
              cardShadow,
              {
                backgroundColor: colors.brand,
                opacity: summary.items === 0 ? 0.5 : 1,
              },
            ]}>
            <Ionicons name="sync" size={22} color={colors.white} />
            <View className="ml-3 flex-1">
              <Text className="text-base font-bold text-white">
                Update to branches
              </Text>
              <Text className="text-sm" style={{ color: colors.brandSoft }}>
                {summary.items === 0
                  ? "Add items to the Brand Menu first"
                  : "Preview, then copy the menu to your branches"}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.white} />
          </Pressable>

          <View
            className="mt-4 flex-row items-start rounded-2xl px-3 py-3"
            style={{ backgroundColor: colors.mistLight }}>
            <Ionicons
              name="information-circle"
              size={18}
              color={colors.brand}
              style={{ marginTop: 1 }}
            />
            <Text className="ml-2 flex-1 text-xs leading-5 text-brand-dark">
              Managers keep control of their branch: sold-out items stay sold
              out, and anything a manager changed (like their own price) is kept
              when you update.
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}
