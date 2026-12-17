import React, { useEffect, useMemo, useState } from 'react';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { navigationRef } from './src/navigationRef';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardSafe } from './src/keyboard';
import { getDb, getMeta } from './src/db';
import { startAutoSync, stopAutoSync } from './src/autoSync';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { OnboardScreen } from './src/screens/OnboardScreen';
import { HomeRouter } from './src/screens/HomeRouter';
import { AnimalsScreen } from './src/screens/AnimalsScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { PurchaseDraftScreen } from './src/screens/PurchaseDraftScreen';
import { OutboxScreen } from './src/screens/OutboxScreen';
import { HealthScreen } from './src/screens/HealthScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { EggsScreen } from './src/screens/EggsScreen';
import { FeedScreen } from './src/screens/FeedScreen';
import { BatchesScreen } from './src/screens/BatchesScreen';
import { WeightScreen } from './src/screens/WeightScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { StocksScreen } from './src/screens/StocksScreen';
import { StockReceiveScreen } from './src/screens/StockReceiveScreen';
import { StockIssueScreen } from './src/screens/StockIssueScreen';
import { ApprovalsScreen } from './src/screens/ApprovalsScreen';
import { CustomersScreen } from './src/screens/CustomersScreen';
import { PartnersScreen } from './src/screens/PartnersScreen';
import { SalesScreen } from './src/screens/SalesScreen';
import { InvoicesScreen } from './src/screens/InvoicesScreen';
import { CollectScreen } from './src/screens/CollectScreen';
import { TreasuryScreen } from './src/screens/TreasuryScreen';
import { FarmsScreen } from './src/screens/FarmsScreen';
import { OwnerResultsScreen } from './src/screens/OwnerResultsScreen';
import { OwnerReportsScreen } from './src/screens/OwnerReportsScreen';
import { TeamScreen } from './src/screens/TeamScreen';
import { FarmSettingsScreen } from './src/screens/FarmSettingsScreen';
import { RoleModeScreen } from './src/screens/RoleModeScreen';
import { SupportTicketsScreen } from './src/screens/SupportTicketsScreen';
import { TraceabilityScreen } from './src/screens/TraceabilityScreen';
import { EmployeesScreen } from './src/screens/EmployeesScreen';
import { AuditScreen } from './src/screens/AuditScreen';
import { AnimalDetailScreen } from './src/screens/AnimalDetailScreen';
import { PurchasingScreen } from './src/screens/PurchasingScreen';
import { ManagerOwnerReportScreen } from './src/screens/ManagerOwnerReportScreen';
import { BackupsScreen } from './src/screens/BackupsScreen';
import { AppHeader } from './src/components/AppHeader';
import { AppDrawer, DrawerItem } from './src/components/AppDrawer';
import { ShellProvider, useShell } from './src/shell/ShellContext';
import { navigateRoleTarget, TabKey } from './src/nav/roleNav';
import { setSessionExpiredHandler } from './src/api';
import { logoutSession } from './src/authSession';
import { colors } from './src/theme';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const ALL_TABS: {
  key: TabKey;
  label: string;
  component: React.ComponentType<any>;
}[] = [
  { key: 'Home', label: 'Accueil', component: HomeRouter },
  { key: 'Tasks', label: 'Tâches', component: TasksScreen },
  { key: 'Eggs', label: 'Œufs', component: EggsScreen },
  { key: 'Health', label: 'Santé', component: HealthScreen },
  { key: 'Animals', label: 'Animaux', component: AnimalsScreen },
  { key: 'Batches', label: 'Lots', component: BatchesScreen },
  { key: 'Stocks', label: 'Stocks', component: StocksScreen },
  { key: 'Receive', label: 'Réception', component: StockReceiveScreen },
  { key: 'Issue', label: 'Sortie', component: StockIssueScreen },
  { key: 'Approve', label: 'Approuver', component: ApprovalsScreen },
  { key: 'Purchase', label: 'Achats', component: PurchaseDraftScreen },
  { key: 'Customers', label: 'Clients', component: CustomersScreen },
  { key: 'Sales', label: 'Ventes', component: SalesScreen },
  { key: 'Invoices', label: 'Factures', component: InvoicesScreen },
  { key: 'Collect', label: 'Encaisser', component: CollectScreen },
  { key: 'Treasury', label: 'Trésorerie', component: TreasuryScreen },
  { key: 'Farms', label: 'Sites', component: FarmsScreen },
  { key: 'Results', label: 'Résultats', component: OwnerResultsScreen },
  { key: 'OwnerReports', label: 'Rapports', component: OwnerReportsScreen },
  { key: 'Team', label: 'Équipe', component: TeamScreen },
  { key: 'Settings', label: 'Réglages', component: FarmSettingsScreen },
  { key: 'Employees', label: 'Personnel', component: EmployeesScreen },
  { key: 'More', label: 'Plus', component: MoreScreen },
];

