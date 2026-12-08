import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cardShadow, colors } from "../../constants/theme";
import { getCurrentAddress } from "../../lib/location";
import type {
  Day,
  OpeningHour,
  PickedImage,
  Restaurant,
  RestaurantInput,
} from "../../types/restaurant";

export interface RestaurantFormValues {
  name: string;
  description: string;
  cuisines: string[];
  phone: string;
  email: string;
  street: string;
  area: string;
  city: string;
  lat: string;
  lng: string;
  services: { dineIn: boolean; takeaway: boolean; delivery: boolean };
  deliveryFee: string;
  deliveryFeePerKm: string;
  minOrder: string;
  deliveryRadiusKm: string;
  taxRate: string;

  seatingCapacity: string;
  openingHours: OpeningHour[];
}

/** New images picked in this form (existing ones are shown from the restaurant's URLs) */
export interface RestaurantFormImages {
  logo?: PickedImage;
  cover?: PickedImage;
}

const DAYS: { key: Day; label: string }[] = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

const CUISINE_SUGGESTIONS = [
  "Pakistani",
  "BBQ",
  "Chinese",
  "Fast Food",
  "Pizza",
  "Desserts",
  "cafe",
  "Seafood",
];
const MAX_CUISINES = 10;

export const emptyRestaurantValues = (): RestaurantFormValues => ({
  name: "",
  description: "",
  cuisines: [],
  phone: "",
  email: "",
  street: "",
  area: "",
  city: "",
  lat: "",
  lng: "",
  services: { dineIn: false, takeaway: true, delivery: false },
  deliveryFee: "0",
  minOrder: "0",
  deliveryRadiusKm: "5",
  deliveryFeePerKm: "0",
  taxRate: "0",

  seatingCapacity: "0",
  openingHours: DAYS.map((d) => ({
    day: d.key,
    open: "11:00",
    close: "23:00",
    closed: false,
  })),
});

export const restaurantToValues = (r: Restaurant): RestaurantFormValues => ({
  name: r.name,
  description: r.description ?? "",
  cuisines: [...r.cuisines],
  phone: r.phone ?? "",
  email: r.email ?? "",
  street: r.address.street,
  area: r.address.area ?? "",
  city: r.address.city,
  lat: r.location ? String(r.location.coordinates[1]) : "",
  lng: r.location ? String(r.location.coordinates[0]) : "",
  services: { ...r.services, dineIn: false },
  deliveryFee: String(r.deliveryFee),
  minOrder: String(r.minOrder),
  deliveryRadiusKm: String(r.deliveryRadiusKm),
  deliveryFeePerKm: String(r.deliveryFeePerKm ?? 0),
  taxRate: String(r.taxRate),
  seatingCapacity: String(r.seatingCapacity ?? 0),
  openingHours: r.openingHours.map((h) => ({ ...h })),
});

