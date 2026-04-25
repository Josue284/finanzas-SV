import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { fontSize, touchTarget } from '../../utils/responsive';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

function TabIcon({ name, focused }: { name: IoniconName; focused: boolean }) {
  const { theme } = useTheme();
  return <Ionicons name={focused ? name : `${name}-outline` as IoniconName} size={24} color={focused ? theme.accent : theme.text2} />;
}

export default function TabLayout() {
  const { theme } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: theme.tabBar,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          height: Math.max(70, touchTarget + 26),
          paddingBottom: 10,
          paddingTop: 8,
        },
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.text2,
        tabBarLabelStyle: { fontSize: fontSize.xs, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Inicio', tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} /> }}
      />
      <Tabs.Screen
        name="expenses"
        options={{ title: 'Gastos', tabBarIcon: ({ focused }) => <TabIcon name="receipt" focused={focused} /> }}
      />
      <Tabs.Screen
        name="budget"
        options={{ title: 'Presupuesto', tabBarIcon: ({ focused }) => <TabIcon name="pie-chart" focused={focused} /> }}
      />
      <Tabs.Screen
        name="goals"
        options={{ title: 'Metas', tabBarIcon: ({ focused }) => <TabIcon name="flag" focused={focused} /> }}
      />
      <Tabs.Screen
        name="reports"
        options={{ title: 'Reportes', tabBarIcon: ({ focused }) => <TabIcon name="bar-chart" focused={focused} /> }}
      />
    </Tabs>
  );
}
