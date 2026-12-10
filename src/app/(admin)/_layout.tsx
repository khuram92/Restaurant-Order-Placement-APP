import { Stack } from "expo-router";
import { colors } from "../../constants/theme";
import { screenBackground } from "../../components/AppBackground";

export default function AdminLayout() {
  return (
    <Stack
      screenLayout={screenBackground}
      screenOptions={{
        headerStyle: { backgroundColor: colors.brand },
        headerTintColor: colors.white,
        headerTitleStyle: { fontWeight: "700", color: colors.white },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: "transparent" },
        headerShown: false
      }}
    />
  );
}
