export interface User {
  id: string;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  is_platform_admin: boolean;
  must_change_password?: boolean;
  two_factor_enabled?: boolean;
  two_factor_channel?: 'SMS' | 'WHATSAPP';
  two_factor_suggested?: boolean;
}

export interface TokenResponse {
  access: string;
  refresh: string;
}

/** Réponse de connexion quand la double authentification est active. */
export interface TwoFactorChallenge {
  two_factor_required?: true;
  challenge: string;
  channel: 'SMS' | 'WHATSAPP';
  phone_hint: string;
  sent: boolean;
  expires_in: number;
}

export interface FarmSettings {
  currency: string;
  language: string;
  country: string;
  timezone: string;
  date_format: string;
  payment_methods: string[];
  invoice_numbering_auto: boolean;
  quote_numbering_auto: boolean;
  eggs_per_tray: number;
}

export interface Farm {
  id: string;
  name: string;
  slug: string;
  code?: string;
  city: string;
  region: string;
  status: string;
  has_lifetime_license: boolean;
  exploitation_type?: string;
  description?: string;
  settings?: FarmSettings;
  address?: string;
  commune?: string;
  locality?: string;
  phone?: string;
  email?: string;
  owner_full_name?: string;
  owner_phone?: string;
}

export interface FarmOnboardPayload {
  general: Record<string, unknown>;
  owner: Record<string, unknown>;
  location: Record<string, unknown>;
  characteristics?: Record<string, unknown>;
  staff: Record<string, unknown>;
  regional?: Record<string, unknown>;
}

export interface FarmOnboardResponse {
  access: string;
  refresh: string;
  user: User;
  farm: Farm;
  membership: FarmMembership;
}

export interface FarmMembership {
  id: string;
  farm: Farm;
  role_code: string;
  role_name: string;
  role_codes?: string[];
  roles?: FarmRole[];
  can_approve_financial: boolean;
  is_active: boolean;
  is_default: boolean;
  permissions?: string[];
  user_id?: string;
  username?: string;
  user_label?: string;
}

export interface ConsolidationFarmRow {
  farm_id: string;
  farm_name: string;
  farm_slug: string;
  farm_status: string;
  city: string;
  region: string;
  animals_total: number;
  poultry_total: number;
  animals_sick: number;
  treasury_xof: string;
  receivable_xof: string;
  payable_xof: string;
  low_stock_count: number;
  overdue_tasks: number;
  members_count?: number;
  plan_label?: string;
  month_in_xof?: string;
  month_out_xof?: string;
  month_result_xof?: string;
  is_default?: boolean;
  membership_id?: string;
}

export interface OwnerConsolidation {
  generated_at: string;
  farms: ConsolidationFarmRow[];
  totals: {
    farms_count: number;
    animals_total: number;
    poultry_total: number;
    animals_sick: number;
    treasury_xof: string;
    receivable_xof: string;
    payable_xof: string;
    low_stock_count: number;
    overdue_tasks: number;
    members_count?: number;
    month_result_xof?: string;
  };
}

