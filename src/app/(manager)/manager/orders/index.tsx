import { Ionicons } from "@expo/vector-icons";
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
  type FlatListInstance,
} from "react-native";
import PrepTimeSheet from "../../../../components/manager/PrepTimeSheet";
import RejectSheet from "../../../../components/manager/RejectSheet";
import { cardShadow, colors } from "../../../../constants/theme";
import { getErrorMessage } from "../../../../lib/api";
import { useBackupRefresh, useOrderEvents } from "../../../../lib/realtime";
import {
  listRestaurantOrders,
  updateOrderStatus,
} from "../../../../services/managerOrderApi";
import type {
  ManagerOrderListResponse,
  ManagerOrderTab,
  Order,
} from "../../../../types/order";
import { money } from "../../../../utils/menuFormat";
import {
  minutesUntil,
  NEXT_ACTION,
  nextOrderStatus,
  ORDER_STATUS_INFO,
  ORDER_TYPE_INFO,
  showsEta,
  stoppedLabel,
  timeAgo,
} from "../../../../utils/orderFormat";
import { getCached, setCached } from "../../../../lib/screenCache";

const TABS: { key: ManagerOrderTab; label: string }[] = [
  { key: "new", label: "New" },
  { key: "active", label: "In progress" },
  { key: "past", label: "Past" },
];
const kitchenOrder = (a: Order, b: Order) => {
  const cooking = (o: Order) =>
    o.status === "accepted" || o.status === "preparing" ? 0 : 1;
  const due = (o: Order) =>
    o.readyBy ? new Date(o.readyBy).getTime() : Number.MAX_SAFE_INTEGER;
  return (
    cooking(a) - cooking(b) ||
    due(a) - due(b) ||
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
};
function OrderCard({
  order,
  now,
  busy,
  onNext,
  onReject,
  onOpen,
}: {
  order: Order;
  now: number;
  busy: boolean;
  onNext: () => void;
  onReject: () => void;
  onOpen: () => void;
}) {
  const typeInfo = ORDER_TYPE_INFO[order.type];
  const statusInfo = ORDER_STATUS_INFO[order.status];
  const next = nextOrderStatus(order.type, order.status);
  const action = next ? NEXT_ACTION[next] : undefined;
  const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
  const stopped = order.status === "rejected" || order.status === "cancelled";
  const isNew = order.status === "pending";
  const minsLeft =
    showsEta(order) && order.readyBy ? minutesUntil(order.readyBy, now) : null;
  const overdue = minsLeft !== null && minsLeft < 0;
  const dueSoon = minsLeft !== null && minsLeft >= 0 && minsLeft <= 5;

  return (
    <Pressable
      onPress={onOpen}
      className="mb-3 rounded-3xl bg-white p-4"
      style={[
        cardShadow,
        isNew && { borderWidth: 2, borderColor: colors.brand },
        overdue && { borderWidth: 2, borderColor: colors.danger },
      ]}>
      {/* Top row: number + time + total */}
      <View className="flex-row items-start">
        <View className="flex-1">
          <Text className="text-xl font-extrabold text-brand-dark">
            #{order.orderNumber}
          </Text>
          <Text className="text-sm text-brand-light">
            {timeAgo(order.createdAt)}
          </Text>
        </View>
        <Text className="text-lg font-extrabold text-brand-dark">
          {money(order.total)}
        </Text>
      </View>

      {/* Chips: type + status + paid */}
      <View className="mt-3 flex-row flex-wrap gap-2">
        <View
          className="flex-row items-center rounded-full px-2.5 py-1"
          style={{ backgroundColor: colors.mistLight }}>
          <Ionicons name={typeInfo.icon} size={14} color={colors.brand} />
          <Text className="ml-1 text-sm font-bold text-brand-dark">
            {typeInfo.label}
            {order.dineIn ? ` · ${order.dineIn.partySize} people` : ""}
          </Text>
        </View>
        <View
          className="flex-row items-center rounded-full px-2.5 py-1"
          style={{
            backgroundColor: stopped
              ? "#fde8e6"
              : isNew
                ? colors.brand
                : colors.mistLight,
          }}>
          <Ionicons
            name={statusInfo.icon}
            size={14}
            color={
              stopped ? colors.danger : isNew ? colors.white : colors.brandDark
            }
          />
          <Text
            className="ml-1 text-sm font-bold"
            style={{
              color: stopped
                ? colors.danger
                : isNew
                  ? colors.white
                  : colors.brandDark,
            }}>
            {isNew ? "New order" : statusInfo.label}
          </Text>
        </View>
        {order.paymentStatus === "paid" && (
          <View
            className="flex-row items-center rounded-full px-2.5 py-1"
            style={{ backgroundColor: colors.mistLight }}>
            <Ionicons name="checkmark-circle" size={12} color={colors.brand} />
            <Text className="ml-1 text-xs font-bold text-brand">Paid</Text>
          </View>
        )}
        {overdue && (
          <View
            className="flex-row items-center rounded-full px-2.5 py-1"
            style={{ backgroundColor: colors.danger }}>
            <Ionicons name="alarm" size={14} color={colors.white} />
            <Text className="ml-1 text-sm font-bold text-white">
              Overdue · {-minsLeft!} min
            </Text>
          </View>
        )}
        {dueSoon && (
          <View
            className="flex-row items-center rounded-full px-2.5 py-1"
            style={{ backgroundColor: "#fde8e6" }}>
            <Ionicons name="time" size={14} color={colors.danger} />
            <Text
              className="ml-1 text-sm font-bold"
              style={{ color: colors.danger }}>
              {minsLeft! <= 1 ? "Due now" : `Due in ${minsLeft} min`}
            </Text>
          </View>
        )}
      </View>

      {/* Customer */}
      <View className="mt-3 flex-row items-center rounded-full bg-mist-light p-2 ">
        <Ionicons name="person" size={14} color={colors.brandDark} />
        <Text
          className="ml-1.5 flex-1 text-sm font-semibold text-brand-dark"
          numberOfLines={1}>
          {order.customerName}
          {order.customerPhone || order.delivery?.phone
            ? ` - ${order.delivery?.phone ?? order.customerPhone}`
            : ""}
        </Text>
      </View>
      {order.delivery && (
        <View className="mt-1 flex-row items-center rounded-full bg-mist-light p-2">
          <Ionicons name="location" size={14} color={colors.brandDark} />
          <Text
            className="ml-1.5 flex-1 text-sm text-brand-light"
            numberOfLines={1}>
            {[order.delivery.street, order.delivery.area, order.delivery.city]
              .filter(Boolean)
              .join(", ")}
          </Text>
        </View>
      )}

      {/* Items */}
      <View
        className="mt-3 rounded-2xl p-3"
        style={{ backgroundColor: colors.mistLight }}>
        {order.items.slice(0, 3).map((item) => (
          <View key={item._id} className="flex-row py-0.5">
            <Text className="w-8 font-extrabold text-brand-dark">
              {item.quantity}×
            </Text>
            <View className="flex-1">
              <Text
                className=" font-semibold text-brand-dark"
                numberOfLines={1}>
                {item.name}
                {item.sizeName ? ` (${item.sizeName})` : ""}
              </Text>
              {item.addOns.length > 0 && (
                <Text className="text-sm text-brand-light" numberOfLines={1}>
                  + {item.addOns.map((a) => a.name).join(", ")}
                </Text>
              )}
              {!!item.note && (
                <Text className="text-sm italic text-brand" numberOfLines={1}>
                  “{item.note}”
                </Text>
              )}
            </View>
          </View>
        ))}
        {order.items.length > 3 && (
          <Text className="mt-1 text-xs font-bold text-brand-light">
            + {order.items.length - 3} more item(s)
          </Text>
        )}
        <Text className="mt-1 text-sm text-brand">
          {itemCount} item{itemCount === 1 ? "" : "s"} · Cash
        </Text>
      </View>
      {!!order.note && (
        <View className="mt-2 flex-row items-start rounded-full bg-mist-light p-2">
          <Ionicons
            name="chatbox-ellipses"
            size={14}
            color={colors.brand}
            style={{ marginTop: 2 }}
          />
          <Text className="ml-1.5 flex-1  text-brand-dark">{order.note}</Text>
        </View>
      )}
      {stopped && !!(order.rejectReason || order.cancelReason) && (
        <Text
          className="mt-2 text-sm italic font-medium"
          style={{ color: "red" }}>
          {stoppedLabel(order, "manager")}
          {order.rejectReason || order.cancelReason}
        </Text>
      )}

      {/* Actions */}
      {(action || isNew) && (
        <View className="mt-4 flex-row gap-3">
          {isNew && (
            <Pressable
              onPress={onReject}
              disabled={busy}
              className="flex-1 flex-row items-center justify-center rounded-2xl border-2 border-red-600 py-3 bg-mist-light">
              <Ionicons name="close" size={18} color={colors.danger} />
              <Text className="ml-1 font-bold" style={{ color: colors.danger }}>
                Reject
              </Text>
            </Pressable>
          )}
          {action && next && (
            <Pressable
              onPress={onNext}
              disabled={busy}
              className={`${isNew ? "flex-[1.4]" : "flex-1"} flex-row items-center justify-center rounded-2xl py-3`}
              style={{
                backgroundColor: colors.brand,
                opacity: busy ? 0.6 : 1,
              }}>
              {busy ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <>
                  <Ionicons name={action.icon} size={17} color={colors.white} />
                  <Text className="ml-1.5 font-bold text-white">
                    {action.label}
                  </Text>
                </>
              )}
            </Pressable>
          )}
        </View>
      )}
    </Pressable>
  );
}