function MainHeader() {
  const navigation = useNavigation<any>();
  const {
    farmName,
    roleLabel,
    roleCode,
    initials,
    notifCount,
    openDrawer,
  } = useShell();

  return (
    <AppHeader
      farmName={farmName}
      roleLabel={roleLabel}
      roleCode={roleCode}
      initials={initials}
      notifCount={notifCount}
      onMenu={openDrawer}
      onNotif={() => navigation.navigate('Notifications')}
      onProfile={() => navigation.navigate('Profile')}
    />
  );
}

function MainDrawer() {
  const navigation = useNavigation<any>();
  const {
    drawerOpen,
    closeDrawer,
    farmName,
    roleLabel,
    roleCode,
    roleNav,
    onLoggedOut,
  } = useShell();

  const items: DrawerItem[] = useMemo(
    () =>
      roleNav.drawer.map((d) => ({
        key: d.key,
        label: d.label,
        hint: d.hint,
        section: d.section,
        mark: d.mark,
        onPress: () => navigateRoleTarget(navigation, d.target),
      })),
    [navigation, roleNav.drawer]
  );

  return (
    <AppDrawer
      open={drawerOpen}
      onClose={closeDrawer}
      farmName={farmName}
      roleLabel={roleLabel}
      roleCode={roleCode}
      items={items}
      onLogout={() => {
        void logoutSession(onLoggedOut);
      }}
    />
  );
}

/** Shell principal sans footer : navigation 100 % via header + sidebar. */
function MainTabs() {
  return (
    <>
      <MainDrawer />
      <Tab.Navigator
        screenOptions={{
          header: () => <MainHeader />,
          tabBarStyle: { display: 'none', height: 0 },
        }}
      >
        {ALL_TABS.map((tab) => (
          <Tab.Screen
            key={tab.key}
            name={tab.key}
            component={tab.component}
            options={{
              title: tab.label,
              tabBarButton: () => null,
            }}
          />
        ))}
      </Tab.Navigator>
    </>
  );
}

