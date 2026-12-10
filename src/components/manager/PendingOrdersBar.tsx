import { Ionicons } from "@expo/vector-icons";
import { router, usePathname } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, Vibration, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cardShadow, colors } from "../../constants/theme";
import { useBackupRefresh, useOrderEvents } from "../../lib/realtime";
import { listRestaurantOrders } from "../../services/managerOrderApi";
import { minutesUntil, showsEta } from "../../utils/orderFormat";

const WAITING_BUZZ = [0, 400, 200, 400]; // two short buzzes
const WAITING_BUZZ_EVERY_MS = 30_000; // repeat while orders are waiting
const LATE_BUZZ = [0, 900];
const DUE_SOON_BUZZ = [0, 250];
const DUE_SOON_MINUTES = 5;

export default function PendingOrdersBar() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [pending, setPending] = useState(0);
  const [readyTimes, setReadyTimes] = useState<string[]>([]); // orders being made
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(() => {
    Promise.all([
      listRestaurantOrders("new", 1),
      listRestaurantOrders("active", 1),
    ])
      .then(([fresh, active]) => {
        setPending(fresh.counts.new);
        setReadyTimes(
          active.orders
            .filter((o) => showsEta(o) && o.readyBy)
            .map((o) => o.readyBy as string),
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useOrderEvents(() => refresh());
  useBackupRefresh(refresh, 30_000);

  // Clock: an order can become late without any event
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const late = readyTimes.filter((t) => minutesUntil(t, now) < 0).length;
  const dueSoonTimes = readyTimes.filter((t) => {
    const left = minutesUntil(t, now);
    return left >= 0 && left <= DUE_SOON_MINUTES;
  });
  const dueSoon = dueSoonTimes.length;
  // Soonest one, for "due in X min"
  const soonestLeft = dueSoon
    ? Math.min(...dueSoonTimes.map((t) => minutesUntil(t, now)))
    : 0;
  // Waiting orders: buzz now, then every 30 s until handled
  const hasPending = pending > 0;
  useEffect(() => {
    if (!hasPending) return;
    Vibration.vibrate(WAITING_BUZZ);
    const timer = setInterval(
      () => Vibration.vibrate(WAITING_BUZZ),
      WAITING_BUZZ_EVERY_MS,
    );
    return () => {
      clearInterval(timer);
      Vibration.cancel();
    };
  }, [hasPending]);

  // Late orders: one long buzz each time the number of late orders goes up
  const lastLate = useRef(0);
  useEffect(() => {
    if (late > lastLate.current) Vibration.vibrate(LATE_BUZZ);
    lastLate.current = late;
  }, [late]);
  const lastDueSoon = useRef(0);
  useEffect(() => {
    if (dueSoon > lastDueSoon.current) Vibration.vibrate(DUE_SOON_BUZZ);
    lastDueSoon.current = dueSoon;
  }, [dueSoon]);

  if (
    (!hasPending && late === 0 && dueSoon === 0) ||
    pathname.startsWith("/manager/orders")
  )
    return null;

  // Menu screens have their own button near the bottom → sit above it
  const bottom =
    insets.bottom + (pathname.startsWith("/manager/menu") ? 110 : 16);

  // Most urgent first; mention the others after it
  const parts: string[] = [];
  if (late > 0) parts.push(`${late} order${late === 1 ? "" : "s"} late`);
  if (dueSoon > 0)
    parts.push(
      late > 0
        ? `${dueSoon} due soon`
        : dueSoon === 1
          ? soonestLeft <= 1
            ? "1 order due now"
            : `1 order due in ${soonestLeft} min`
          : `${dueSoon} orders due soon`,
    );
  if (hasPending)
    parts.push(
      parts.length
        ? `${pending} waiting`
        : `${pending} order${pending === 1 ? "" : "s"} waiting`,
    );
  const text = parts.join(" · ");

  const level = late > 0 ? "late" : dueSoon > 0 ? "soon" : "waiting";
  const barColor =
    level === "late"
      ? colors.danger
      : level === "soon"
        ? colors.brandLight
        : colors.brandDark;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom,
        zIndex: 1000,
        elevation: 1000, // Android: draw above the native screen views
      }}>
      <Pressable
        onPress={() =>
          router.push({
            pathname: "/manager/orders",
            params: { tab: level === "waiting" ? "new" : "active" },
          })
        }
        className="flex-row items-center rounded-2xl px-4 py-3.5"
        style={[cardShadow, { backgroundColor: barColor }]}>
        <Ionicons
          name={
            level === "late"
              ? "alarm"
              : level === "soon"
                ? "time"
                : "notifications"
          }
          size={18}
          color={colors.white}
        />
        <Text className="ml-2 flex-1 font-bold text-white">{text}</Text>
        <Text className="font-bold text-white">View</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.white} />
      </Pressable>
    </View>
  );
}
