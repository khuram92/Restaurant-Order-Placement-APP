import { Ionicons } from "@expo/vector-icons";
import { router, usePathname } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, Vibration, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cardShadow, colors } from "../../constants/theme";
import { useBackupRefresh, useOrderEvents } from "../../lib/realtime";
import { listRestaurantOrders } from "../../services/managerOrderApi";

const BUZZ = [0, 400, 200, 400]; // wait, buzz, pause, buzz (ms)
const BUZZ_EVERY_MS = 30_000; // repeat while orders are waiting

/**
 * Shown on every manager screen (except Orders) while orders are waiting to be
 * accepted/rejected, and buzzes every 30 s until they're handled, so no order is missed.
 */
export default function PendingOrdersBar() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [pending, setPending] = useState(0);

  // "New" tab count from the server = orders still waiting (status pending)
  const refresh = useCallback(() => {
    listRestaurantOrders("new", 1)
      .then((res) => setPending(res.counts.new))
      .catch(() => {}); // keep the last number if offline
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useOrderEvents(() => refresh()); // live: new / accepted / rejected / cancelled
  useBackupRefresh(refresh, 30_000); // if live updates are down + when the app comes back

  // Buzz now, then every 30 s, while anything is waiting (on every screen, Orders too)
  const hasPending = pending > 0;
  useEffect(() => {
    if (!hasPending) return;
    Vibration.vibrate(BUZZ);
    const timer = setInterval(() => Vibration.vibrate(BUZZ), BUZZ_EVERY_MS);
    return () => {
      clearInterval(timer);
      Vibration.cancel();
    };
  }, [hasPending]);

  // The Orders screens already show these orders
  if (!hasPending || pathname.startsWith("/manager/orders")) return null;

  // Menu screens have their own button near the bottom → sit above it
  const bottom = insets.bottom + (pathname.startsWith("/manager/menu") ? 110 : 16);

  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 16, right: 16, bottom }}>
      <Pressable
        onPress={() => router.push("/manager/orders")}
        className="flex-row items-center rounded-2xl px-4 py-3.5"
        style={[cardShadow, { backgroundColor: colors.brandDark }]}>
        <Ionicons name="notifications" size={18} color={colors.white} />
        <Text className="ml-2 flex-1 font-bold text-white">
          {pending} order{pending === 1 ? "" : "s"} waiting
        </Text>
        <Text className="font-bold text-white">View</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.white} />
      </Pressable>
    </View>
  );
}