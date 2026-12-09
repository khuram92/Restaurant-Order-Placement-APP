import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { cardShadow, colors } from "../../../constants/theme";
import { useAuth } from "../../../context/AuthContext";

type IconName = ComponentProps<typeof Ionicons>["name"];

function MenuCard({
  icon,
  title,
  subtitle,
  onPress,
  disabled,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className="mb-3 flex-row items-center rounded-3xl bg-white p-5"
      style={[cardShadow, { opacity: disabled ? 0.55 : 1 }]}>
      <View
        className="mr-4 h-12 w-12 items-center justify-center rounded-2xl"
        style={{ backgroundColor: disabled ? colors.mistDark : colors.brand }}>
        <Ionicons name={icon} size={24} color={colors.white} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-bold text-brand-dark">{title}</Text>
        <Text className="text-sm text-brand-light">{subtitle}</Text>
      </View>
      {!disabled && (
        <Ionicons name="chevron-forward" size={20} color={colors.brandLight} />
      )}
    </Pressable>
  );
}

export default function AdminDashboard() {
  const { user, signOut } = useAuth();

  return (
    <View className="flex-1">
      <Stack.Screen options={{ headerShown: false }} />

      {/* Brown top area */}
      <View
        style={{
          backgroundColor: colors.brand,
          borderBottomLeftRadius: 28,
          borderBottomRightRadius: 28,
        }}>
        <SafeAreaView edges={["top"]}>
          <View className="px-6 pb-10 pt-4">
            {/* Logo + bell + Log out */}
            <View className="flex-row items-center justify-between">
              <Image
                source={require("../../../../assets/images/dailybrew-wordmark-light.png")}
                style={{ width: 130, height: 28 }}
                contentFit="contain"
                accessibilityLabel="DailyBrew"
              />
              <View className="flex-row items-center gap-4">
                {/* <NotificationBell href="/manager/notifications" /> */}
                <Pressable
                  onPress={signOut}
                  hitSlop={8}
                  className="flex-row items-center">
                  <Ionicons name="log-out" size={20} color={colors.white} />
                  <Text className="ml-1 text-sm font-semibold text-white">
                    Log out
                  </Text>
                </Pressable>
              </View>
            </View>
            <Text className="ml-1 text-sm font-bold uppercase text-white">
              Admin
            </Text>
            <Text className="mt-3 text-xl" style={{ color: colors.brandSoft }}>
              Welcome back
            </Text>
            {/* Role badge */}
            <View
              className="mt-6 flex-row items-center self-start gap-4 rounded-full px-3 py-1"
              style={{ backgroundColor: colors.brandDark }}>
              <Ionicons name="briefcase" size={14} color={colors.white} />
              <Text className="text-3xl font-extrabold text-white">
                {user?.firstName ?? "SuperAdmin"}
              </Text>
            </View>
            {!!user?.email && (
              <Text
                className="mt-1 text-sm px-2"
                style={{ color: colors.brandSoft }}>
                {user.email}
              </Text>
            )}
          </View>
        </SafeAreaView>
      </View>

      {/* Menu */}
      <View className="-mt-4 flex-1 rounded-t-3xl px-5 pt-6">
        <Text className="mb-3 text-xs font-bold uppercase tracking-wide text-brand-light">
          Manage
        </Text>

        <MenuCard
          icon="cafe"
          title="Restaurants"
          subtitle="Create, edit and activate restaurants"
          onPress={() => router.push("/admin/restaurants")}
        />
        <MenuCard
          icon="book"
          title="Brand Menu"
          subtitle="One menu for all branches, update them in one tap"
          onPress={() => router.push("/admin/brand-menu")}
        />
        <MenuCard
          icon="people"
          title="Managers"
          subtitle="Add managers and assign them to restaurants"
          onPress={() => router.push("/admin/managers")}
        />
        <MenuCard
          icon="stats-chart"
          title="Dashboard"
          subtitle="Revenue, orders and top restaurants"
          onPress={() => router.push("/admin/dashboard")}
        />
        <MenuCard
          icon="megaphone"
          title="Broadcasts"
          subtitle="Send news and offers to customers and managers"
          onPress={() => router.push("/admin/broadcasts")}
        />
      </View>
    </View>
  );
}