/** Checks the form and builds the API body, or returns the first error */
export const valuesToInput = (
  v: RestaurantFormValues,
):
  | { input: RestaurantInput; error?: undefined }
  | { input?: undefined; error: string } => {
  if (v.name.trim().length < 2) return { error: "Enter the restaurant name" };
  if (v.street.trim().length < 3) return { error: "Enter the street address" };
  if (v.city.trim().length < 2) return { error: "Enter the city" };

  if (v.email.trim() && !/^\S+@\S+\.\S+$/.test(v.email.trim()))
    return { error: "Enter a valid email" };
  if (v.phone.trim() && !/^\+?\d{10,13}$/.test(v.phone.replace(/[\s-]/g, ""))) {
    return { error: "Enter a valid phone number" };
  }

  // !v.services.dineIn && addd below if needed dine in
  if (!v.services.takeaway && !v.services.delivery) {
    return { error: "Turn on at least one service" };
  }

  const num = (text: string) => Number(text.replace(",", "."));
  const fields = {
    deliveryFee: num(v.deliveryFee),
    minOrder: num(v.minOrder),
    deliveryRadiusKm: num(v.deliveryRadiusKm),
    taxRate: num(v.taxRate),
    deliveryFeePerKm: num(v.deliveryFeePerKm),
    seatingCapacity: num(v.seatingCapacity),
  };
  if (Object.values(fields).some((n) => Number.isNaN(n) || n < 0)) {
    return { error: "Fees, tax, seats and times must be positive numbers" };
  }
  if (fields.taxRate > 100) return { error: "Tax can't be over 100%" };
  if (fields.deliveryRadiusKm > 50)
    return { error: "Delivery radius can be at most 50 km" };

  if (
    !Number.isInteger(fields.seatingCapacity) ||
    fields.seatingCapacity > 2000
  ) {
    return { error: "Seats must be a whole number up to 2000" };
  }
  if (v.services.dineIn && fields.seatingCapacity < 1) {
    return { error: "Enter the number of seats for Dine-in" };
  }
  const sameTime = v.openingHours.find((h) => !h.closed && h.open === h.close);
  if (sameTime) {
    const label =
      DAYS.find((d) => d.key === sameTime.day)?.label ?? sameTime.day;
    return { error: `${label}: opening and closing time can't be the same` };
  }
  // Coordinates: both or none
  let location: RestaurantInput["location"] = null;
  if (v.lat.trim() || v.lng.trim()) {
    const lat = num(v.lat);
    const lng = num(v.lng);
    if (Number.isNaN(lat) || lat < -90 || lat > 90)
      return { error: "Latitude must be between -90 and 90" };
    if (Number.isNaN(lng) || lng < -180 || lng > 180)
      return { error: "Longitude must be between -180 and 180" };
    location = { lat, lng };
  }

  return {
    input: {
      name: v.name.trim(),
      description: v.description.trim(),
      cuisines: v.cuisines,
      phone: v.phone.replace(/[\s-]/g, ""),
      email: v.email.trim().toLowerCase(),
      address: {
        street: v.street.trim(),
        area: v.area.trim(),
        city: v.city.trim(),
      },
      location, // null = no coordinates
      services: v.services,
      ...fields,
      openingHours: v.openingHours,
    },
  };
};

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <View className="mb-4 rounded-3xl bg-white p-5" style={cardShadow}>
      <Text className="text-base font-bold text-brand-dark">{title}</Text>
      {!!subtitle && (
        <Text className="mt-0.5 text-xs text-brand-light">{subtitle}</Text>
      )}
      <View className="mt-4">{children}</View>
    </View>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: "none" | "sentences" | "words";
  multiline?: boolean;
  suffix?: string;
};

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  required,
  disabled,
  keyboardType,
  autoCapitalize = "sentences",
  multiline,
  suffix,
}: FieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View className="mb-3 flex-1" style={{ opacity: disabled ? 0.45 : 1 }}>
      <Text className="mb-1.5 text-sm font-semibold text-brand-dark">
        {label}
        {required && <Text className="text-[#b42318]"> *</Text>}
      </Text>
      <View
        className="flex-row items-center rounded-2xl border-2 px-4"
        style={{
          borderColor: focused && !disabled ? colors.brand : colors.mistDark,
          backgroundColor: disabled
            ? colors.mist
            : focused
              ? colors.white
              : colors.mistLight,
        }}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          multiline={multiline}
          editable={!disabled}
          selectionColor={colors.brand}
          className="flex-1 py-3 text-base text-[#2e2117]"
          style={
            multiline ? { minHeight: 80, textAlignVertical: "top" } : undefined
          }
        />
        {!!suffix && (
          <Text className="ml-2 text-sm font-semibold text-brand-light">
            {suffix}
          </Text>
        )}
      </View>
    </View>
  );
}

type IconName = ComponentProps<typeof Ionicons>["name"];