export interface FarmRole {
  code: string;
  name: string;
  can_approve_financial: boolean;
  /** Faux si l'utilisateur connecté n'a pas le droit de donner ce rôle. */
  assignable?: boolean;
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Animal {
  id: string;
  internal_id: string;
  tag_number: string;
  name: string;
  species: string;
  species_name: string;
  breed: string | null;
  breed_name?: string | null;
  status: string;
  sex: string;
  birth_date: string | null;
  estimated_age_months: number | null;
  origin: string;
  acquisition_date: string | null;
  acquisition_price: string | null;
  initial_weight_kg: string | null;
  current_weight_kg: string | null;
  batch: string | null;
  enclosure_label: string;
  observations: string;
  is_archived: boolean;
}

export interface WeightRecord {
  id: string;
  animal: string;
  recorded_at: string;
  weight_kg: string;
  notes: string;
}

export interface AnimalMovement {
  id: string;
  movement_type: string;
  animal: string | null;
  batch: string | null;
  quantity: string;
  origin: string;
  destination: string;
  moved_at: string;
  reason: string;
  comment: string;
}

export interface HealthRecord {
  id: string;
  record_type: string;
  validation_status?: string;
  animal: string | null;
  animal_label?: string | null;
  batch: string | null;
  batch_label?: string | null;
  recorded_at: string;
  diagnosis: string;
  symptoms?: string;
  medication: string;
  cost_xof: string | null;
  next_action_at: string | null;
  protocol?: string | null;
  protocol_name?: string | null;
  observations: string;
  reported_by?: string | null;
  validated_by?: string | null;
  validated_at?: string | null;
}

export interface HealthReminder {
  id: string;
  record_type?: string;
  animal?: string | null;
  animal_label?: string | null;
  next_action_at: string | null;
  diagnosis?: string;
  medication?: string;
  observations?: string;
  protocol?: string | null;
  protocol_name?: string | null;
}

export interface VaccinationProtocol {
  id: string;
  species: string;
  species_name?: string;
  name: string;
  interval_days: number;
  first_due_days?: number | null;
  applies_to: 'ANIMAL' | 'BATCH' | 'BOTH' | string;
  is_active: boolean;
  notes?: string;
}

export interface HealthCalendarItem {
  due_date: string;
  source: 'RECORD' | 'PROTOCOL' | string;
  label: string;
  overdue: boolean;
  protocol_id?: string | null;
  protocol_name?: string | null;
  animal_id?: string | null;
  animal_label?: string | null;
  batch_id?: string | null;
  batch_label?: string | null;
  record_id?: string | null;
  record_type?: string | null;
}

export interface HealthNotifyLog {
  id: string;
  channel: 'WHATSAPP' | 'SMS' | string;
  status: string;
  target_phone: string;
  message: string;
  whatsapp_url: string;
  related_record?: string | null;
  due_date?: string | null;
  label?: string;
  created_at?: string;
}

export interface InventoryItem {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  quantity_on_hand: string;
  alert_threshold: string;
  indicative_purchase_price: string | null;
  location: string;
  is_low_stock: boolean;
  is_active: boolean;
  /** Sorties moyennes par jour sur 30 jours (listes seulement). */
  avg_daily_out?: string | null;
  days_left?: number | null;
  suggested_qty?: number;
  usual_supplier_name?: string;
}

export interface StockMovement {
  id: string;
  item: string;
  item_code: string;
  item_name: string;
  movement_type: string;
  quantity: string;
  quantity_delta: string;
  quantity_after: string;
  unit_cost_xof: string | null;
  reference: string;
  reason: string;
  notes: string;
  moved_at: string;
}

export interface PurchaseRequestItem {
  id: string;
  description: string;
  quantity: string;
  unit: string;
  unit_price_xof: string;
  line_total_xof: string;
}

export interface PurchaseRequest {
  id: string;
  number: string;
  status: string;
  category: string;
  total_estimated_xof: string;
  notes: string;
  supplier: string | null;
  rejection_reason?: string;
  items?: PurchaseRequestItem[];
  supplier_name?: string | null;
  requested_by_name?: string | null;
  approved_at?: string | null;
  created_at?: string;
}

export interface PurchaseOrderItem {
  id: string;
  description: string;
  quantity_ordered: string;
  quantity_received: string;
  unit: string;
  unit_price_xof: string;
  line_total_xof: string;
}

export interface PurchaseOrder {
  id: string;
  number: string;
  purchase_request: string | null;
  supplier: string;
  supplier_name?: string | null;
  status: string;
  ordered_at: string;
  total_xof: string;
  notes: string;
  items: PurchaseOrderItem[];
}

export interface GoodsReceipt {
  id: string;
  number: string;
  purchase_order: string;
  status: string;
  received_at: string;
  notes: string;
}

export interface Partner {
  id: string;
  name: string;
  partner_type: string;
  phone: string;
  city: string;
  email?: string;
  address?: string;
  is_active?: boolean;
  receivable_xof?: string | null;
  payable_xof?: string | null;
  /** Présents si l'utilisateur a accès à la finance. */
}

export interface PartnerBalance {
  partner_id: string;
  receivable_xof: string;
  payable_xof: string;
  customer_invoiced_xof: string;
  customer_paid_xof: string;
  supplier_invoiced_xof: string;
  supplier_paid_xof: string;
}

export interface TreasuryTransaction {
  id: string;
  account: string;
  tx_type: string;
  amount_xof: string;
  balance_after_xof: string;
  category: string;
  reference: string;
  notes: string;
  occurred_at: string;
}

export interface Invoice {
  id: string;
  number: string;
  invoice_type: string;
  status: string;
  total_xof: string;
  amount_paid_xof: string;
  balance_due_xof: string;
  partner: string;
  purchase_order?: string | null;
  sales_order?: string | null;
  payment_authorized_at?: string | null;
  partner_name?: string;
  partner_phone?: string;
  days_overdue?: number;
  issued_at?: string | null;
  due_at?: string | null;
}

export interface CatalogEntry {
  id: string;
  code: string;
  name: string;
  product_type: string;
  unit: string;
  sale_price_xof: string;
  /** Stock vendable ; null si le produit ne suit pas de stock. */
  available: string | null;
  species_name: string;
}

export interface SalesCatalog {
  products: CatalogEntry[];
  batches: {
    id: string;
    code: string;
    name: string;
    species_name: string;
    current_count: number;
  }[];
}

export interface QuickSaleResult {
  order: { id: string; number: string; total_xof: string };
  delivery_number: string;
  invoice: Invoice;
}

export interface Payment {
  id: string;
  reference: string;
  direction: string;
  method: string;
  status: string;
  amount_xof: string;
  paid_at: string;
  notes?: string;
}

export interface CatalogProduct {
  id: string;
  code: string;
  name: string;
  product_type: string;
  unit: string;
  sale_price_xof: string;
  track_stock: boolean;
  inventory_item: string | null;
  is_active: boolean;
}

export interface EggCollection {
  id: string;
  collected_at: string;
  batch: string;
  batch_code: string;
  batch_name: string;
  batch_headcount: number;
  building: string | null;
  building_name?: string | null;
  unit_mode: 'EGG' | 'TRAY' | string;
  trays_count: number | null;
  quantity: number;
  broken: number;
  grades: Record<string, number>;
  net_quantity: number;
  lay_rate_percent?: number | null;
  notes: string;
  created_at: string;
  created_by_username?: string | null;
}

export interface EggTodaySummary {
  date: string;
  collections_count: number;
  eggs_gross: number;
  eggs_broken: number;
  eggs_net: number;
  lay_rate_percent_avg?: number | null;
  deaths_count?: number;
  feed_consumed?: string;
  feed_cost_xof?: string;
  cost_per_egg_xof?: string | null;
  stock_on_hand: string;
  product_id: string;
  inventory_item_id: string;
  eggs_per_tray?: number;
}

/** Lot de volailles vu avec sa ponte : `GET /eggs/flocks/`. */
export interface Flock {
  id: string;
  code: string;
  name: string;
  formed_at: string;
  age_weeks: number;
  initial_count: number;
  current_count: number;
  deaths: number;
  eggs_today: number;
  collected_today: boolean;
  eggs_net: number;
  eggs_broken: number;
  trays: number;
  lay_rate_pct: number | null;
}

/** Type d'enclos pour les volailles : jeunes, pondeuses, chair, ou ajouté par la ferme. */
export interface PoultryType {
  id: string;
  name: string;
  lays_eggs: boolean;
}

export interface FlockBuilding {
  type_id: string | null;
  type_name: string;
  lays_eggs: boolean;
  id: string;
  code: string;
  name: string;
  capacity: number | null;
  heads: number;
  batches: Flock[];
}

export interface FlocksOverview {
  days: number;
  eggs_per_tray: number;
  heads: number;
  deaths: number;
  types: (PoultryType & { heads: number; buildings: number })[];
  buildings: FlockBuilding[];
  unplaced: Flock[];
}

export interface EggKpi {
  from: string;
  to: string;
  batch_id: string | null;
  eggs_per_tray: number;
  collections_count: number;
  eggs_gross: number;
  eggs_broken: number;
  eggs_net: number;
  trays_equivalent: number | null;
  lay_rate_percent_avg: number | null;
  active_poultry_headcount: number;
  deaths_count: number;
  feed_consumed: string;
  feed_cost_xof?: string;
  cost_per_egg_xof?: string | null;
  stock_on_hand: string;
  product_id: string;
  inventory_item_id: string;
}

export type MilkSession = 'MORNING' | 'EVENING';

export interface MilkCollection {
  id: string;
  collected_at: string;
  session: MilkSession;
  species: string;
  species_code: string;
  species_name: string;
  animal: string | null;
  animal_label: string | null;
  batch: string | null;
  batch_code: string | null;
  animals_milked: number | null;
  quantity_l: string;
  home_use_l: string;
  lost_l: string;
  net_l: string;
  notes: string;
  created_by_username?: string | null;
  created_at: string;
}

export interface MilkKpi {
  from: string;
  to: string;
  liters: string;
  home_l: string;
  lost_l: string;
  net_l: string;
  milkings_count: number;
  liters_per_day: string;
  liters_per_animal: string | null;
  daily: Array<{ date: string; liters: string }>;
  by_session: Array<{ session: MilkSession; liters: string }>;
  by_species: Array<{ code: string; name: string; liters: string }>;
  top_animals: Array<{
    animal_id: string;
    internal_id: string;
    name: string;
    liters: string;
    days: number;
    liters_per_day: string;
  }>;
  stock_on_hand: string;
  price_xof: string;
  value_xof: string;
  product_id: string;
  inventory_item_id: string;
}

export interface FeedConsumption {
  id: string;
  consumed_at: string;
  batch: string;
  batch_code: string;
  batch_name: string;
  item: string;
  item_code: string;
  item_name: string;
  item_unit: string;
  quantity: string;
  unit_cost_xof?: string | null;
  total_cost_xof?: string | null;
  notes: string;
  created_at: string;
}

export interface FacilityBuilding {
  id: string;
  code: string;
  name: string;
  building_type: string;
  poultry_type?: string | null;
  poultry_type_name?: string | null;
  capacity?: number | null;
  is_active?: boolean;
}

export interface SalesQuoteItem {
  id: string;
  product?: string | null;
  description: string;
  quantity: string;
  unit: string;
  unit_price_xof: string;
  line_total_xof: string;
}

export interface SalesQuote {
  id: string;
  number: string;
  customer: string;
  customer_name?: string;
  status: string;
  quoted_at: string;
  total_xof: string;
  notes: string;
  items: SalesQuoteItem[];
}

export interface SalesOrderItem {
  id: string;
  description: string;
  quantity_ordered: string;
  quantity_delivered: string;
  unit: string;
  unit_price_xof: string;
  line_total_xof: string;
}

export interface SalesOrder {
  id: string;
  number: string;
  quote: string | null;
  customer: string;
  customer_name?: string;
  is_invoiced?: boolean;
  status: string;
  ordered_at: string;
  total_xof: string;
  items: SalesOrderItem[];
}

export interface DeliveryNote {
  id: string;
  number: string;
  sales_order: string;
  order_number?: string;
  customer_name?: string;
  status: string;
  delivered_at: string;
  notes: string;
}

export interface CashAccount {
  id: string;
  code: string;
  name: string;
  account_type: string;
  balance_xof: string;
}

export interface Employee {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  job_title: string;
  status: string;
  phone: string;
  address?: string;
  hire_date?: string | null;
  remuneration_xof?: string | null;
  open_advances_xof?: string | null;
  observations?: string;
  documents_note?: string;
  /** User id linked to this fiche (may be null). */
  user?: string | null;
  role?: string | null;
  /** Rôles cumulables (codes système ferme). */
  role_codes?: string[];
  role_names?: string[];
  reports_to?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'HALF' | 'LEAVE';

export interface AttendanceRecord {
  id: string;
  employee: string;
  employee_name?: string;
  date: string;
  status: AttendanceStatus | string;
  notes?: string;
  recorded_by?: string | null;
}

export interface PayrollDisbursement {
  id: string;
  employee: string;
  employee_name?: string;
  kind: 'ADVANCE' | 'SALARY' | string;
  gross_xof: string;
  advances_deducted_xof: string;
  net_xof: string;
  period_start?: string | null;
  period_end?: string | null;
  cash_account: string;
  cash_account_name?: string;
  paid_at: string;
  notes?: string;
  status: string;
  settled_by?: string | null;
  settled_at?: string | null;
}

export interface AnimalBatch {
  id: string;
  code: string;
  name: string;
  species: string;
  species_name: string;
  species_code?: string;
  building?: string | null;
  building_name?: string | null;
  formed_at: string;
  initial_count: number;
  current_count: number;
  origin: string;
  enclosure_label: string;
  observations: string;
  status: string;
}

export interface BatchEvent {
  id: string;
  batch: string;
  event_type: string;
  quantity: number;
  event_date: string;
  reason: string;
  notes: string;
}

export interface TraceEvent {
  date: string;
  kind: string;
  title: string;
  detail: string;
  ref?: string;
}

export interface TraceDossier {
  subject_type: 'ANIMAL' | 'BATCH' | string;
  animal_id?: string | null;
  batch_id?: string | null;
  label: string;
  origin?: string;
  species?: string;
  status?: string;
  events: TraceEvent[];
  internal_id?: string;
  tag_number?: string;
  code?: string;
  name?: string;
  birth_date?: string | null;
  formed_at?: string | null;
}

export interface TraceLookupResult {
  animals: Array<{
    id: string;
    label: string;
    internal_id: string;
    species: string;
    origin: string;
    status: string;
  }>;
  batches: Array<{
    id: string;
    label: string;
    code: string;
    species: string;
    origin: string;
    status: string;
  }>;
}

export interface TraceCertificate {
  id: string;
  number: string;
  animal?: string | null;
  animal_label?: string | null;
  batch?: string | null;
  batch_label?: string | null;
  subject_label?: string | null;
  customer?: string | null;
  customer_name?: string | null;
  sales_order?: string | null;
  sales_order_number?: string | null;
  issued_at: string;
  notes?: string;
  snapshot?: TraceDossier | Record<string, unknown>;
}

export interface FarmBackup {
  id: string;
  label: string;
  animals_count: number;
  partners_count: number;
  inventory_count: number;
  created_at: string;
  restored_at?: string | null;
  restore_report?: Record<string, number>;
}

export interface SupportTicket {
  id: string;
  subject: string;
  body: string;
  category: string;
  status: string;
  created_by_label?: string | null;
  reply?: string;
  replied_at?: string | null;
  created_at: string;
}

export interface InAppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  read_at?: string | null;
  created_at: string;
}

export interface FarmTask {
  id: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  due_at: string | null;
  assigned_employee: string | null;
  assigned_employee_name: string | null;
  assigned_user?: string | null;
  animal: string | null;
  completed_at: string | null;
}

export interface OwnerPeriodicReport {
  id: string;
  title: string;
  period_start: string;
  period_end: string;
  status: 'DRAFT' | 'SUBMITTED' | string;
  snapshot: Record<string, unknown>;
  difficulties: string;
  recommendations: string;
  created_by?: string | null;
  author_label?: string | null;
  submitted_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AuditLogEntry {
  id: string;
  user?: string | null;
  username?: string | null;
  farm?: string;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value?: unknown;
  new_value?: unknown;
  metadata?: unknown;
  created_at: string;
}


/* ---- Indicateurs d'élevage et prévisions ---- */

export interface KpiAlert {
  code: string;
  level: 'warning' | 'critical';
  scope: string;
  value: number | null;
  reference: number;
  message: string;
}

export interface BatchKpi {
  batch_id: string;
  code: string;
  name: string;
  species: string;
  headcount: number;
  is_layer: boolean;
  eggs: number;
  eggs_net: number;
  deaths: number;
  feed_kg: number | null;
  feed_cost_xof?: number;
  health_cost_xof?: number;
  laying_rate_pct: number | null;
  broken_pct: number | null;
  feed_g_per_bird_day: number | null;
  feed_conversion_egg: number | null;
  mortality_pct_month: number | null;
  cost_per_egg_xof?: number | null;
  cost_per_tray_xof?: number | null;
}

export interface KpiReference {
  label: string;
  unit: string;
  min?: number;
  max?: number;
}

export interface BreedingKpis {
  period: { from: string; to: string; days: number };
  summary: {
    laying_rate_pct: number | null;
    mortality_pct_month: number | null;
    feed_conversion_egg: number | null;
    cost_per_egg_xof?: number | null;
    cost_per_tray_xof?: number | null;
    eggs: number;
    eggs_net: number;
    deaths: number;
    headcount: number;
    broken_pct: number | null;
    average_daily_gain_g: number | null;
    weighed_animals: number;
  };
  batches: BatchKpi[];
  daily: Array<{ date: string; eggs: number; laying_rate_pct: number | null }>;
  alerts: KpiAlert[];
  references: Record<string, KpiReference>;
}

export interface FeedForecast {
  item_id: string;
  code: string;
  name: string;
  unit: string;
  on_hand: number;
  daily_use: number;
  days_left: number | null;
  runs_out_on: string | null;
  reorder_qty_30d: number;
}

export interface Forecasts {
  as_of: string;
  feed?: FeedForecast[];
  cash?: {
    balance_xof: number;
    receivable_due_xof: number;
    receivable_overdue_xof: number;
    payable_due_xof: number;
    payable_overdue_xof: number;
    recent_inflow_xof: number;
    recent_outflow_xof: number;
    trend_xof: number;
    projected_xof: number;
    low_point_xof: number;
    horizon_days: number;
  };
  alerts: KpiAlert[];
}

/* ---- Messages WhatsApp / SMS ---- */

export interface SendInvoiceResult {
  sent: boolean;
  error?: string;
  whatsapp_url: string;
  message: string;
}

export interface ReminderRow {
  invoice_id: string;
  number: string;
  partner: string;
  phone: string;
  due_at: string | null;
  remaining_xof: number;
  recently_reminded: boolean;
  whatsapp_url: string;
}

export interface VaccineAlerts {
  live: boolean;
  items: HealthCalendarItem[];
  message: string;
  recipients: Array<{ phone: string; whatsapp_url: string }>;
}

/* ---- Paiement Mobile Money en ligne ---- */

export type MobileMoneyProvider = 'ORANGE_MONEY' | 'WAVE' | 'MOOV_MONEY';

export interface PaymentIntent {
  id: string;
  invoice: string;
  invoice_number: string;
  provider: MobileMoneyProvider;
  provider_label: string;
  backend: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED';
  status_label: string;
  amount_xof: string;
  phone: string;
  provider_reference: string;
  checkout_url: string;
  failure_reason: string;
  payment: string | null;
  expires_at: string;
  completed_at: string | null;
  created_at: string;
  whatsapp_url?: string;
  sandbox?: boolean;
}
