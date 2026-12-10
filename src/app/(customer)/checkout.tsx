import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { cardShadow, colors } from "../../constants/theme";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import { getErrorMessage } from "../../lib/api";
import { getCurrentAddress, getQuickPosition } from "../../lib/location";
import { setMyLocation, useMyLocation } from "../../lib/myLocation";
import { getAddresses, saveAddress } from "../../services/addressApi";
import { placeOrder } from "../../services/orderApi";
import {
  getCustomerRestaurant,
  getSeatAvailability,
  type SeatAvailability,
} from "../../services/restaurantApi";
import type { AddressLabel, SavedAddress } from "../../types/address";
import type { OrderType, PlaceOrderInput } from "../../types/order";
import { ADDRESS_LABEL_INFO, addressTitle } from "../../utils/addressFormat";
import { deliveryFeeFor } from "../../utils/deliveryFee";
import { distanceKm, formatKm } from "../../utils/geo";
import { money } from "../../utils/menuFormat";
import { ORDER_TYPE_INFO, ORDERABLE_TYPES } from "../../utils/orderFormat";
import { setCached } from "../../lib/screenCache";

const PK_PHONE = /^03\d{9}$/;
const TYPE_HINT: Record<OrderType, string> = {
  dineIn: "Eat at the restaurant",
  takeaway: "Pick it up yourself",
  delivery: "We bring it to you",
};

