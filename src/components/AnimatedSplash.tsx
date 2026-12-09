import { Image } from "expo-image";
import { SplashScreen } from "expo-router";
import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

// Must match the native splash in app.json (expo-splash-screen plugin),
// so the swap from the native splash to this one is invisible.
const BACKGROUND = "#3d2510"; // "backgroundColor"
const SPLASH_IMAGE = require("../../assets/images/dailybrew-app-icons-brown/splash-icon.png"); // "image"
const SIZE = 288; // "imageWidth"

const MIN_VISIBLE_MS = 900; // don't just blink on fast phones
const BREATHE = { duration: 700, easing: Easing.inOut(Easing.quad) };
const EXIT = { duration: 450, easing: Easing.out(Easing.cubic) };

interface Props {
  /** true once the app is on the right screen (login checked) */
  ready: boolean;
  /** called after the exit animation, so the parent can remove this */
  onDone: () => void;
}

/**
 * Animated copy of the native splash: takes over from it, "breathes" while
 * the app loads behind it, then zooms + fades away to reveal the app.
 */
export default function AnimatedSplash({ ready, onDone }: Props) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const shownAt = useRef(0);
  const started = useRef(false);

  // Our copy is on screen → remove the native splash and start breathing
  const onDisplay = () => {
    if (started.current) return;
    started.current = true;
    shownAt.current = Date.now();
    void SplashScreen.hideAsync();
    scale.set(
      withRepeat(
        withSequence(withTiming(1.06, BREATHE), withTiming(1, BREATHE)),
        -1,
      ),
    );
  };

  // App ready → exit animation (after the minimum visible time)
  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync(); // just in case onDisplay never fired

    const visibleFor = shownAt.current ? Date.now() - shownAt.current : 0;
    const timer = setTimeout(
      () => {
        cancelAnimation(scale);
        scale.set(withTiming(1.25, EXIT));
        opacity.set(
          withTiming(0, EXIT, (finished) => {
            if (finished) scheduleOnRN(onDone);
          }),
        );
      },
      Math.max(0, MIN_VISIBLE_MS - visibleFor),
    );
    return () => clearTimeout(timer);
  }, [ready, onDone, scale, opacity]);

  const backgroundStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.root, backgroundStyle]}>
      <Animated.View style={logoStyle}>
        <Image
          source={SPLASH_IMAGE}
          style={styles.image}
          contentFit="contain"
          onDisplay={onDisplay}
          accessibilityLabel="DailyBrew"
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: BACKGROUND,
    alignItems: "center",
    justifyContent: "center",
  },
  image: { width: SIZE, height: SIZE },
});