function ToggleRow({
  icon,
  label,
  description,
  value,
  onChange,
}: {
  icon: IconName;
  label: string;
  description: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      className="mb-2 flex-row items-center rounded-2xl p-3"
      style={{ backgroundColor: value ? colors.brandSoft : colors.mistLight }}>
      <View
        className="mr-3 h-10 w-10 items-center justify-center rounded-xl"
        style={{ backgroundColor: value ? colors.brand : colors.mistDark }}>
        <Ionicons name={icon} size={20} color={colors.white} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-semibold text-brand-dark">{label}</Text>
        <Text className="text-xs text-brand-light">{description}</Text>
      </View>
      <View pointerEvents="none">
        <Switch
          value={value}
          trackColor={{ false: colors.mistDark, true: colors.switchOn }}
          thumbColor={value ? colors.brand : colors.white}
        />
      </View>
    </Pressable>
  );
}

function LockedNote({ text }: { text: string }) {
  return (
    <View
      className="mb-3 flex-row items-center rounded-xl px-3 py-2"
      style={{ backgroundColor: colors.mistLight }}>
      <Ionicons
        name="lock-closed"
        size={14}
        color={colors.brandLight}
        style={{ marginRight: 8 }}
      />
      <Text className="flex-1 text-xs text-brand-light">{text}</Text>
    </View>
  );
}

// function CuisinesInput({
//   value,
//   onChange,
// }: {
//   value: string[];
//   onChange: (next: string[]) => void;
// }) {
//   const [text, setText] = useState("");
//   const [focused, setFocused] = useState(false);

//   const has = (c: string) =>
//     value.some((v) => v.toLowerCase() === c.toLowerCase());

//   const add = (raw: string) => {
//     // Allow "Pakistani, BBQ" in one go
//     const items = raw
//       .split(",")
//       .map((c) => c.trim())
//       .filter(Boolean);
//     const next = [...value];
//     for (const item of items) {
//       if (next.length >= MAX_CUISINES) break;
//       if (!next.some((v) => v.toLowerCase() === item.toLowerCase()))
//         next.push(item.slice(0, 30));
//     }
//     onChange(next);
//     setText("");
//   };

//   const remove = (c: string) => onChange(value.filter((v) => v !== c));
//   const full = value.length >= MAX_CUISINES;

//   return (
//     <View className="mb-3">
//       <View className="mb-1.5 flex-row justify-between">
//         <Text className="text-sm font-semibold text-brand-dark">Cuisines</Text>
//         <Text className="text-xs text-brand-light">
//           {value.length}/{MAX_CUISINES}
//         </Text>
//       </View>

//       {/* Selected chips */}
//       {value.length > 0 && (
//         <View className="mb-2 flex-row flex-wrap gap-1.5">
//           {value.map((c) => (
//             <Pressable
//               key={c}
//               onPress={() => remove(c)}
//               className="flex-row items-center rounded-full px-3 py-1.5"
//               style={{ backgroundColor: colors.brand }}
//               hitSlop={4}>
//               <Text className="text-xs font-semibold text-white">{c}</Text>
//               <Text className="ml-1.5 text-xs text-white/80">✕</Text>
//             </Pressable>
//           ))}
//         </View>
//       )}

//       {/* Input + Add */}
//       {!full && (
//         <View className="flex-row items-center gap-2">
//           <View
//             className="flex-1 rounded-2xl border-2 px-4"
//             style={{
//               borderColor: focused ? colors.brand : colors.mistDark,
//               backgroundColor: focused ? colors.white : colors.mistLight,
//             }}>
//             <TextInput
//               value={text}
//               onChangeText={setText}
//               onFocus={() => setFocused(true)}
//               onBlur={() => setFocused(false)}
//               onSubmitEditing={() => add(text)}
//               placeholder="Type a cuisine"
//               placeholderTextColor={colors.placeholder}
//               autoCapitalize="words"
//               autoCorrect={false}
//               returnKeyType="done"
//               submitBehavior="submit"
//               selectionColor={colors.brand}
//               className="py-3 text-base text-[#2e2117]"
//             />
//           </View>
//           <Pressable
//             onPress={() => add(text)}
//             disabled={!text.trim()}
//             className="rounded-2xl px-4 py-3.5"
//             style={{
//               backgroundColor: text.trim() ? colors.brand : colors.mistDark,
//             }}>
//             <Text className="font-bold text-white">Add</Text>
//           </Pressable>
//         </View>
//       )}

