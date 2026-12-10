import type { ReactNode } from "react";
import { Image, StyleSheet, View, useWindowDimensions } from "react-native";
import { colors } from "../constants/theme";

const TILE = 300; // size of bg-pattern.png in dp (@2x / @3x are the sharp versions)
const pattern = require("../../assets/images/dailybrew-bg-tiles/light-bold/bg-pattern.png");
export default function AppBackground({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const cols = Math.ceil(width / TILE);
  const rows = Math.ceil(height / TILE) + 1;

  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: rows }, (_, r) => (
          <View key={r} style={styles.row}>
            {Array.from({ length: cols }, (_, c) => (
              <Image key={c} source={pattern} style={styles.tile} />
            ))}
          </View>
        ))}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.cream },
  row: { flexDirection: "row" },
  tile: { width: TILE, height: TILE },
});
export const screenBackground = ({ children }: { children: ReactNode }) => (
  <AppBackground>{children}</AppBackground>
);