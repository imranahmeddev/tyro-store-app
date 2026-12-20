import { Tabs } from 'expo-router';
import { BarChart3, Boxes, ClipboardList, Store } from 'lucide-react-native';
import React from 'react';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

/**
 * PART 03 Native App Bottom Nav:
 * 72px tall, 24px icons, 11px labels, #FF4D00 active tint & badge.
 */
export default function TabsLayout() {
  const palette = useThemePalette();
  const outboxTotal = useSessionStore((s) => s.outboxCounts.total);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.tabBar,
          borderTopColor: palette.border,
          height: 72,
          paddingBottom: 10,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <BarChart3 size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarIcon: ({ color }) => <ClipboardList size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="catalog"
        options={{
          title: 'Products',
          tabBarIcon: ({ color }) => <Boxes size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="hub"
        options={{
          title: 'More',
          tabBarBadge: outboxTotal > 0 ? outboxTotal : undefined,
          tabBarBadgeStyle: { backgroundColor: palette.accent, color: '#FFFFFF' },
          tabBarIcon: ({ color }) => <Store size={24} color={color} />,
        }}
      />
    </Tabs>
  );
}
