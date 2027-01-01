import React, { useEffect, useState } from 'react';
import {
  NavigationContainer,
  useNavigation,
  useNavigationState,
} from '@react-navigation/native';
import { navigationRef } from './src/navigationRef';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardSafe } from './src/keyboard';
import { getDb } from './src/db';
import { startAutoSync, stopAutoSync } from './src/autoSync';
import { LoginScreen } from './src/screens/LoginScreen';
import { CourierHistoryScreen, MissionStepScreen } from './src/screens/CourierScreens';
import {
  DeliveriesScreen,
  DeliveryDetailScreen,
  DeliveryFormScreen,
} from './src/screens/DeliveriesScreen';
import {
  JournalScreen,
  ReportDetailScreen,
  ReportFormScreen,
} from './src/screens/JournalScreen';
import { SubscriptionScreen } from './src/screens/SubscriptionScreen';
import { HomeRouter } from './src/screens/HomeRouter';
import {
  AnimalFormScreen,
  AnimalsScreen,
} from './src/screens/AnimalsScreen';
import {
  TaskDetailScreen,
  TaskFormScreen,
  TasksScreen,
} from './src/screens/TasksScreen';
import { PurchaseDraftScreen } from './src/screens/PurchaseDraftScreen';
import { OutboxScreen } from './src/screens/OutboxScreen';
import {
  HealthFormScreen,
  HealthNotifyScreen,
  HealthReviewScreen,
  HealthScreen,
  ProtocolsScreen,
} from './src/screens/HealthScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { EggsScreen } from './src/screens/EggsScreen';
import { MilkScreen } from './src/screens/MilkScreen';
import { FeedScreen } from './src/screens/FeedScreen';
import { BatchDetailScreen, BatchesScreen } from './src/screens/BatchesScreen';
import { WeightScreen } from './src/screens/WeightScreen';
import { VoiceScreen } from './src/screens/VoiceScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import { loadTextScale } from './src/textScale';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import {
  InventoryCountScreen,
  StockItemScreen,
  StockMovementsScreen,
  StocksScreen,
} from './src/screens/StocksScreen';
import { StockReceiveScreen } from './src/screens/StockReceiveScreen';
import { StockIssueScreen } from './src/screens/StockIssueScreen';
import { AlertsScreen } from './src/screens/AlertsScreen';
import { BreedsScreen, FacilitiesScreen } from './src/screens/FacilitiesScreen';
import { ApprovalDetailScreen, ApprovalsScreen } from './src/screens/ApprovalsScreen';
import { CustomersScreen } from './src/screens/CustomersScreen';
import {
  PartnerDetailScreen,
  PartnerFormScreen,
  PartnersScreen,
} from './src/screens/PartnersScreen';
import {
  QuoteFormScreen,
  SalesDetailScreen,
  SalesScreen,
} from './src/screens/SalesScreen';
import {
  InvoiceDetailScreen,
  InvoicesScreen,
} from './src/screens/InvoicesScreen';
import {
  CollectScreen,
  PaymentScreen,
} from './src/screens/CollectScreen';
import {
  ExpenseScreen,
  TransferScreen,
  TreasuryScreen,
} from './src/screens/TreasuryScreen';
import { FarmsScreen } from './src/screens/FarmsScreen';
import { OwnerResultsScreen } from './src/screens/OwnerResultsScreen';
import {
  OwnerReportDetailScreen,
  OwnerReportsScreen,
} from './src/screens/OwnerReportsScreen';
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
import { AppTabBar } from './src/components/AppTabBar';
import {
  DRAWER_FOOTER,
  DrawerDef,
  iconForDrawer,
  navigateRoleTarget,
  TabKey,
} from './src/nav/roleNav';
import { setSessionExpiredHandler } from './src/api';
import { logoutSession, restoreSession } from './src/authSession';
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
  { key: 'Eggs', label: 'Poules et œufs', component: EggsScreen },
  { key: 'Milk', label: 'Lait', component: MilkScreen },
  { key: 'Health', label: 'Santé', component: HealthScreen },
  { key: 'Animals', label: 'Animaux', component: AnimalsScreen },
  { key: 'Batches', label: 'Lots', component: BatchesScreen },
  { key: 'Stocks', label: 'Stocks', component: StocksScreen },
  { key: 'Receive', label: 'Réception', component: StockReceiveScreen },
  { key: 'Issue', label: 'Sortie', component: StockIssueScreen },
  { key: 'Approve', label: 'Approuver', component: ApprovalsScreen },
  { key: 'Purchase', label: 'Achats', component: PurchaseDraftScreen },
  { key: 'Purchasing', label: 'Achats', component: PurchasingScreen },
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
  { key: 'Journal', label: 'Journal', component: JournalScreen },
  { key: 'Deliveries', label: 'Livraisons', component: DeliveriesScreen },
  { key: 'Subscription', label: 'Abonnement', component: SubscriptionScreen },
  { key: 'MissionHistory', label: 'Historique', component: CourierHistoryScreen },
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

