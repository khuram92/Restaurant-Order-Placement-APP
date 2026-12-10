import { Stack } from "expo-router";
import { View } from "react-native";
import { screenBackground } from "../../components/AppBackground";
import PendingOrdersBar from "../../components/manager/PendingOrdersBar";
import { colors } from "../../constants/theme";

// Brown header for all manager screens + the "orders waiting" bar on top of them
export default function ManagerLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Stack
        screenLayout={screenBackground}
        screenOptions={{
          headerStyle: { backgroundColor: colors.brand },
          headerTintColor: colors.white,
          headerTitleStyle: { fontWeight: "700", color: colors.white },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: "transparent" },
        }}
      />
      <PendingOrdersBar />
    </View>
  );
}