function stackHeaderOptions(title: string) {
  return {
    title,
    headerStyle: { backgroundColor: colors.greenDeep },
    headerTintColor: '#fff',
    headerTitleStyle: { fontWeight: '800' as const },
    headerShadowVisible: false,
  };
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [welcomeSeen, setWelcomeSeen] = useState(false);

  useEffect(() => {
    (async () => {
      await getDb();
      const token = await getMeta('access_token');
      const seen = await getMeta('welcome_seen');
      setAuthed(!!token);
      setWelcomeSeen(!!seen);
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!authed) return;
    // Les saisies en attente restent dans le téléphone jusqu'à la reconnexion.
    setSessionExpiredHandler(() => {
      setSessionExpiredHandler(null);
      void logoutSession(() => setAuthed(false));
    });
    return () => setSessionExpiredHandler(null);
  }, [authed]);

  useEffect(() => {
    if (!ready) return;
    if (authed) {
      startAutoSync();
      return () => stopAutoSync();
    }
    stopAutoSync();
  }, [ready, authed]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: colors.bg,
        }}
      >
        <ActivityIndicator size="large" color={colors.greenPrimary} />
      </View>
    );
  }

  const bootRoute = authed ? 'Main' : welcomeSeen ? 'Login' : 'Welcome';

  return (
    <SafeAreaProvider>
      <ShellProvider onLoggedOut={() => setAuthed(false)}>
        <NavigationContainer ref={navigationRef}>
          <StatusBar style="light" />
          <KeyboardSafe offset={0}>
          <Stack.Navigator
            initialRouteName={bootRoute}
            screenOptions={{
              contentStyle: { backgroundColor: colors.bg },
              animation: 'fade_from_bottom',
            }}
          >
            <Stack.Screen
              name="Welcome"
              component={WelcomeScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen name="Login" options={{ headerShown: false }}>
              {(props) => (
                <LoginScreen
                  {...props}
                  onLoggedIn={() => {
                    setAuthed(true);
                    props.navigation.replace('Main');
                  }}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Onboard" options={{ headerShown: false }}>
              {(props) => (
                <OnboardScreen
                  {...props}
                  onLoggedIn={() => {
                    setAuthed(true);
                    props.navigation.replace('Main');
                  }}
                />
              )}
            </Stack.Screen>
            <Stack.Screen
              name="Main"
              component={MainTabs}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={stackHeaderOptions('Notifications')}
            />
            <Stack.Screen
              name="Profile"
              component={ProfileScreen}
              options={stackHeaderOptions('Profil')}
            />
            <Stack.Screen
              name="Animals"
              component={AnimalsScreen}
              options={stackHeaderOptions('Animaux')}
            />
            <Stack.Screen
              name="AnimalDetail"
              component={AnimalDetailScreen}
              options={stackHeaderOptions('Fiche animal')}
            />
            <Stack.Screen
              name="Feed"
              component={FeedScreen}
              options={stackHeaderOptions('Aliment lot')}
            />
            <Stack.Screen
              name="Batches"
              component={BatchesScreen}
              options={stackHeaderOptions('Lots')}
            />
            <Stack.Screen
              name="Weight"
              component={WeightScreen}
              options={stackHeaderOptions('Pesée')}
            />
            <Stack.Screen
              name="PurchaseDraft"
              component={PurchaseDraftScreen}
              options={stackHeaderOptions('Besoin matériel')}
            />
            <Stack.Screen
              name="Outbox"
              component={OutboxScreen}
              options={stackHeaderOptions('File sync')}
            />
            <Stack.Screen
              name="Reports"
              component={ReportsScreen}
              options={stackHeaderOptions('Rapports')}
            />
            <Stack.Screen
              name="RoleMode"
              component={RoleModeScreen}
              options={stackHeaderOptions('Mode / rôle')}
            />
            <Stack.Screen
              name="Support"
              component={SupportTicketsScreen}
              options={stackHeaderOptions('Support')}
            />
            <Stack.Screen
              name="Traceability"
              component={TraceabilityScreen}
              options={stackHeaderOptions('Traçabilité')}
            />
            <Stack.Screen
              name="Partners"
              component={PartnersScreen}
              options={stackHeaderOptions('Partenaires')}
            />
            <Stack.Screen
              name="Audit"
              component={AuditScreen}
              options={stackHeaderOptions('Journal d’audit')}
            />
            <Stack.Screen
              name="Purchasing"
              component={PurchasingScreen}
              options={stackHeaderOptions('Achats')}
            />
            <Stack.Screen
              name="ManagerOwnerReport"
              component={ManagerOwnerReportScreen}
              options={stackHeaderOptions('Rapport propriétaire')}
            />
            <Stack.Screen
              name="Backups"
              component={BackupsScreen}
              options={stackHeaderOptions('Sauvegardes')}
            />
          </Stack.Navigator>
          </KeyboardSafe>
        </NavigationContainer>
      </ShellProvider>
    </SafeAreaProvider>
  );
}
