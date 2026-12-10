import { Stack } from "expo-router";
import { screenBackground } from "../../components/AppBackground";
export default function AuthLayout() {
    return (
    <Stack
      screenLayout={screenBackground}
      screenOptions={{ headerShown: false }}
    />
  );
}
