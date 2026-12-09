import {
  DefaultTheme,
  SplashScreen,
  Stack,
  ThemeProvider,
  router,
  useSegments,
  type ErrorBoundaryProps,
  type Href,
} from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { LogBox, Pressable, Text, View } from "react-native";
import { colors } from "../constants/theme";
import "../../global.css";
import OfflineBanner from "../components/OfflineBanner";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { CartProvider } from "../context/CartContext";
import { usePushNotifications } from "../hooks/usePushNotifications";
import { useRealtime } from "../hooks/useRealtime";
import { Sentry, setSentryUser } from "../lib/sentry";
import AppBackground from "../components/AppBackground";
import { Image } from "expo-image";
import AnimatedSplash from "../components/AnimatedSplash";

LogBox.ignoreLogs(["ImageBackground is deprecated"]);
const TRANSPARENT_THEME = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: "transparent" },
};
SplashScreen.preventAutoHideAsync();

function SplashScreenController({ onReady }: { onReady: () => void }) {
  const { isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(onReady, 3000);
    return () => clearTimeout(timer);
  }, [isLoading, onReady]);

  return null;
}

function RootNavigator({ onReady }: { onReady: () => void }) {
  const { user, isLoading } = useAuth();
  const segments = useSegments();

  const isSuperAdmin = user?.role === "superadmin";
  const isCustomer = user?.role === "customer";
  const isManager = user?.role === "manager";
  const needsProfile = isCustomer && !user?.profileCompleted;
  const mustChangePassword = isManager && !!user?.mustChangePassword;
  const canOpenOrders =
    (isManager && !mustChangePassword) || (isCustomer && !needsProfile);
  usePushNotifications(user, !isLoading && canOpenOrders);
  useRealtime(user, !isLoading && (canOpenOrders || isSuperAdmin));
  const userId = user?._id;
  const role = user?.role;
  useEffect(() => {
    setSentryUser(userId && role ? { _id: userId, role } : null);
  }, [userId, role]);
  useEffect(() => {
    if (isLoading) return;
    const group = segments[0];

    let to: Href | null = null;
    if (!user && group !== "(auth)") to = "/login";
    else if (isSuperAdmin && group !== "(admin)") to = "/admin";
    else if (mustChangePassword && group !== "(setup)") to = "/change-password";
    else if (isManager && !mustChangePassword && group !== "(manager)")
      to = "/manager";
    else if (needsProfile && group !== "(onboarding)") to = "/complete-profile";
    else if (isCustomer && !needsProfile && group !== "(customer)") to = "/";

    if (to) {
      router.replace(to);
      return;
    }

    onReady();
  }, [
    user,
    isLoading,
    isSuperAdmin,
    isManager,
    mustChangePassword,
    needsProfile,
    isCustomer,
    segments,
    onReady,
  ]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: "transparent" },
      }}>
      {/* Super Admin */}
      <Stack.Protected guard={isSuperAdmin}>
        <Stack.Screen name="(admin)" />
      </Stack.Protected>

      {/* Restaurant Manager (password already set) */}
      <Stack.Protected guard={isManager && !mustChangePassword}>
        <Stack.Screen name="(manager)" />
      </Stack.Protected>

      {/* Manager who must replace the temporary password */}
      <Stack.Protected guard={mustChangePassword}>
        <Stack.Screen name="(setup)" />
      </Stack.Protected>

      {/* Customers with a complete profile */}
      <Stack.Protected guard={isCustomer && !needsProfile}>
        <Stack.Screen name="(customer)" />
      </Stack.Protected>

      {/* Customers who still need to fill their profile */}
      <Stack.Protected guard={needsProfile}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>

      {/* Logged-out users */}
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

function RootLayout() {
  // ready = the app is on the right screen; done = the splash exit has finished
  const [appReady, setAppReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const markReady = useCallback(() => setAppReady(true), []);
  const removeSplash = useCallback(() => setSplashDone(true), []);

  return (
    <ThemeProvider value={TRANSPARENT_THEME}>
      <AppBackground>
        <AuthProvider>
          <CartProvider>
            <SplashScreenController onReady={markReady} />
            <RootNavigator onReady={markReady} />
            <OfflineBanner />
            {/* On top of everything until its exit animation finishes */}
            {!splashDone && (
              <AnimatedSplash ready={appReady} onDone={removeSplash} />
            )}
          </CartProvider>
        </AuthProvider>
      </AppBackground>
    </ThemeProvider>
  );
}
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <View
      className="flex-1 items-center justify-center px-8"
      style={{ backgroundColor: colors.cream }}>
      <View
        style={{
          width: 116,
          height: 116,
          borderRadius: 58,
          overflow: "hidden",
        }}>
        <Image
          source={require("../../assets/images/dailybrew-stacked.png")}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          accessibilityLabel="DailyBrew"
        />
      </View>

      <Text className="mt-6 text-center text-xl font-extrabold text-brand-dark">
        Something went wrong
      </Text>
      <Text className="mt-2 text-center text-sm text-brand-light">
        Sorry about that. Please try again. If it keeps happening, close and
        reopen the app.
      </Text>

      <Pressable
        onPress={retry}
        className="mt-8 rounded-2xl px-8 py-3.5"
        style={{ backgroundColor: colors.brand }}>
        <Text className="text-base font-bold text-white">Try again</Text>
      </Pressable>
    </View>
  );
}

export default Sentry.wrap(RootLayout);
