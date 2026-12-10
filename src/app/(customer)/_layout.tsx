import { Stack } from "expo-router";
import { screenBackground } from "../../components/AppBackground";

export default function CustomerLayout() {
  return (
    <Stack
      screenLayout={screenBackground}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: "transparent" },
      }}
    />
  );
}
