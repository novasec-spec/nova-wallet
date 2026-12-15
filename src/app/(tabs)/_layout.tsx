import { Tabs } from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { colors, glass } from '../../components/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: glass.bgTop },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        // Tabs glide into each other instead of snapping.
        animation: 'shift',
        tabBarStyle: { backgroundColor: 'rgba(14,16,30,0.96)', borderTopColor: glass.border, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: glass.bgTop },
      }}
    >
      <Tabs.Screen name="wallet" options={{ title: 'Wallet', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "wallet" : "wallet-outline"} color={color as string} size={size} /> }} />
      <Tabs.Screen name="market" options={{ title: 'Market', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "stats-chart" : "stats-chart-outline"} color={color as string} size={size} /> }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "pulse" : "pulse-outline"} color={color as string} size={size} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "options" : "options-outline"} color={color as string} size={size} /> }} />
    </Tabs>
  );
}