// ---------- Screen ----------
export default function ManagerOrdersScreen() {
  const params = useLocalSearchParams<{ tab?: ManagerOrderTab }>();
  const startTab: ManagerOrderTab =
    params.tab === "active" || params.tab === "past" ? params.tab : "new";
  const [tab, setTab] = useState<ManagerOrderTab>(startTab);
  const [data, setData] = useState<ManagerOrderListResponse | null>(
    () =>
      getCached<ManagerOrderListResponse>(`manager:orders:${startTab}`) ?? null,
  );
  const [loading, setLoading] = useState(
    () => !getCached(`manager:orders:${startTab}`),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Order | null>(null);
  const [accepting, setAccepting] = useState<Order | null>(null);
  const [query, setQuery] = useState(""); // what's typed
  const [search, setSearch] = useState(""); // what we search (after a short pause)
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const searchRef = useRef(search);
  searchRef.current = search;
  const shownNew = useRef<Set<string> | null>(null);
  const [waiting, setWaiting] = useState(0);
  const heldIds = useRef<Set<string>>(new Set());
  const listRef = useRef<FlatListInstance>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  // Wait 400 ms after typing stops before searching
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 400);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async (which: ManagerOrderTab, quiet = false) => {
    setError("");
    try {
      const term = searchRef.current;
      const result = await listRestaurantOrders(which, 1, term);
      result.orders.forEach((o) => setCached(`order:manager:${o._id}`, o));
      if (!term) setCached(`manager:orders:${which}`, result);
      if (tabRef.current !== which || searchRef.current !== term) return;

      const onScreen = shownNew.current;
      if (quiet && which === "new" && !term && onScreen) {
        // Keep the list still: update the orders already shown, hold the rest
        const held = result.orders.filter((o) => !onScreen.has(o._id));
        heldIds.current = new Set(held.map((o) => o._id));
        setWaiting(held.length);
        setData({
          ...result,
          orders: result.orders.filter((o) => onScreen.has(o._id)),
        });
      } else {
        // Everything on the New tab is now on screen → nothing is waiting
        if (which === "new" && !term) {
          shownNew.current = new Set(result.orders.map((o) => o._id));
          heldIds.current.clear();
          setWaiting(0);
        }
        setData(result);
      }
    } catch (err) {
      if (tabRef.current === which) setError(getErrorMessage(err));
    } finally {
      if (tabRef.current === which) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Load when the tab or the search changes
  useEffect(() => {
    const cached = search
      ? undefined
      : getCached<ManagerOrderListResponse>(`manager:orders:${tab}`);
    shownNew.current =
      tab === "new" && cached ? new Set(cached.orders.map((o) => o._id)) : null;

    setData(cached ?? null);
    setLoading(!cached);
    load(tab);
  }, [tab, search, load]);
  useOrderEvents((e) => {
    // A new order arrived while the manager is on In progress / Past → banner
    if (
      e?.status === "pending" &&
      tabRef.current !== "new" &&
      !shownNew.current?.has(e.orderId)
    ) {
      heldIds.current.add(e.orderId);
      setWaiting(heldIds.current.size);
    }
    // A waiting order was cancelled before being seen → take it off the banner
    if (e?.status === "cancelled" && heldIds.current.delete(e.orderId)) {
      setWaiting(heldIds.current.size);
    }
    load(tabRef.current, true);
  });

  useFocusEffect(
    useCallback(() => {
      load(tabRef.current, true);
    }, [load]),
  );
  useBackupRefresh(() => load(tabRef.current, true), 15000);

  const loadMore = async () => {
    if (!data || loadingMore || data.page >= data.pages) return;
    setLoadingMore(true);
    try {
      const more = await listRestaurantOrders(tab, data.page + 1, search);
      if (tab === "new" && shownNew.current)
        more.orders.forEach((o) => shownNew.current!.add(o._id));
      setData((d) =>
        d ? { ...more, orders: [...d.orders, ...more.orders] } : more,
      );
    } catch {
      // keep what we have
    } finally {
      setLoadingMore(false);
    }
  };

  const changeStatus = async (
    order: Order,
    status: Order["status"],
    reason?: string,
    prepMinutes?: number,
  ) => {
    setBusyId(order._id);
    try {
      await updateOrderStatus(order._id, status, reason, prepMinutes);
      await load(tab, true);
    } catch (err) {
      Alert.alert("Couldn't update the order", getErrorMessage(err));
      load(tab);
    } finally {
      setBusyId(null);
    }
  };

  const confirmNext = (order: Order) => {
    const next = nextOrderStatus(order.type, order.status);
    if (!next) return;
    if (next === "accepted") return setAccepting(order);
    if (next === "completed") {
      Alert.alert(
        "Complete this order?",
        `Collect ${money(order.total)} in cash before completing.`,
        [
          { text: "Not yet", style: "cancel" },
          { text: "Cash collected", onPress: () => changeStatus(order, next) },
        ],
      );
      return;
    }
    changeStatus(order, next);
  };

  const counts = data?.counts;
  // const seats = data?.seats;
  // const seatsFree = seats ? Math.max(0, seats.capacity - seats.inUse) : 0;
  const orders = data?.orders ?? [];
  const shownOrders =
    tab === "active" ? [...orders].sort(kitchenOrder) : orders;
  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: "Orders" }} />

      {/* Tabs */}
      <View className="px-4 pt-4">
        <View className="flex-row rounded-2xl bg-white p-1 " style={cardShadow}>
          {TABS.map((t) => {
            const active = tab === t.key;
            const count =
              t.key === "new"
                ? counts?.new
                : t.key === "active"
                  ? counts?.active
                  : undefined;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                className="flex-1 flex-row items-center justify-center rounded-xl py-2.5"
                style={{
                  backgroundColor: active ? colors.brand : "transparent",
                }}>
                <Text
                  className="text-sm font-bold"
                  style={{ color: active ? colors.white : colors.brandDark }}>
                  {t.label}
                </Text>
                {!!count && (
                  <View
                    className="ml-1.5 min-w-[20px] items-center rounded-full px-1.5"
                    style={{
                      backgroundColor: active
                        ? colors.white
                        : t.key === "new"
                          ? colors.danger
                          : colors.brand,
                    }}>
                    <Text
                      className="text-xs font-extrabold"
                      style={{ color: active ? colors.brand : colors.white }}>
                      {count}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
        {/* Search */}
        <View
          className="mt-3 flex-row items-center rounded-2xl bg-white px-4"
          style={cardShadow}>
          <Ionicons name="search" size={18} color={colors.brandLight} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Order #, customer name or phone"
            placeholderTextColor={colors.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => setSearch(query.trim())}
            className="ml-2 flex-1 py-3 text-base text-brand-dark"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.brandLight}
              />
            </Pressable>
          )}
        </View>

        {/* {!!seats && seats.capacity > 0 && !search && (
          <View
            className="mt-3 rounded-2xl bg-white px-4 py-3"
            style={cardShadow}>
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center">
                <Ionicons name="people" size={15} color={colors.brand} />
                <Text className="ml-1.5 text-sm font-bold text-brand-dark">
                  Seats
                </Text>
              </View>
              <Text className="text-sm text-brand-light">
                <Text className="font-extrabold text-brand">{seatsFree}</Text>{" "}
                free of {seats.capacity}
              </Text>
            </View>
            <View
              className="mt-2 h-2 overflow-hidden rounded-full"
              style={{ backgroundColor: colors.mistLight }}>
              <View
                className="h-2 rounded-full"
                style={{
                  width: `${Math.min(100, (seats.inUse / seats.capacity) * 100)}%`,
                  backgroundColor:
                    seatsFree === 0 ? colors.danger : colors.brand,
                }}
              />
            </View>
          </View>
        )} */}
      </View>
      {waiting > 0 && !loading && (
        <Pressable
          onPress={() => {
            if (tab === "new") load("new");
            else setTab("new"); // switching loads the New tab with everything
            listRef.current?.scrollToOffset({ offset: 0, animated: true });
          }}
          className="mx-4 mt-2 flex-row items-center justify-center rounded-2xl py-3"
          style={[cardShadow, { backgroundColor: colors.brand }]}>
          <Ionicons name="notifications" size={16} color={colors.white} />
          <Text className="ml-2 font-bold text-white">
            {waiting} new order{waiting === 1 ? "" : "s"} ·{" "}
            {tab === "new" ? "Tap to show" : "Tap to view"}
          </Text>
        </Pressable>
      )}

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.brand} />
        </View>
      ) : error && !data ? (
        <View className="flex-1 items-center justify-center px-8">
          <Ionicons name="alert-circle" size={44} color={colors.brandLight} />
          <Text className="mt-3 text-center text-brand-dark">{error}</Text>
          <Pressable
            onPress={() => load(tab)}
            className="mt-4 rounded-2xl px-6 py-3"
            style={{ backgroundColor: colors.brand }}>
            <Text className="font-bold text-white">Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={shownOrders}
          extraData={now}
          keyExtractor={(o) => o._id}
          contentContainerStyle={{
            padding: 16,
            paddingBottom: 32,
            flexGrow: 1,
          }}
          renderItem={({ item }) => (
            <OrderCard
              order={item}
              now={now}
              busy={busyId === item._id}
              onNext={() => confirmNext(item)}
              onReject={() => setRejecting(item)}
              onOpen={() =>
                router.push({
                  pathname: "/manager/orders/[id]",
                  params: { id: item._id },
                })
              }
            />
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(tab);
              }}
              tintColor={colors.brand}
              colors={[colors.brand]}
            />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={colors.brand} /> : undefined
          }
          ListEmptyComponent={
            <View className="flex-1 items-center justify-center py-20">
              <View className="h-20 w-20 items-center justify-center rounded-full bg-white">
                <Ionicons
                  name={
                    search
                      ? "search"
                      : tab === "new"
                        ? "notifications"
                        : tab === "active"
                          ? "flame"
                          : "archive"
                  }
                  size={34}
                  color={colors.brandLight}
                />
              </View>
              <Text className="mt-4 text-base font-bold text-brand-dark">
                {search
                  ? `No orders match "${search}"`
                  : tab === "new"
                    ? "No new orders"
                    : tab === "active"
                      ? "Nothing in progress"
                      : "No past orders yet"}
              </Text>
              <Text className="mt-1 text-center text-sm text-brand-light">
                {search
                  ? "Try another tab, or check the spelling."
                  : tab === "new"
                    ? "New orders show up here on their own."
                    : "Pull down to refresh."}
              </Text>
            </View>
          }
        />
      )}

      <PrepTimeSheet
        order={accepting}
        onClose={() => setAccepting(null)}
        onConfirm={async (minutes) => {
          const order = accepting;
          if (!order) return;
          setAccepting(null);
          await changeStatus(order, "accepted", undefined, minutes);
        }}
      />

      <RejectSheet
        order={rejecting}
        onClose={() => setRejecting(null)}
        onConfirm={async (reason) => {
          const order = rejecting;
          if (!order) return;
          setRejecting(null);
          await changeStatus(order, "rejected", reason);
        }}
      />
    </View>
  );
}