/** Onglet affiché dans Main, lu depuis le stack racine. */
function useActiveTab(): string {
  return useNavigationState((state) => {
    const tabs = state?.routes.find((r) => r.name === 'Main')?.state;
    return tabs?.routes[tabs.index ?? 0]?.name ?? 'Home';
  });
}

function MainDrawer() {
  const navigation = useNavigation<any>();
  const activeTab = useActiveTab();
  const {
    drawerOpen,
    closeDrawer,
    farmName,
    username,
    initials,
    roleLabel,
    roleCode,
    roleNav,
    notifCount,
    onLoggedOut,
  } = useShell();

  const toItem = (d: DrawerDef): DrawerItem => ({
    key: d.key,
    label: d.label,
    section: d.section,
    icon: iconForDrawer(d.key),
    active: d.target.kind === 'tab' && d.target.name === activeTab,
    badge: d.key === 'outbox' ? notifCount : undefined,
    onPress: () => navigateRoleTarget(navigation, d.target),
  });
  const footer = DRAWER_FOOTER.filter(
    (d) => d.key !== 'support' || roleNav.homeMode !== 'courier'
  );
  const footerKeys = footer.map((d) => d.key);

  return (
    <AppDrawer
      open={drawerOpen}
      onClose={closeDrawer}
      farmName={farmName}
      userName={username}
      initials={initials}
      roleLabel={roleLabel}
      roleCode={roleCode}
      note={roleNav.note}
      items={roleNav.drawer
        .filter((d) => !footerKeys.includes(d.key))
        .map(toItem)}
      footer={footer.map(toItem)}
      onChangeRole={() => navigation.navigate('RoleMode')}
      onLogout={() => {
        void logoutSession(onLoggedOut);
      }}
    />
  );
}

/** Shell principal : header, menu latéral et onglets du rôle actif. */
function MainTabs() {
  const { roleNav, refreshShell } = useShell();
  const [roleKnown, setRoleKnown] = useState(false);

  // Le rôle vient d'être enregistré par la connexion : sans cette lecture, l'accueil
  // d'un autre rôle s'ouvrirait un instant et le serveur refuserait ses données.
  useEffect(() => {
    void refreshShell().finally(() => setRoleKnown(true));
  }, [refreshShell]);

  if (!roleKnown) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <>
      <MainDrawer />
      <Tab.Navigator
        screenOptions={{ header: () => <MainHeader /> }}
        tabBar={({ state, navigation }) => (
          <AppTabBar
            tabs={roleNav.tabs}
            active={state.routes[state.index].name}
            onSelect={(key) => navigation.navigate(key as 'Home')}
          />
        )}
      >
        {ALL_TABS.map((tab) => (
          <Tab.Screen
            key={tab.key}
            name={tab.key}
            component={tab.component}
            options={{ title: tab.label }}
          />
        ))}
      </Tab.Navigator>
    </>
  );
}

function stackHeaderOptions(title: string) {
  return {
    title,
    headerStyle: { backgroundColor: colors.bg },
    headerTintColor: colors.ink,
    headerTitleStyle: { fontWeight: '800' as const, fontSize: 18 },
    headerShadowVisible: false,
  };
}

