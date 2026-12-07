import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { cardShadow, colors } from "../../constants/theme";
import { listMyOrders } from "../../services/orderApi";
import { getCustomerRestaurant } from "../../services/restaurantApi";
import type { CustomerRestaurant } from "../../types/restaurant";
import { addressLine } from "../../utils/addressFormat";
import { distanceKm, formatKm } from "../../utils/geo";
import { backAtTime } from "../../utils/restaurantStatus";

export default function LastBranchCard({
  here,
}: {
  here: { lat: number; lng: number } | null;
}) {
  const [branch, setBranch] = useState<CustomerRestaurant | null>(null);

  // Refresh every time Home is shown (after a new order it switches branch)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          const { orders } = await listMyOrders("all", 1);
          const lastId = orders[0]?.restaurantId;
          if (!lastId) {
            if (alive) setBranch(null);
            return;
          }
          const r = await getCustomerRestaurant(String(lastId));
          if (alive) setBranch(r);
        } catch {
          if (alive) setBranch(null); // branch removed / offline → just hide the card
        }
      })();
      return () => {
        alive = false;
      };
    }, []),
  );

  if (!branch) return null;

  const coords = branch.location?.coordinates;
  const km =
    here && coords
      ? distanceKm(here, { lat: coords[1], lng: coords[0] })
      : null;
  const backAt = backAtTime(branch);
  const status = branch.isOpenNow
    ? "Open now"
    : backAt
      ? `Back at ${backAt}`
      : "Closed now";

  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: "/restaurant/[id]",
          params: { id: branch._id },
        })
      }
      className="mb-4 flex-row items-center rounded-3xl p-3 active:opacity-90"
      style={[cardShadow, { backgroundColor: colors.brand }]}>
      <View
        className="h-14 w-14 items-center justify-center overflow-hidden rounded-2xl"
        style={{ backgroundColor: colors.brandDark }}>
        {branch.logo || branch.coverImage ? (
          <Image
            source={{ uri: branch.logo ?? branch.coverImage }}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
          />
        ) : (
          <Ionicons name="cafe" size={26} color={colors.white} />
        )}
      </View>

      <View className="ml-3 flex-1">
        <Text className="text-xs" style={{ color: colors.switchOn }}>
          Order again from
        </Text>
        <Text className="text-base font-bold text-white" numberOfLines={1}>
          {branch.name}
        </Text>
        <View className="mt-0.5 flex-row items-center">
          <Ionicons name="location" size={12} color={colors.switchOn} />
          <Text
            className="ml-1 flex-1 text-xs"
            style={{ color: colors.switchOn }}
            numberOfLines={1}>
            {addressLine(branch.address)}
            {[branch.address.area, branch.address.city]
              .filter(Boolean)
              .join(", ")}
          </Text>
        </View>
        <View className="mt-0.5 flex-row items-center">
          <View
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: branch.isOpenNow ? "#7bd88f" : colors.switchOn,
            }}
          />
          <Text className="ml-1.5 text-xs text-white" numberOfLines={1}>
            {status}
            {km !== null ? ` · ${formatKm(km)}` : ""}
          </Text>
        </View>
      </View>

      <View
        className="h-10 w-10 items-center justify-center rounded-full"
        style={{ backgroundColor: colors.white }}>
        <Ionicons name="arrow-forward" size={18} color={colors.brand} />
      </View>
    </Pressable>
  );
}