const newRequestId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random()
    .toString(36)
    .slice(2, 12)}`;

function Card({
  title,
  icon,
  children,
}: {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  children: ReactNode;
}) {
  return (
    <View className="mb-4 rounded-3xl bg-white p-4" style={cardShadow}>
      <View className="mb-4 flex-row items-center">
        <Ionicons name={icon} size={20} color={colors.brand} />
        <Text className="ml-2 text-base font-bold text-brand-dark">
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  optional,
  multiline,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  keyboardType?: KeyboardTypeOptions;
  optional?: boolean;
  multiline?: boolean;
  maxLength?: number;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View className="mb-3">
      <View className="mb-1.5 flex-row justify-between">
        <Text className="text-base font-semibold text-brand-dark">{label}</Text>
        {optional && (
          <Text className="text-xs text-brand-dark font-">Optional</Text>
        )}
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        keyboardType={keyboardType}
        multiline={multiline}
        maxLength={maxLength}
        selectionColor={colors.brand}
        className={`rounded-2xl border-2 px-4 py-3 text-base ${multiline ? "min-h-[64px]" : ""}`}
        style={{
          borderColor: focused ? colors.brand : colors.mistDark,
          backgroundColor: focused ? colors.white : colors.mistLight,
          color: colors.text,
          textAlignVertical: multiline ? "top" : "center",
        }}
      />
    </View>
  );
}

const TAKEAWAY_WARN_KM = 20;
const TAKEAWAY_MAX_KM = 60;

const confirmAsync = (title: string, message: string, ok: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: ok, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );

export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { restaurant, lines, subtotal, clear } = useCart();

  const available = ORDERABLE_TYPES.filter((t) => restaurant?.services[t]);
  const [type, setType] = useState<OrderType>(available[0] ?? "takeaway");

  // Delivery
  const [street, setStreet] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [instructions, setInstructions] = useState("");
  // Dine-in
  const [partySize, setPartySize] = useState(2);
  const [seats, setSeats] = useState<SeatAvailability | null>(null);
  const [seatsLoading, setSeatsLoading] = useState(false);

  const restaurantId = restaurant?._id;
  const loadSeats = useCallback(async () => {
    if (!restaurantId) return;
    setSeatsLoading(true);
    try {
      setSeats(await getSeatAvailability(restaurantId));
    } catch {
      setSeats(null); // the backend still checks seats when the order is placed
    } finally {
      setSeatsLoading(false);
    }
  }, [restaurantId]);

  // Load free seats when Dine-in is chosen
  useEffect(() => {
    if (type === "dineIn") loadSeats();
  }, [type, loadSeats]);
  // Order note
  const [note, setNote] = useState("");

  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const myLoc = useMyLocation();

  // Already located on Home (Nearest) → use it as the delivery pin straight away
  useEffect(() => {
    if (pin || !myLoc?.precise) return;
    setPin({ lat: myLoc.lat, lng: myLoc.lng });
    // Fill only empty fields — never overwrite what the customer typed
    if (myLoc.street) setStreet((v) => v.trim() || myLoc.street!);
    if (myLoc.area) setArea((v) => v.trim() || myLoc.area!);
    if (myLoc.city) setCity((v) => v.trim() || myLoc.city!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLoc]);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [saved, setSaved] = useState<SavedAddress[] | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [saveAs, setSaveAs] = useState<AddressLabel | "none">("none");
  const [saveName, setSaveName] = useState("");

  const pickAddress = (a: SavedAddress) => {
    setPickedId(a._id);
    setStreet(a.street);
    setArea(a.area ?? "");
    setCity(a.city);
    setPhone(a.phone);
    setInstructions(a.instructions ?? "");
    setPin(a.location ?? null);
    setSaveAs("none");
    setLocationError("");
  };

  const newAddress = () => {
    setPickedId(null);
    setStreet("");
    setArea("");
    setCity("");
    setInstructions("");
    setPin(null);
  };

  const edited =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setter(v);
      setPickedId(null);
    };
  useEffect(() => {
    if (type !== "delivery" || saved) return;
    getAddresses()
      .then((list) => {
        setSaved(list);
        if (list[0] && !street.trim() && !pin) pickAddress(list[0]);
      })
      .catch(() => setSaved([])); // checkout still works without them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);
  const [zone, setZone] = useState<{
    center: { lat: number; lng: number } | null;
    radiusKm: number;
    perKm: number;
  } | null>(null);

  useEffect(() => {
    if (!restaurantId || zone) return; // delivery fee/radius + takeaway distance
    getCustomerRestaurant(restaurantId)
      .then((r) => {
        const c = r.location?.coordinates; // [lng, lat]
        setZone({
          center: c ? { lat: c[1], lng: c[0] } : null,
          radiusKm: r.deliveryRadiusKm,
          perKm: r.deliveryFeePerKm ?? 0,
        });
      })
      .catch(() => {}); // the backend still checks when the order is placed
  }, [type, restaurantId, zone]);

  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(newRequestId());
  useEffect(() => {
    requestId.current = newRequestId();
  }, [lines]);

  if (!restaurant || lines.length === 0) {
    return (
      <View className="flex-1 items-center justify-center px-8">
        <Ionicons name="cart" size={44} color={colors.brandLight} />
        <Text className="mt-3 text-center text-brand-dark">
          Your cart is empty
        </Text>
        <Pressable
          onPress={() => router.replace("/")}
          className="mt-4 rounded-2xl px-6 py-3"
          style={{ backgroundColor: colors.brand }}>
          <Text className="font-bold text-white">Browse restaurants</Text>
        </Pressable>
      </View>
    );
  }

  const tax = Math.round((subtotal * restaurant.taxRate) / 100);

  const clearError = () => error && setError("");

  // How far is the customer? (only when both sides have coordinates)
  const distance = pin && zone?.center ? distanceKm(pin, zone.center) : null;
  const outOfRange =
    type === "delivery" &&
    distance !== null &&
    distance > (zone?.radiusKm ?? 0);
  const needsPin = type === "delivery" && !!zone?.center && !pin;
  // Base fee + per-km charge (same formula as the server)
  const perKm = zone?.perKm ?? 0;
  const deliveryFee =
    type === "delivery"
      ? deliveryFeeFor(restaurant.deliveryFee, perKm, distance ?? undefined)
      : 0;
  const chargedKm = distance !== null ? Math.max(1, Math.ceil(distance)) : null;
  const feeWaitsForPin = type === "delivery" && perKm > 0 && distance === null;
  const total = subtotal + tax + deliveryFee;
  const fillMyLocation = async () => {
    setLocating(true);
    setLocationError("");
    clearError();
    try {
      const here = await getCurrentAddress();
      setMyLocation(here, true);
      setPickedId(null);
      setPin({ lat: here.lat, lng: here.lng });
      if (here.street) setStreet(here.street);
      if (here.area) setArea(here.area);
      if (here.city) setCity(here.city);
    } catch (err) {
      setLocationError(
        err instanceof Error ? err.message : "Couldn't get your location",
      );
    } finally {
      setLocating(false);
    }
  };

  const submit = async () => {
    setError("");

    if (type === "delivery") {
      if (street.trim().length < 3)
        return setError("Enter your street / house address");
      if (city.trim().length < 2) return setError("Enter your city");
      if (!PK_PHONE.test(phone.trim()))
        return setError("Enter a phone number like 03001234567");
      if (needsPin)
        return setError(
          'Tap "Use my current location" so we can check the distance',
        );
      if (outOfRange && distance !== null)
        return setError(
          `You're ${formatKm(distance)} away. ${restaurant.name} delivers within ${zone?.radiusKm} km.`,
        );
      if (saveAs === "other" && !saveName.trim())
        return setError("Give the address a name to save.");
    }
    if (type === "dineIn" && seats && partySize > seats.free) {
      return setError(
        seats.free > 0
          ? `Only ${seats.free} seats are free right now`
          : "No seats are free right now",
      );
    }
    let here: { lat: number; lng: number } | null = null;
    if (type === "takeaway" && zone?.center) {
      here = myLoc
        ? { lat: myLoc.lat, lng: myLoc.lng }
        : await getQuickPosition(false);
      if (here) {
        const km = distanceKm(here, zone.center);
        if (km > TAKEAWAY_MAX_KM) {
          return setError(
            `You're ${formatKm(km)} from ${restaurant.name}. Takeaway is only for customers within ${TAKEAWAY_MAX_KM} km.`,
          );
        }
        if (km > TAKEAWAY_WARN_KM) {
          const sure = await confirmAsync(
            "Picking up from far away?",
            `You're ${formatKm(km)} from ${restaurant.name}. Are you sure you can pick this order up?`,
            "Yes, place order",
          );
          if (!sure) return;
        }
      }
    }
    const input: PlaceOrderInput = {
      restaurantId: restaurant._id,
      type,
      items: lines.map((l) => ({
        itemId: l.itemId,
        ...(l.sizeId && { sizeId: l.sizeId }),
        addOnOptionIds: l.addOns.map((a) => a.optionId),
        quantity: l.quantity,
        ...(l.note && { note: l.note }),
      })),
      ...(note.trim() && { note: note.trim() }),
      ...(here && { here }),
      clientRequestId: requestId.current,
    };
    if (type === "delivery") {
      input.delivery = {
        street: street.trim(),
        city: city.trim(),
        phone: phone.trim(),
        ...(area.trim() && { area: area.trim() }),
        ...(instructions.trim() && { instructions: instructions.trim() }),

        ...(pin && { location: pin }),
      };
    }
    // if (type === "dineIn") input.dineIn = { partySize };

    setPlacing(true);
    try {
      const order = await placeOrder(input);
      setCached(`order:customer:${order._id}`, order);
      clear();
      if (type === "delivery" && saveAs !== "none" && input.delivery) {
        const { location, ...rest } = input.delivery;
        saveAddress({
          ...rest,
          label: saveAs,
          ...(saveAs === "other" && { name: saveName.trim() }),
          ...(location && { location }),
        }).catch(() => {});
      }
      router.replace({
        pathname: "/order/[id]",
        params: { id: order._id, placed: "1" },
      });
    } catch (err) {
      setPlacing(false);
      const message = getErrorMessage(err);
      // Menu changed since adding to cart: send them back to fix it
      if (
        message.includes("cart") ||
        message.includes("sold out") ||
        message.includes("again")
      ) {
        Alert.alert("Please check your cart", message, [
          { text: "OK", onPress: () => router.back() },
        ]);
      } else {
        setError(message);
      }
    }
  };

  return (
    <View className="flex-1">
      {/* Header */}
      <View style={{ backgroundColor: colors.brand }}>
        <SafeAreaView edges={["top"]}>
          <View className="flex-row items-center px-4 pb-4 pt-2">
            <Pressable
              onPress={() => router.back()}
              hitSlop={8}
              className="h-10 w-10 items-center justify-center rounded-full"
              style={{ backgroundColor: colors.brandDark }}>
              <Ionicons name="chevron-back" size={22} color={colors.white} />
            </Pressable>
            <View className="ml-3 flex-1">
              <Text className="text-2xl font-extrabold text-white">
                Checkout
              </Text>
              <Text
                className="text-sm"
                style={{ color: colors.brandSoft }}
                numberOfLines={1}>
                {restaurant.name}
              </Text>
            </View>
          </View>
        </SafeAreaView>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1">
        <ScrollView
          contentContainerStyle={{
            padding: 16,
            paddingBottom: insets.bottom + 130,
          }}
          keyboardShouldPersistTaps="handled">
          <Card title="How do you want it?" icon="options">
            <View className="flex-row gap-2">
              {ORDERABLE_TYPES.map((t) => {
                const offered = !!restaurant.services[t];
                const selected = t === type;
                return (
                  <Pressable
                    key={t}
                    onPress={() => {
                      setType(t);
                      clearError();
                    }}
                    disabled={!offered}
                    className="flex-1 items-center rounded-2xl border-2 px-1 py-3"
                    style={{
                      borderColor: selected ? colors.brand : colors.mist,
                      backgroundColor: selected
                        ? colors.mistLight
                        : colors.white,
                      opacity: offered ? 1 : 0.4,
                    }}>
                    <Ionicons
                      name={ORDER_TYPE_INFO[t].icon}
                      size={24}
                      color={selected ? colors.brand : colors.brandLight}
                    />
                    <Text
                      className="mt-1 text-sm font-bold"
                      style={{
                        color: selected ? colors.brandDark : colors.brandLight,
                      }}>
                      {ORDER_TYPE_INFO[t].label}
                    </Text>
                    <Text className="text-center text-[10px] font-semibold text-brand-light">
                      {offered ? TYPE_HINT[t] : "Not offered"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {type === "delivery" && (
            <Card title="Delivery address" icon="location">
              {!!saved?.length && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  className="-mx-1 mb-3"
                  contentContainerStyle={{ paddingHorizontal: 4, gap: 8 }}>
                  {saved.map((a) => {
                    const on = pickedId === a._id;
                    return (
                      <Pressable
                        key={a._id}
                        onPress={() => pickAddress(a)}
                        className="flex-row items-center rounded-full border-2 px-3.5 py-2"
                        style={{
                          borderColor: on ? colors.brand : colors.mistDark,
                          backgroundColor: on ? colors.brand : colors.white,
                        }}>
                        <Ionicons
                          name={ADDRESS_LABEL_INFO[a.label].icon}
                          size={15}
                          color={on ? colors.white : colors.brand}
                        />
                        <Text
                          className="ml-1.5 text-sm font-bold"
                          style={{ color: on ? colors.white : colors.brand }}>
                          {addressTitle(a)}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    onPress={newAddress}
                    className="flex-row items-center rounded-full border-2 border-dashed px-3.5 py-2"
                    style={{
                      borderColor: colors.brandLight,
                      backgroundColor: pickedId
                        ? colors.white
                        : colors.mistLight,
                    }}>
                    <Ionicons name="add" size={16} color={colors.brand} />
                    <Text className="ml-1 text-sm font-bold text-brand">
                      New
                    </Text>
                  </Pressable>
                </ScrollView>
              )}
              <Pressable
                onPress={fillMyLocation}
                disabled={locating}
                className="mb-3 flex-row items-center justify-center rounded-2xl border-2 py-3 active:opacity-80"
                style={{
                  borderColor: colors.brand,
                  backgroundColor: pin ? colors.brandSoft : colors.white,
                }}>
                {locating ? (
                  <ActivityIndicator size="small" color={colors.brand} />
                ) : (
                  <Ionicons
                    name={pin ? "checkmark-circle" : "navigate"}
                    size={18}
                    color={colors.brand}
                  />
                )}
                <Text className="ml-2 text-base font-bold text-brand">
                  {locating
                    ? "Finding you…"
                    : pin
                      ? "Location added · tap to update"
                      : "Use my current location"}
                </Text>
              </Pressable>

              {!!locationError && (
                <Text
                  className="-mt-1 mb-3 text-sm font-semibold"
                  style={{ color: colors.danger }}>
                  {locationError}
                </Text>
              )}

              {distance !== null && zone && (
                <View
                  className="mb-3 flex-row items-center rounded-2xl px-3 py-2.5"
                  style={{
                    backgroundColor: outOfRange ? "#fdecea" : colors.mistLight,
                  }}>
                  <Ionicons
                    name={outOfRange ? "close-circle" : "checkmark-circle"}
                    size={18}
                    color={outOfRange ? colors.danger : colors.brand}
                  />
                  <Text
                    className="ml-2 flex-1 text-sm font-semibold"
                    style={{
                      color: outOfRange ? colors.danger : colors.brandDark,
                    }}>
                    {outOfRange
                      ? `${formatKm(distance)} away. Outside the ${zone.radiusKm} km delivery area. Try Takeaway?`
                      : `${formatKm(distance)} away · inside the ${zone.radiusKm} km delivery area`}
                  </Text>
                </View>
              )}

              {needsPin && !locationError && (
                <Text className="-mt-1 mb-3 text-sm text-brand-light">
                  {restaurant.name} delivers within {zone?.radiusKm} km. Add
                  your location to check.
                </Text>
              )}
              <Field
                label="Street / house"
                value={street}
                onChangeText={(t) => (edited(setStreet)(t), clearError())}
                placeholder="House 12, Street 5"
                maxLength={150}
              />
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Field
                    label="Area"
                    value={area}
                    onChangeText={edited(setArea)}
                    placeholder="Gulberg"
                    optional
                    maxLength={80}
                  />
                </View>
                <View className="flex-1">
                  <Field
                    label="City"
                    value={city}
                    onChangeText={(t) => (edited(setCity)(t), clearError())}
                    placeholder="Lahore"
                    maxLength={60}
                  />
                </View>
              </View>
              <Field
                label="Phone for the rider"
                value={phone}
                onChangeText={(t) => (
                  edited(setPhone)(t.replace(/[^\d]/g, "")),
                  clearError()
                )}
                placeholder="03001234567"
                keyboardType="phone-pad"
                maxLength={11}
              />
              <Field
                label="Directions"
                value={instructions}
                onChangeText={edited(setInstructions)}
                placeholder="Near the blue gate"
                optional
                maxLength={200}
              />
              {!pickedId && (
                <View
                  className="mt-1 rounded-2xl p-3"
                  style={{ backgroundColor: colors.mistLight }}>
                  <Text className="mb-2 text-sm font-semibold text-brand-dark">
                    Save this address?
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {(["none", "home", "work", "other"] as const).map((l) => {
                      const on = saveAs === l;
                      return (
                        <Pressable
                          key={l}
                          onPress={() => setSaveAs(l)}
                          className="flex-row items-center rounded-full px-3 py-1.5"
                          style={{
                            backgroundColor: on ? colors.brand : colors.white,
                          }}>
                          {l !== "none" && (
                            <Ionicons
                              name={ADDRESS_LABEL_INFO[l].icon}
                              size={13}
                              color={on ? colors.white : colors.brand}
                            />
                          )}
                          <Text
                            className={`text-sm font-semibold ${l !== "none" ? "ml-1" : ""}`}
                            style={{ color: on ? colors.white : colors.brand }}>
                            {l === "none"
                              ? "Don't save"
                              : ADDRESS_LABEL_INFO[l].label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {saveAs === "other" && (
                    <View className="mt-3">
                      <Field
                        label="Name"
                        value={saveName}
                        onChangeText={setSaveName}
                        placeholder="Place name"
                        maxLength={30}
                      />
                    </View>
                  )}
                  {(saveAs === "home" || saveAs === "work") &&
                    saved?.some((a) => a.label === saveAs) && (
                      <Text className="mt-2 text-xs text-brand-light">
                        This replaces your saved{" "}
                        {ADDRESS_LABEL_INFO[saveAs].label} address.
                      </Text>
                    )}
                </View>
              )}
            </Card>
          )}

          {type === "dineIn" && (
            <Card title="Table for" icon="people">
              <View
                className="mb-4 rounded-2xl p-3"
                style={{ backgroundColor: colors.mistLight }}>
                <View className="flex-row items-center">
                  <Ionicons name="grid" size={18} color={colors.brand} />
                  <Text className="ml-2 flex-1 text-sm font-semibold text-brand-dark">
                    Seats free right now
                  </Text>
                  {seatsLoading ? (
                    <ActivityIndicator size="small" color={colors.brand} />
                  ) : (
                    <Pressable onPress={loadSeats} hitSlop={8}>
                      <Ionicons name="refresh" size={18} color={colors.brand} />
                    </Pressable>
                  )}
                </View>

                {seats ? (
                  <>
                    <View className="mt-2 flex-row items-end">
                      <Text
                        className="text-2xl font-extrabold"
                        style={{
                          color:
                            seats.free >= partySize
                              ? colors.brand
                              : colors.danger,
                        }}>
                        {seats.free}
                      </Text>
                      <Text className="mb-1 ml-1 text-sm text-brand">
                        of {seats.capacity} seats
                      </Text>
                    </View>

                    <View
                      className="mt-2 h-2 overflow-hidden rounded-full"
                      style={{ backgroundColor: colors.white }}>
                      <View
                        className="h-2 rounded-full"
                        style={{
                          width: `${seats.capacity ? Math.min(100, (seats.inUse / seats.capacity) * 100) : 100}%`,
                          backgroundColor:
                            seats.free >= partySize
                              ? colors.brandLight
                              : colors.danger,
                        }}
                      />
                    </View>
                    <Text className="mt-1 text-sm text-brand">
                      {seats.inUse} taken by other tables
                    </Text>
                  </>
                ) : (
                  !seatsLoading && (
                    <Text className="mt-2 text-xs text-brand-light">
                      Couldn't load seats. Tap refresh.
                    </Text>
                  )
                )}
              </View>

              <View className="flex-row items-center justify-between">
                <Text className="text-sm text-brand-dark font-semibold">
                  How many people?
                </Text>
                <View
                  className="flex-row items-center rounded-full px-1"
                  style={{ backgroundColor: colors.mistLight }}>
                  <Pressable
                    onPress={() => (
                      setPartySize((n) => Math.max(1, n - 1)),
                      clearError()
                    )}
                    disabled={partySize <= 1}
                    hitSlop={6}
                    style={{ opacity: partySize <= 1 ? 0.3 : 1 }}>
                    <Ionicons
                      name="remove-circle"
                      size={32}
                      color={colors.brand}
                    />
                  </Pressable>
                  <Text className="mx-3 w-6 text-center text-lg font-extrabold text-brand-dark">
                    {partySize}
                  </Text>
                  {(() => {
                    const max = Math.min(
                      20,
                      seats ? Math.max(1, seats.free) : 20,
                    );
                    return (
                      <Pressable
                        onPress={() => (
                          setPartySize((n) => Math.min(max, n + 1)),
                          clearError()
                        )}
                        disabled={partySize >= max}
                        hitSlop={6}
                        style={{ opacity: partySize >= max ? 0.3 : 1 }}>
                        <Ionicons
                          name="add-circle"
                          size={32}
                          color={colors.brand}
                        />
                      </Pressable>
                    );
                  })()}
                </View>
              </View>

              {seats && partySize > seats.free ? (
                <Text
                  className="mt-2 text-sm font-semibold"
                  style={{ color: colors.danger }}>
                  {seats.free > 0
                    ? `Only ${seats.free} seat${seats.free === 1 ? " is" : "s are"} free. Lower the number or try Takeaway.`
                    : "No seats are free right now. Try Takeaway or come back a bit later."}
                </Text>
              ) : (
                <Text className="mt-2 text-sm text-brand-light">
                  Your seats are held once the restaurant accepts the order.
                </Text>
              )}
            </Card>
          )}

          {type === "takeaway" && (
            <Card title="Pick up" icon="bag-handle">
              <Text className="text-base text-brand-dark">
                Collect your order from{" "}
                <Text className="font-bold">{restaurant.name}</Text>. We'll show
                when it's ready.
              </Text>
            </Card>
          )}

          <Card title="Note for the restaurant" icon="chatbubble-ellipses">
            <Field
              label="Note:"
              value={note}
              onChangeText={setNote}
              placeholder="e.g. Please pack the sauces separately"
              optional
              multiline
              maxLength={300}
            />
          </Card>

          <Card title="Payment" icon="wallet">
            <View
              className="flex-row items-center rounded-2xl border-2 px-4 py-3"
              style={{
                borderColor: colors.brand,
                backgroundColor: colors.brandSoft,
              }}>
              <Ionicons name="cash" size={22} color={colors.brand} />
              <View className="ml-3 flex-1">
                <Text className="text-base font-bold text-brand-dark">
                  Cash
                </Text>
                <Text className="text-sm text-brand">
                  {type === "delivery"
                    ? "Pay the rider when it arrives"
                    : "Pay when you pick it up"}
                </Text>
              </View>
              <Ionicons name="radio-button-on" size={22} color={colors.brand} />
            </View>
          </Card>

          {/* 5. Bill */}
          <Card
            title={`Bill · ${lines.reduce((s, l) => s + l.quantity, 0)} items`}
            icon="receipt">
            {lines.map((l) => (
              <View key={l.key} className="flex-row justify-between py-1">
                <Text
                  className="flex-1 pr-3 text-sm text-brand-dark"
                  numberOfLines={1}>
                  {l.quantity} × {l.name}
                  {l.sizeName ? ` (${l.sizeName})` : ""}
                </Text>
                <Text className="text-sm text-brand-dark">
                  {money(l.unitPrice * l.quantity)}
                </Text>
              </View>
            ))}
            <View
              className="mt-2 border-t pt-2 "
              style={{ borderColor: colors.mist }}>
              <View className="flex-row justify-between py-0.5">
                <Text className="text-sm text-brand font-normal">Subtotal</Text>
                <Text className="text-sm text-brand-dark font-normal">
                  {money(subtotal)}
                </Text>
              </View>
              {restaurant.taxRate > 0 && (
                <View className="flex-row justify-between py-0.5">
                  <Text className="text-sm text-brand font-normal">
                    Tax ({restaurant.taxRate}%)
                  </Text>
                  <Text className="text-sm text-brand-dark font-normal">
                    {money(tax)}
                  </Text>
                </View>
              )}
              {type === "delivery" && (
                <View className="py-0.5">
                  <View className="flex-row justify-between">
                    <Text className="text-sm text-brand font-normal">
                      Delivery fee
                      {distance !== null && perKm > 0
                        ? ` · ${formatKm(distance)}`
                        : ""}
                    </Text>
                    <Text className="text-sm text-brand-dark font-normal">
                      {feeWaitsForPin
                        ? `from ${money(deliveryFee)}`
                        : deliveryFee > 0
                          ? money(deliveryFee)
                          : "Free"}
                    </Text>
                  </View>
                  {perKm > 0 && (
                    <Text className="text-xs text-brand-light">
                      {chargedKm !== null
                        ? `${money(restaurant.deliveryFee)} + ${money(perKm)} × ${chargedKm} km`
                        : `${money(restaurant.deliveryFee)} + ${money(perKm)}/km · add your location to see the exact fee`}
                    </Text>
                  )}
                </View>
              )}
              <View className="mt-1 flex-row justify-between">
                <Text className="text-lg font-extrabold text-brand-dark">
                  Total :
                </Text>
                <Text className="text-lg font-extrabold text-brand-dark">
                  {money(total)}
                </Text>
              </View>
            </View>
          </Card>
        </ScrollView>

        {/* Place order */}
        <View
          className="absolute bottom-0 left-0 right-0 px-4 pt-3"
          style={{
            backgroundColor: colors.mist,
            paddingBottom: insets.bottom + 12,
          }}>
          {!!error && (
            <View className="mb-2 flex-row items-center rounded-xl bg-white px-3 py-2">
              <Ionicons name="alert-circle" size={16} color={colors.danger} />
              <Text
                className="ml-2 flex-1 text-sm"
                style={{ color: colors.danger }}>
                {error}
              </Text>
            </View>
          )}
          <Pressable
            onPress={submit}
            disabled={placing || available.length === 0 || outOfRange}
            className="flex-row items-center justify-between rounded-2xl px-5 py-4"
            style={[
              cardShadow,
              {
                backgroundColor:
                  placing || outOfRange ? colors.brandLight : colors.brandDark,
              },
            ]}>
            {placing ? (
              <View className="flex-1 items-center">
                <ActivityIndicator color={colors.white} />
              </View>
            ) : (
              <>
                <Text className="text-base font-bold text-white">
                  Place order
                </Text>
                <Text className="text-base font-extrabold text-white">
                  {money(total)}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