/** Écrans de détail et de saisie ajoutés avec les maquettes. */
const DETAIL_SCREENS: [string, React.ComponentType<any>, string][] = [
  ['TaskDetail', TaskDetailScreen, 'Tâche'],
  ['TaskForm', TaskFormScreen, 'Nouvelle tâche'],
  ['HealthForm', HealthFormScreen, 'Nouvel acte de santé'],
  ['HealthReview', HealthReviewScreen, 'Signalement'],
  ['HealthNotify', HealthNotifyScreen, 'Message de rappel'],
  ['Protocols', ProtocolsScreen, 'Protocoles de vaccination'],
  ['ApprovalDetail', ApprovalDetailScreen, 'Demande d’achat'],
  ['Alerts', AlertsScreen, 'Alertes'],
  ['StockItem', StockItemScreen, 'Fiche article'],
  ['StockMovements', StockMovementsScreen, 'Mouvements de stock'],
  ['InventoryCount', InventoryCountScreen, 'Inventaire'],
  ['Facilities', FacilitiesScreen, 'Installations'],
  ['Breeds', BreedsScreen, 'Espèces et races'],
  ['BatchDetail', BatchDetailScreen, 'Lot'],
  ['InvoiceDetail', InvoiceDetailScreen, 'Facture'],
  ['Payment', PaymentScreen, 'Paiement'],
  ['Transfer', TransferScreen, 'Transfert'],
  ['SalesDetail', SalesDetailScreen, 'Vente'],
  ['QuoteForm', QuoteFormScreen, 'Nouveau devis'],
  ['PartnerDetail', PartnerDetailScreen, 'Fiche partenaire'],
  ['PartnerForm', PartnerFormScreen, 'Nouveau partenaire'],
  ['OwnerReportDetail', OwnerReportDetailScreen, 'Rapport du gérant'],
  ['MissionStep', MissionStepScreen, 'Livraison'],
  ['DeliveryDetail', DeliveryDetailScreen, 'Livraison'],
  ['DeliveryForm', DeliveryFormScreen, 'Nouvelle livraison'],
  ['ReportDetail', ReportDetailScreen, 'Rapport'],
  ['ReportForm', ReportFormScreen, 'Nouveau rapport'],
  ['Expense', ExpenseScreen, 'Nouvelle dépense'],
  ['AnimalForm', AnimalFormScreen, 'Nouvel animal'],
];

/** Écran dont le haut est sombre. */
const DARK_TOP = new Set(['Login']);

export default function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [route, setRoute] = useState('');

  useEffect(() => {
    (async () => {
      await getDb();
      await loadTextScale();
      setAuthed(await restoreSession());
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
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  // Pas d’écran d’accueil : sans session, on arrive sur la connexion.
  const bootRoute = authed ? 'Main' : 'Login';

  return (
    <SafeAreaProvider>
      <ShellProvider onLoggedOut={() => setAuthed(false)}>
        <NavigationContainer
          ref={navigationRef}
          onStateChange={(state) =>
            setRoute(state?.routes[state.index ?? 0]?.name ?? '')
          }
        >
          <StatusBar style={DARK_TOP.has(route || bootRoute) ? 'light' : 'dark'} />
          <KeyboardSafe offset={0}>
          <Stack.Navigator
            initialRouteName={bootRoute}
            screenOptions={{
              contentStyle: { backgroundColor: colors.bg },
              animation: 'fade_from_bottom',
            }}
          >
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
              name="Scan"
              component={ScanScreen}
              options={stackHeaderOptions('Scanner un QR')}
            />
            <Stack.Screen
              name="Voice"
              component={VoiceScreen}
              options={stackHeaderOptions('Saisie vocale')}
            />
            <Stack.Screen
              name="PurchaseDraft"
              component={PurchaseDraftScreen}
              options={stackHeaderOptions('Besoin matériel')}
            />
            <Stack.Screen
              name="Outbox"
              component={OutboxScreen}
              options={stackHeaderOptions('Synchronisation')}
            />
            <Stack.Screen
              name="Reports"
              component={ReportsScreen}
              options={stackHeaderOptions('Rapports')}
            />
            <Stack.Screen
              name="RoleMode"
              component={RoleModeScreen}
              options={stackHeaderOptions('Changer d’espace')}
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
            {DETAIL_SCREENS.map(([name, component, title]) => (
              <Stack.Screen
                key={name}
                name={name}
                component={component}
                options={stackHeaderOptions(title)}
              />
            ))}
          </Stack.Navigator>
          </KeyboardSafe>
        </NavigationContainer>
      </ShellProvider>
    </SafeAreaProvider>
  );
}