//       {/* Quick suggestions (only ones not added yet) */}
//       {!full && (
//         <View className="mt-2 flex-row flex-wrap gap-1.5">
//           {CUISINE_SUGGESTIONS.filter((s) => !has(s)).map((s) => (
//             <Pressable
//               key={s}
//               onPress={() => add(s)}
//               className="rounded-full border px-3 py-1"
//               style={{
//                 borderColor: colors.mistDark,
//                 backgroundColor: colors.mistLight,
//               }}>
//               <Text className="text-xs font-semibold text-brand">+ {s}</Text>
//             </Pressable>
//           ))}
//         </View>
//       )}
//     </View>
//   );
// }

// ---------- Images: cover + logo ----------
const pickImage = (aspect: [number, number]) =>
  new Promise<PickedImage | null>((resolve) => {
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect,
      quality: 0.8,
    };
    const fromResult = (result: ImagePicker.ImagePickerResult) => {
      const asset = result.canceled ? undefined : result.assets[0];
      resolve(
        asset
          ? {
              uri: asset.uri,
              ...(asset.mimeType && { mimeType: asset.mimeType }),
              ...(asset.fileName && { fileName: asset.fileName }),
            }
          : null,
      );
    };

    Alert.alert("Choose image", undefined, [
      {
        text: "Take photo",
        onPress: async () => {
          const permission = await ImagePicker.requestCameraPermissionsAsync();
          if (!permission.granted) return resolve(null);
          fromResult(await ImagePicker.launchCameraAsync(options));
        },
      },
      {
        text: "Choose from gallery",
        onPress: async () =>
          fromResult(await ImagePicker.launchImageLibraryAsync(options)),
      },
      { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
    ]);
  });

function ImagesSection({
  coverUri,
  logoUri,
  name,
  onPickCover,
  onPickLogo,
}: {
  coverUri?: string;
  logoUri?: string;
  name: string;
  onPickCover: () => void;
  onPickLogo: () => void;
}) {
  return (
    <View
      className="mb-4 overflow-hidden rounded-3xl bg-white"
      style={cardShadow}>
      {/* Cover (2:1) */}
      <Pressable
        onPress={onPickCover}
        style={{ aspectRatio: 2, backgroundColor: colors.brandSoft }}>
        {coverUri ? (
          <Image
            source={{ uri: coverUri }}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
          />
        ) : (
          <View className="flex-1 items-center justify-center">
            <Ionicons name="image" size={36} color={colors.brand} />
            <Text className="mt-1 text-sm font-semibold text-brand">
              Add cover photo
            </Text>
          </View>
        )}
        <View
          className="absolute right-3 top-3 rounded-full px-3 py-1"
          style={{ backgroundColor: "rgba(61,37,16,0.8)" }}>
          <Text className="text-xs font-semibold text-white">
            {coverUri ? "Change cover" : "Cover"}
          </Text>
        </View>
      </Pressable>

      <View className="flex-row items-end px-5 pb-4 -mt-10">
        <Pressable
          onPress={onPickLogo}
          className="h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border-4 border-white"
          style={{ backgroundColor: colors.mistLight }}>
          {logoUri ? (
            <Image
              source={{ uri: logoUri }}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
            />
          ) : name.trim() ? (
            <Text className="text-2xl font-extrabold text-brand">
              {name.trim()[0]?.toUpperCase()}
            </Text>
          ) : (
            <Ionicons name="camera" size={26} color={colors.brand} />
          )}
        </Pressable>
        <View className="ml-3 flex-1 pb-1 ">
          <Pressable onPress={onPickLogo} hitSlop={6}>
            <Text className="text-sm font-bold text-brand">
              {logoUri ? "Change logo" : "Add logo"}
            </Text>
          </Pressable>
          <Text className="text-xs text-brand-light">
            Square logo · wide cover · optional
          </Text>
        </View>
      </View>
    </View>
  );
}

