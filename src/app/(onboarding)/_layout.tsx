import { Stack } from "expo-router";
import { screenBackground } from "../../components/AppBackground";

export default function OnboardingLayout() {
  return (
    <Stack
      screenLayout={screenBackground}
      screenOptions={{ headerShown: false }}
    />
  );
}