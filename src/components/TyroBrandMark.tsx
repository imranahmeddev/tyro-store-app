import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse } from 'react-native-svg';

interface TyroOrbitMarkProps {
  size?: number;
  planetColor?: string;
  orbitColor?: string;
  dotColor?: string;
  ringColor?: string;
  strokeWidth?: number;
}

/**
 * Official TYRO Orbit Mark (1 circle + 1 tilted orbit at -22 deg + 1 #FF4D00 dot).
 */
export function TyroOrbitMark({
  size = 48,
  planetColor = '#0A0A0A',
  orbitColor = '#0A0A0A',
  dotColor = '#FF4D00',
  ringColor = '#FFFFFF',
  strokeWidth = 4.5,
}: TyroOrbitMarkProps) {
  const isLightPlanet =
    planetColor.toLowerCase() === '#ffffff' || planetColor.toLowerCase() === '#fafafa';
  const highlightColor = isLightPlanet ? '#0A0A0A' : '#FFFFFF';
  const highlightOpacity = isLightPlanet ? 0.08 : 0.18;

  return (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Ellipse
        cx="100"
        cy="100"
        rx="90"
        ry="34"
        fill="none"
        stroke={orbitColor}
        strokeWidth={strokeWidth}
        transform="rotate(-22 100 100)"
      />
      <Circle cx="100" cy="100" r="40" fill={planetColor} />
      <Ellipse
        cx="82"
        cy="82"
        rx="10"
        ry="6"
        fill={highlightColor}
        opacity={highlightOpacity}
      />
      <Circle
        cx="174"
        cy="60"
        r="10"
        fill={dotColor}
        stroke={ringColor}
        strokeWidth="2.5"
      />
    </Svg>
  );
}

interface TyroWordmarkProps {
  color?: string;
  mutedColor?: string;
  size?: 'sm' | 'lg';
}

export function TyroWordmark({
  color = '#0A0A0A',
  mutedColor = '#6B7280',
  size = 'lg',
}: TyroWordmarkProps) {
  const isLarge = size === 'lg';
  const isLightInk = color.toLowerCase() === '#ffffff' || color.toLowerCase() === '#fafafa';
  const ringColor = isLightInk ? '#0A0A0A' : '#FFFFFF';

  return (
    <View style={styles.wordmarkWrap}>
      <View style={styles.topLine}>
        <Text style={[styles.tyr, { color, fontSize: isLarge ? 30 : 19 }]}>TYR</Text>
        <Svg
          width={isLarge ? 36 : 22}
          height={isLarge ? 23 : 14}
          viewBox="0 0 84 52"
        >
          <Ellipse
            cx="42"
            cy="26"
            rx="38"
            ry="15"
            fill="none"
            stroke={color}
            strokeWidth="4.5"
            transform="rotate(-22 42 26)"
          />
          <Circle cx="42" cy="26" r="22" fill={color} />
          <Circle cx="63" cy="6" r="5" fill="#FF4D00" stroke={ringColor} strokeWidth="1.5" />
        </Svg>
      </View>
      <Text style={[styles.ecom, { color: mutedColor, fontSize: isLarge ? 11 : 8 }]}>
        ECOMMERCE ORBIT
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wordmarkWrap: {
    alignItems: 'center',
    gap: 2,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
  },
  tyr: {
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  ecom: {
    fontWeight: '600',
    letterSpacing: 3.2,
  },
});
