import AssistantSheet from "@/components/customer/AssistantSheet";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { getCached, setCached } from "../../../lib/screenCache";
import { SafeAreaView } from "react-native-safe-area-context";
import LastBranchCard from "../../../components/customer/LastBranchCard";
import NotificationBell from "../../../components/customer/NotificationBell";
import RestaurantCard from "../../../components/customer/RestaurantCard";
import { cardShadow, colors } from "../../../constants/theme";
import { useAuth } from "../../../context/AuthContext";
import { getErrorMessage } from "../../../lib/api";
import { getCurrentAddress, getQuickPosition } from "../../../lib/location";
import { setMyLocation, useMyLocation } from "../../../lib/myLocation";
import { browseRestaurants } from "../../../services/restaurantApi";
import type { CustomerRestaurant, ServiceKey } from "../../../types/restaurant";
type IconName = ComponentProps<typeof Ionicons>["name"];

const SERVICES: { key: ServiceKey; label: string; icon: IconName }[] = [
  // { key: "dineIn", label: "Dine-in", icon: "cafe" },
  { key: "takeaway", label: "Takeaway", icon: "bag-handle" },
  { key: "delivery", label: "Delivery", icon: "bicycle" },
];

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};

const NEAREST_KM = 60;

export default function CustomerHome() {
  const { user, signOut } = useAuth();

  const [restaurants, setRestaurants] = useState<CustomerRestaurant[]>(
    () => getCached<CustomerRestaurant[]>("customer:branches") ?? [],
  );
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [service, setService] = useState<ServiceKey | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(() => !getCached("customer:branches"));
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const requestId = useRef(0);
  const hasList = useRef(restaurants.length > 0);
  const myLoc = useMyLocation();
  const here = useMemo(
    () => (myLoc ? { lat: myLoc.lat, lng: myLoc.lng } : null),
    [myLoc],
  );
  const [sort, setSort] = useState<"name" | "nearest">("name");
  const [locating, setLocating] = useState(false);

  const pickedSort = useRef(false);
  useEffect(() => {
    if (here && !pickedSort.current) setSort("nearest");
  }, [here]);

  // Quiet check on open: only works if location was allowed before (no popup)
  useEffect(() => {
    if (!myLoc)
      getQuickPosition(false).then((pos) => pos && setMyLocation(pos, false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseSort = async (next: "name" | "nearest") => {
    pickedSort.current = true;
    if (next === "name") return setSort("name");

    setLocating(true);
    try {
      const loc = await getCurrentAddress(); // asks for permission if needed
      setMyLocation(loc, true);
      setSort("nearest");
    } catch (err) {
      Alert.alert(
        "Location needed",
        err instanceof Error ? err.message : "Couldn't get your location",
      );
    } finally {
      setLocating(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    async (pageToLoad: number, mode: "replace" | "append") => {
      const id = ++requestId.current;
      setError("");
      try {
        const res = await browseRestaurants({
          search: debouncedSearch,
          ...(service && { service }),
          near: here,
          sort,
          page: pageToLoad,
        });
        if (id !== requestId.current) return;
        setRestaurants((prev) =>
          mode === "append" ? [...prev, ...res.restaurants] : res.restaurants,
        );
        if (mode === "replace") {
          hasList.current = true;
          if (!debouncedSearch && !service)
            setCached("customer:branches", res.restaurants);
        }
        setPage(res.page);
        setPages(res.pages);
      } catch (err) {
        if (id === requestId.current) setError(getErrorMessage(err));
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedSearch, service, here, sort],
  );

  useFocusEffect(
    useCallback(() => {
      if (!hasList.current) setLoading(true);
      load(1, "replace");
    }, [load]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    load(1, "replace");
  };

  const onEndReached = () => {
    if (loadingMore || loading || page >= pages) return;
    setLoadingMore(true);
    load(page + 1, "append");
  };

  const setFavoriteInList = (id: string, favorite: boolean) =>
    setRestaurants((prev) =>
      prev.map((r) => (r._id === id ? { ...r, isFavorite: favorite } : r)),
    );
  const filtered = !!debouncedSearch || !!service;

  return (
    <View className="flex-1">
      <View className="bg-brand">
        <SafeAreaView edges={["top"]}>
          <View className="px-4 pb-8 ">
            <View className="flex-row items-center">
              <View
                className="mr-3 h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-white"
                style={{ backgroundColor: colors.brandDark }}>
                {user?.avatar ? (
                  <Image
                    source={{ uri: user.avatar }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                  />
                ) : (
                  <Ionicons name="person" size={20} color={colors.white} />
                )}
              </View>
              <View className="flex-1">
                <Text className="text-base text-brand-soft">{greeting()}</Text>
                <Text
                  className="text-2xl font-extrabold text-white"
                  numberOfLines={1}>
                  {user?.firstName ?? "there"}
                </Text>
              </View>
              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={() => router.push("/my-reviews")}
                  hitSlop={8}
                  className="h-12 w-12 items-center justify-center rounded-full"
                  style={{ backgroundColor: "rgba(0,0,0,0.18)" }}>
                  <Ionicons name="star" size={22} color={colors.white} />
                </Pressable>
                <Pressable
                  onPress={() => router.push("/favorites")}
                  hitSlop={8}
                  className="h-12 w-12 items-center justify-center rounded-full"
                  style={{ backgroundColor: "rgba(0,0,0,0.18)" }}>
                  <Ionicons name="heart" size={22} color={colors.white} />
                </Pressable>
                <NotificationBell />
              </View>
            </View>
            <Text className="mt-5 text-2xl font-extrabold text-white">
              Brew something lovely?
            </Text>
          </View>
        </SafeAreaView>
      </View>

      <View className="-mt-5 px-4">
        <View
          className="flex-row items-center rounded-2xl border-2 bg-white px-4"
          style={[
            cardShadow,
            { borderColor: searchFocused ? colors.brand : colors.white },
          ]}>
          <Ionicons name="search" size={18} color={colors.brandLight} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Restaurant, dish or area"
            placeholderTextColor={colors.placeholder}
            autoCorrect={false}
            className="ml-2 flex-1 py-3.5 text-base"
            style={{ color: colors.text }}
          />
          {!!search && (
            <Pressable onPress={() => setSearch("")} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.brandLight}
              />
            </Pressable>
          )}
        </View>

        <View className="mt-4 flex-row gap-4">
          <Pressable
            onPress={() => setService(null)}
            className="rounded-full px-4 py-2"
            style={{
              backgroundColor: service === null ? colors.brand : colors.white,
            }}>
            <Text
              className="text-sm font-semibold"
              style={{ color: service === null ? colors.white : colors.brand }}>
              All
            </Text>
          </Pressable>
          {SERVICES.map((s) => {
            const selected = service === s.key;
            return (
              <Pressable
                key={s.key}
                onPress={() => setService(selected ? null : s.key)}
                className={`flex-row items-center rounded-full px-3 py-2 ${selected ? "bg-brand" : "bg-white"} `}>
                <Ionicons
                  name={s.icon}
                  size={14}
                  color={selected ? colors.white : colors.brand}
                />
                <Text
                  className="ml-1 text-base font-semibold"
                  style={{ color: selected ? colors.white : colors.brand }}>
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="mt-4 flex-row items-center justify-between ">
          {/* <Text className="text-sm font-semibold text-brand-dark"></Text> */}
          <Pressable
            onPress={() => chooseSort(sort === "nearest" ? "name" : "nearest")}
            disabled={locating}
            className="flex-row items-center rounded-full px-3.5 py-2 active:opacity-80"
            style={{
              backgroundColor: sort === "nearest" ? colors.brand : colors.white,
            }}>
            {locating ? (
              <ActivityIndicator size="small" color={colors.brand} />
            ) : (
              <Ionicons
                name="navigate"
                size={14}
                color={sort === "nearest" ? colors.white : colors.brand}
              />
            )}
            <Text
              className="ml-1.5 text-sm font-semibold"
              style={{
                color: sort === "nearest" ? colors.white : colors.brand,
              }}>
              Nearest
            </Text>
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.brand} size="large" />
        </View>
      ) : error ? (
        <View className="flex-1 items-center justify-center px-8">
          <Ionicons name="alert-circle" size={44} color={colors.brandLight} />
          <Text className="mt-3 text-center text-brand-dark">{error}</Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              load(1, "replace");
            }}
            className="mt-4 rounded-2xl px-6 py-3"
            style={{ backgroundColor: colors.brand }}>
            <Text className="font-bold text-white">Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={restaurants}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => (
            <RestaurantCard
              item={item}
              onFavoriteChange={(favorite) =>
                setFavoriteInList(item._id, favorite)
              }
            />
          )}
          ListHeaderComponent={
            !filtered ? <LastBranchCard here={here} /> : undefined
          }
          contentContainerStyle={{ padding: 16, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.brand}
              colors={[colors.brand]}
            />
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={colors.brand} className="my-4" />
            ) : undefined
          }
          ListEmptyComponent={
            <View className="flex-1 items-center justify-center py-16">
              <View className="h-16 w-16 items-center justify-center rounded-2xl bg-brand-soft">
                <Ionicons
                  name={
                    sort === "nearest"
                      ? "navigate"
                      : filtered
                        ? "search"
                        : "cafe"
                  }
                  size={30}
                  color={colors.brand}
                />
              </View>
              <Text className="mt-3 text-base font-semibold text-brand-dark">
                {sort === "nearest"
                  ? "No restaurants near you"
                  : filtered
                    ? "No matching restaurants"
                    : "No restaurants yet"}
              </Text>
              <Text className="mt-1 px-8 text-center text-sm text-brand">
                {sort === "nearest"
                  ? `Nothing within ${NEAREST_KM} km${filtered ? " matches your search" : ""}. Turn off Nearest to see all restaurants.`
                  : filtered
                    ? "Try another search or filter"
                    : "Check back soon"}
              </Text>
            </View>
          }
        />
      )}
      <Pressable
        onPress={() => setAssistantOpen(true)}
        className="absolute bottom-5 right-4 flex-row items-center rounded-full px-4 py-3.5 active:opacity-90"
        style={[cardShadow, { backgroundColor: colors.brand, elevation: 6 }]}>
        <Ionicons name="chatbubbles" size={18} color={colors.white} />
        <Text className="ml-1.5 text-sm font-extrabold text-white">Ask AI</Text>
      </Pressable>
      <AssistantSheet
        visible={assistantOpen}
        onClose={() => setAssistantOpen(false)}
      />
    </View>
  );
}