const timeToDate = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d;
};
const dateToTime = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// "14:30" → "2:30 PM"
const formatTime = (time: string) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
};

function TimeButton({ time, onPress }: { time: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="rounded-xl border px-3 py-2"
      style={{
        borderColor: colors.mistDark,
        backgroundColor: colors.mistLight,
      }}>
      <Text className="text-sm font-semibold text-brand-dark">
        {formatTime(time)}
      </Text>
    </Pressable>
  );
}

type Props = {
  initialValues?: RestaurantFormValues;
  /** Current image URLs (Edit screen) */
  initialLogo?: string;
  initialCover?: string;
  submitLabel: string;
  /** Return an error message to show it, or nothing on success */
  onSubmit: (
    input: RestaurantInput,
    images: RestaurantFormImages,
  ) => Promise<string | void>;
};

export default function RestaurantForm({
  initialValues,
  initialLogo,
  initialCover,
  submitLabel,
  onSubmit,
}: Props) {
  const insets = useSafeAreaInsets(); // space taken by Android's nav bar / iPhone home bar
  const [values, setValues] = useState<RestaurantFormValues>(
    initialValues ?? emptyRestaurantValues(),
  );
  const [images, setImages] = useState<RestaurantFormImages>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState<{
    index: number;
    field: "open" | "close";
  } | null>(null);

  const baseFee = Number(values.deliveryFee) || 0;
  const perKm = Number(values.deliveryFeePerKm) || 0;
  const feeExample = perKm
    ? `Customer 1 km away pays Rs ${baseFee + perKm * 1} (Rs ${baseFee} + Rs ${perKm} × 1 km). Distance is rounded up to whole km.`
    : `Flat fee: every delivery costs Rs ${baseFee}. Add a per-km charge to charge more for longer trips.`;
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");

  /** Fill lat/lng from the phone's GPS (stand inside the restaurant) */
  const fillLocation = async () => {
    setLocating(true);
    setLocationError("");
    try {
      const here = await getCurrentAddress();
      setValues((v) => ({
        ...v,
        lat: here.lat.toFixed(6),
        lng: here.lng.toFixed(6),
        // Only fill address text that's still empty — never overwrite typed text
        street: v.street.trim() ? v.street : (here.street ?? v.street),
        area: v.area.trim() ? v.area : (here.area ?? v.area),
        city: v.city.trim() ? v.city : (here.city ?? v.city),
      }));
      if (error) setError("");
    } catch (err) {
      setLocationError(
        err instanceof Error ? err.message : "Couldn't get your location",
      );
    } finally {
      setLocating(false);
    }
  };
  const set = <K extends keyof RestaurantFormValues>(
    key: K,
    value: RestaurantFormValues[K],
  ) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (error) setError("");
  };

  const setService = (
    key: keyof RestaurantFormValues["services"],
    on: boolean,
  ) => {
    setValues((v) => ({ ...v, services: { ...v.services, [key]: on } }));
    if (error) setError("");
  };
  const setHour = (index: number, changes: Partial<OpeningHour>) =>
    set(
      "openingHours",
      values.openingHours.map((h, i) =>
        i === index ? { ...h, ...changes } : h,
      ),
    );

  const copyMondayToAll = () => {
    const monday = values.openingHours[0];
    if (!monday) return;
    set(
      "openingHours",
      values.openingHours.map((h) => ({
        ...h,
        open: monday.open,
        close: monday.close,
        closed: monday.closed,
      })),
    );
  };

  const onTimeChange = (event: DateTimePickerEvent, date?: Date) => {
    const current = picker;
    if (Platform.OS === "android") setPicker(null); // Android shows a dialog
    if (event.type === "set" && date && current) {
      setHour(current.index, { [current.field]: dateToTime(date) });
    }
  };

  const chooseCover = async () => {
    const picked = await pickImage([2, 1]);
    if (picked) setImages((i) => ({ ...i, cover: picked }));
  };
  const chooseLogo = async () => {
    const picked = await pickImage([1, 1]);
    if (picked) setImages((i) => ({ ...i, logo: picked }));
  };

  const handleSubmit = async () => {
    const result = valuesToInput(values);
    if (result.error !== undefined) {
      setError(result.error);
      return;
    }
    setSaving(true);
    setError("");
    const message = await onSubmit(result.input, images);
    if (message) {
      setError(message);
      setSaving(false);
    }
    // On success the screen navigates away, so we leave "saving" on
  };

  const pickerHour = picker ? values.openingHours[picker.index] : undefined;
  const deliveryOff = !values.services.delivery;
  // const dineInOff = !values.services.dineIn;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1"
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 140 + insets.bottom,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* 0. Images */}
        <ImagesSection
          coverUri={images.cover?.uri ?? initialCover}
          logoUri={images.logo?.uri ?? initialLogo}
          name={values.name}
          onPickCover={chooseCover}
          onPickLogo={chooseLogo}
        />

        {/* 1. Basic info */}
        <Section title="Basic info" subtitle="What customers will see">
          <Field
            label="Restaurant name"
            required
            value={values.name}
            onChangeText={(t) => set("name", t)}
            placeholder="e.g. Savour Foods"
            autoCapitalize="words"
          />
          <Field
            label="Description"
            value={values.description}
            onChangeText={(t) => set("description", t)}
            placeholder="A short line about the restaurant"
            multiline
          />
          {/* <CuisinesInput
            value={values.cuisines}
            onChange={(next) => set("cuisines", next)}
          /> */}
          <View className="flex-row gap-3">
            <Field
              label="Phone"
              value={values.phone}
              onChangeText={(t) => set("phone", t)}
              placeholder="0512345678"
              keyboardType="phone-pad"
              autoCapitalize="none"
            />
            <Field
              label="Email"
              value={values.email}
              onChangeText={(t) => set("email", t)}
              placeholder="info@..."
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>
        </Section>

        {/* 2. Address */}
        <Section title="Address" subtitle="Where the restaurant is">
          <Field
            label="Street address"
            required
            value={values.street}
            onChangeText={(t) => set("street", t)}
            placeholder="Plot 12, Jinnah Avenue"
            autoCapitalize="words"
          />
          <View className="flex-row gap-3">
            <Field
              label="Area"
              value={values.area}
              onChangeText={(t) => set("area", t)}
              placeholder="Blue Area"
              autoCapitalize="words"
            />
            <Field
              label="City"
              required
              value={values.city}
              onChangeText={(t) => set("city", t)}
              placeholder="Islamabad"
              autoCapitalize="words"
            />
          </View>
          <Text className="mb-2 mt-1 text-xs text-brand-light">
            Map coordinates (optional) — used to check the delivery distance.
            Stand inside the restaurant and tap the button.
          </Text>
          <Pressable
            onPress={fillLocation}
            disabled={locating}
            className="mb-3 flex-row items-center justify-center rounded-2xl border-2 py-3 active:opacity-80"
            style={{
              borderColor: colors.brand,
              backgroundColor:
                values.lat && values.lng ? colors.brandSoft : colors.white,
            }}>
            {locating ? (
              <ActivityIndicator size="small" color={colors.brand} />
            ) : (
              <Ionicons
                name={
                  values.lat && values.lng ? "checkmark-circle" : "navigate"
                }
                size={18}
                color={colors.brand}
              />
            )}
            <Text className="ml-2 text-base font-bold text-brand">
              {locating
                ? "Finding location…"
                : values.lat && values.lng
                  ? "Update to my current location"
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
          <View className="flex-row gap-3">
            <Field
              label="Latitude"
              value={values.lat}
              onChangeText={(t) => set("lat", t)}
              placeholder="33.7104"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
            />
            <Field
              label="Longitude"
              value={values.lng}
              onChangeText={(t) => set("lng", t)}
              placeholder="73.0563"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
            />
          </View>
        </Section>

        {/* 3. Services */}
        <Section title="Services" subtitle="Turn on at least one">
          {/* <ToggleRow
            icon="cafe"
            label="Dine-in"
            description="Order ahead and reserve seats"
            value={values.services.dineIn}
            onChange={(v) => setService("dineIn", v)}
          /> */}
          <ToggleRow
            icon="bag-handle"
            label="Takeaway"
            description="Customer picks up the order"
            value={values.services.takeaway}
            onChange={(v) => setService("takeaway", v)}
          />
          <ToggleRow
            icon="bicycle"
            label="Delivery"
            description="Restaurant's own riders deliver"
            value={values.services.delivery}
            onChange={(v) => setService("delivery", v)}
          />
        </Section>

        {/* 4. Settings */}
        <Section title="Settings" subtitle="Prices are in PKR">
          {/* Always editable */}
          <Field
            label="Tax"
            value={values.taxRate}
            onChangeText={(t) => set("taxRate", t)}
            keyboardType="decimal-pad"
            suffix="%"
          />

          {/* Delivery settings */}
          <Text className="mb-2 mt-1 text-xs font-bold uppercase tracking-wide text-brand-light">
            Delivery
          </Text>
          {deliveryOff && <LockedNote text="Turn on Delivery to edit these" />}
          <View className="flex-row gap-3">
            <Field
              label="Minimum order"
              value={values.minOrder}
              onChangeText={(t) => set("minOrder", t)}
              keyboardType="decimal-pad"
              suffix="Rs"
              disabled={deliveryOff}
            />
            <Field
              label="Delivery radius"
              value={values.deliveryRadiusKm}
              onChangeText={(t) => set("deliveryRadiusKm", t)}
              keyboardType="decimal-pad"
              suffix="km"
              disabled={deliveryOff}
            />
          </View>
          <View className="flex-row gap-3">
            <Field
              label="Base fee"
              value={values.deliveryFee}
              onChangeText={(t) => set("deliveryFee", t)}
              keyboardType="decimal-pad"
              suffix="Rs"
              disabled={deliveryOff}
            />
            <Field
              label="Per km"
              value={values.deliveryFeePerKm}
              onChangeText={(t) => set("deliveryFeePerKm", t)}
              keyboardType="decimal-pad"
              suffix="Rs"
              disabled={deliveryOff}
            />
          </View>
          {!deliveryOff && (
            <View
              className="-mt-1 mb-4 flex-row items-start rounded-2xl px-3 py-2.5"
              style={{ backgroundColor: colors.mistLight }}>
              <Ionicons
                name="calculator"
                size={16}
                color={colors.brand}
                style={{ marginTop: 1 }}
              />
              <Text className="ml-2 flex-1 text-xs text-brand-dark">
                {feeExample}
              </Text>
            </View>
          )}

          {/* Dine-in settings
          <Text className="mb-2 mt-1 text-xs font-bold uppercase tracking-wide text-brand-light">
            Dine-in
          </Text>
          {dineInOff && <LockedNote text="Turn on Dine-in to edit these" />}
          <View className="flex-row gap-3">
            <Field
              label="Number of seats"
              required={!dineInOff}
              value={values.seatingCapacity}
              onChangeText={(t) => set("seatingCapacity", t)}
              keyboardType="number-pad"
              suffix="seats"
              disabled={dineInOff}
            />
          </View> */}
        </Section>

        {/* 5. Opening hours */}
        <Section
          title="Opening hours"
          subtitle="Closing before opening means after midnight">
          {values.openingHours.map((hour, index) => {
            const label =
              DAYS.find((d) => d.key === hour.day)?.label ?? hour.day;
            const sameTime = !hour.closed && hour.open === hour.close;
            return (
              <View
                key={hour.day}
                className="border-b py-2.5"
                style={{
                  borderColor: index === 6 ? "transparent" : colors.mist,
                  backgroundColor: sameTime ? "#fde8e6" : "transparent",
                  marginHorizontal: sameTime ? -8 : 0,
                  paddingHorizontal: sameTime ? 8 : 0,
                  borderRadius: sameTime ? 12 : 0,
                }}>
                <View className="flex-row items-center">
                  <Text
                    className="w-24 text-sm font-semibold"
                    style={{
                      color: sameTime ? colors.danger : colors.brandDark,
                    }}>
                    {label}
                  </Text>
                  {hour.closed ? (
                    <Text className="flex-1 text-sm italic text-brand-light">
                      Closed
                    </Text>
                  ) : (
                    <View className="flex-1 flex-row items-center gap-1.5">
                      <TimeButton
                        time={hour.open}
                        onPress={() => setPicker({ index, field: "open" })}
                      />
                      <Text className="text-brand-light">–</Text>
                      <TimeButton
                        time={hour.close}
                        onPress={() => setPicker({ index, field: "close" })}
                      />
                    </View>
                  )}
                  <Switch
                    value={!hour.closed}
                    onValueChange={(open) => setHour(index, { closed: !open })}
                    trackColor={{
                      false: colors.mistDark,
                      true: colors.switchOn,
                    }}
                    thumbColor={!hour.closed ? colors.brand : colors.white}
                  />
                </View>
                {sameTime && (
                  <View className="mt-1 flex-row items-center">
                    <Ionicons
                      name="alert-circle"
                      size={13}
                      color={colors.danger}
                    />
                    <Text
                      className="ml-1 text-xs font-semibold"
                      style={{ color: colors.danger }}>
                      Opening and closing time can't be the same. Change one, or
                      switch the day off.
                    </Text>
                  </View>
                )}
              </View>
            );
          })}

          <Pressable
            onPress={copyMondayToAll}
            className="mt-3 items-center rounded-2xl bg-brand-soft py-3">
            <Text className="text-sm font-bold text-brand">
              Copy Monday to all days
            </Text>
          </Pressable>

          {/* Time picker */}
          {picker && pickerHour && (
            <DateTimePicker
              value={timeToDate(pickerHour[picker.field])}
              mode="time"
              is24Hour={false}
              display={Platform.OS === "ios" ? "spinner" : "default"}
              onChange={onTimeChange}
            />
          )}
          {picker && Platform.OS === "ios" && (
            <Pressable onPress={() => setPicker(null)} className="items-end">
              <Text className="font-semibold text-brand">Done</Text>
            </Pressable>
          )}
        </Section>
      </ScrollView>

      {/* Save bar */}
      <View
        className="absolute bottom-0 left-0 right-0 border-t bg-white px-4 pt-3"
        style={{
          borderColor: colors.mistDark,
          paddingBottom: Math.max(insets.bottom, 12) + 8,
        }}>
        {!!error && (
          <Text className="mb-2 text-center text-sm text-[#b42318]">
            {error}
          </Text>
        )}
        <Pressable
          onPress={handleSubmit}
          disabled={saving}
          android_ripple={{ color: colors.brandDark }}
          className="overflow-hidden rounded-2xl">
          <View
            className="items-center rounded-2xl py-4"
            style={{
              backgroundColor: colors.brand,
              opacity: saving ? 0.7 : 1,
            }}>
            {saving ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text className="text-base font-bold text-white">
                {submitLabel}
              </Text>
            )}
          </View>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
