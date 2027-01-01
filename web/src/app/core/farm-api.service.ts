import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../environments/environment';
import {
  Animal,
  AnimalBatch,
  AnimalMovement,
  AttendanceRecord,
  AuditLogEntry,
  BatchEvent,
  CashAccount,
  CatalogProduct,
  EggCollection,
  EggKpi,
  FlocksOverview,
  PoultryType,
  EggTodaySummary,
  MilkCollection,
  MilkKpi,
  FacilityBuilding,
  FeedConsumption,
  Employee,
  Farm,
  FarmBackup,
  FarmMembership,
  FarmRole,
  FarmSettings,
  InAppNotification,
  FarmTask,
  GoodsReceipt,
  HealthCalendarItem,
  HealthNotifyLog,
  HealthRecord,
  HealthReminder,
  VaccinationProtocol,
  InventoryItem,
  Invoice,
  PayrollDisbursement,
  OwnerConsolidation,
  OwnerPeriodicReport,
  Paginated,
  DeliveryNote,
  Partner,
  PartnerBalance,
  Payment,
  QuickSaleResult,
  SalesCatalog,
  PurchaseOrder,
  PurchaseRequest,
  SalesOrder,
  SalesQuote,
  StockMovement,
  SupportTicket,
  TraceCertificate,
  TraceDossier,
  TraceLookupResult,
  TreasuryTransaction,
  WeightRecord,
  BreedingKpis,
  Forecasts,
  PaymentIntent,
  MobileMoneyProvider,
  ReminderRow,
  SendInvoiceResult,
  VaccineAlerts,
} from './models';

@Injectable({ providedIn: 'root' })
export class FarmApiService {
  private readonly api = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  private pageParams(search = '') {
    let params = new HttpParams();
    if (search) {
      params = params.set('search', search);
    }
    return params;
  }

  /** Liste entière (500 lignes au plus) pour les menus déroulants et tableaux de bord. */
  private all<T>(url: string, options: { params?: HttpParams } = {}) {
    const params = options.params ?? new HttpParams();
    return this.http.get<Paginated<T>>(url, {
      params: params.has('page_size') ? params : params.set('page_size', 500),
    });
  }

  /** Liste paginée avec recherche et filtres, pour ListStore et les listes de choix. */
  list<T>(path: string, query: Record<string, string | number> = {}) {
    return this.http.get<Paginated<T>>(`${this.api}/${path}/`, { params: query });
  }

  // Livestock
  listAnimals(search = '') {
    return this.all<Animal>(`${this.api}/animals/`, {
      params: this.pageParams(search),
    });
  }

  getAnimal(id: string) {
    return this.http.get<Animal>(`${this.api}/animals/${id}/`);
  }

  createAnimal(payload: Record<string, unknown>) {
    return this.http.post<Animal>(`${this.api}/animals/`, payload);
  }

  updateAnimal(id: string, payload: Record<string, unknown>) {
    return this.http.patch<Animal>(`${this.api}/animals/${id}/`, payload);
  }

  archiveAnimal(id: string) {
    return this.http.post<Animal>(`${this.api}/animals/${id}/archive/`, {});
  }

  listWeights(animalId: string) {
    return this.all<WeightRecord>(`${this.api}/animals/weights/`, {
      params: new HttpParams().set('animal', animalId),
    });
  }

  createWeight(payload: {
    animal: string;
    weight_kg: string;
    recorded_at: string;
    notes?: string;
  }) {
    return this.http.post<WeightRecord>(`${this.api}/animals/weights/`, payload);
  }

  listMovements(animalId: string) {
    return this.all<AnimalMovement>(`${this.api}/movements/`, {
      params: new HttpParams().set('animal', animalId),
    });
  }

  createMovement(payload: Record<string, unknown>) {
    return this.http.post<AnimalMovement>(`${this.api}/movements/`, payload);
  }

  listHealthRecords(animalId = '') {
    let params = new HttpParams();
    if (animalId) {
      params = params.set('animal', animalId);
    }
    return this.all<HealthRecord>(`${this.api}/health/`, {
      params,
    });
  }

  createHealthRecord(payload: Record<string, unknown>) {
    return this.http.post<HealthRecord>(`${this.api}/health/`, payload);
  }

  validateHealthRecord(id: string, note = '') {
    return this.http.post<HealthRecord>(`${this.api}/health/${id}/validate/`, {
      note,
    });
  }

  rejectHealthRecord(id: string, note = '') {
    return this.http.post<HealthRecord>(`${this.api}/health/${id}/reject/`, {
      note,
    });
  }

  listSpecies() {
    return this.http.get<Array<{ id: string; code: string; name: string }>>(
      `${this.api}/species/`
    );
  }

  seedSpecies() {
    return this.http.post(`${this.api}/species/seed/`, {});
  }

  listBatches() {
    return this.all<AnimalBatch>(`${this.api}/batches/`);
  }

  createBatch(payload: Record<string, unknown>) {
    return this.http.post<AnimalBatch>(`${this.api}/batches/`, payload);
  }

  updateBatch(id: string, payload: Record<string, unknown>) {
    return this.http.patch<AnimalBatch>(`${this.api}/batches/${id}/`, payload);
  }

  closeBatch(id: string, reason = '') {
    return this.http.post<AnimalBatch>(`${this.api}/batches/${id}/close/`, {
      reason,
    });
  }

  listBatchEvents(batchId = '') {
    let params = new HttpParams();
    if (batchId) {
      params = params.set('batch', batchId);
    }
    return this.all<BatchEvent>(`${this.api}/batches/events/`, {
      params,
    });
  }

  createBatchEvent(payload: Record<string, unknown>) {
    return this.http.post<BatchEvent>(
      `${this.api}/batches/events/create/`,
      payload
    );
  }

  // Eggs
  listEggCollections(collectedAt = '') {
    let params = new HttpParams();
    if (collectedAt) {
      params = params.set('collected_at', collectedAt);
    }
    return this.all<EggCollection>(
      `${this.api}/eggs/collections/`,
      { params }
    );
  }

  createEggCollection(payload: Record<string, unknown>) {
    return this.http.post<EggCollection>(
      `${this.api}/eggs/collections/`,
      payload
    );
  }

  eggTodaySummary() {
    return this.http.get<EggTodaySummary>(`${this.api}/eggs/summary/today/`);
  }

  /** Poules et œufs : chaque bâtiment avec ses lots, leur effectif et leur ponte. */
  flocks(days: 7 | 30) {
    return this.http.get<FlocksOverview>(`${this.api}/eggs/flocks/`, { params: { days } });
  }

  eggKpi(params?: { from?: string; to?: string; batch?: string }) {
    let httpParams = new HttpParams();
    if (params?.from) httpParams = httpParams.set('from', params.from);
    if (params?.to) httpParams = httpParams.set('to', params.to);
    if (params?.batch) httpParams = httpParams.set('batch', params.batch);
    return this.http.get<EggKpi>(`${this.api}/eggs/kpi/`, {
      params: httpParams,
    });
  }

  // Lait
  listMilkCollections() {
    return this.all<MilkCollection>(`${this.api}/milk/collections/`);
  }

  createMilkCollection(payload: Record<string, unknown>) {
    return this.http.post<MilkCollection>(`${this.api}/milk/collections/`, payload);
  }

  setMilkPrice(price: number) {
    return this.http.post<{ price_xof: string }>(`${this.api}/milk/price/`, { price_xof: price });
  }

  milkKpi(params?: { from?: string; to?: string }) {
    let httpParams = new HttpParams();
    if (params?.from) httpParams = httpParams.set('from', params.from);
    if (params?.to) httpParams = httpParams.set('to', params.to);
    return this.http.get<MilkKpi>(`${this.api}/milk/kpi/`, { params: httpParams });
  }

  listFeedConsumptions() {
    return this.all<FeedConsumption>(
      `${this.api}/eggs/feed-consumptions/`
    );
  }

  createFeedConsumption(payload: Record<string, unknown>) {
    return this.http.post<FeedConsumption>(
      `${this.api}/eggs/feed-consumptions/`,
      payload
    );
  }

  createBuilding(payload: Record<string, unknown>) {
    return this.http.post<FacilityBuilding>(`${this.api}/facilities/buildings/`, payload);
  }

  updateBuilding(id: string, payload: Record<string, unknown>) {
    return this.http.patch<FacilityBuilding>(`${this.api}/facilities/buildings/${id}/`, payload);
  }

  savePoultryType(payload: Partial<PoultryType>, id = '') {
    const url = `${this.api}/facilities/poultry-types/`;
    return id
      ? this.http.patch<PoultryType>(`${url}${id}/`, payload)
      : this.http.post<PoultryType>(url, payload);
  }

  deletePoultryType(id: string) {
    return this.http.delete<void>(`${this.api}/facilities/poultry-types/${id}/`);
  }

  listBuildings(buildingType = '') {
    let params = new HttpParams();
    if (buildingType) {
      params = params.set('building_type', buildingType);
    }
    return this.all<FacilityBuilding>(
      `${this.api}/facilities/buildings/`,
      { params }
    );
  }

  listProducts() {
    return this.all<CatalogProduct>(
      `${this.api}/catalog/products/`
    );
  }

  // Inventory
  listInventory(search = '') {
    return this.all<InventoryItem>(`${this.api}/inventory/items/`, {
      params: this.pageParams(search),
    });
  }

  lowStock() {
    return this.all<InventoryItem>(`${this.api}/inventory/low-stock/`);
  }

  createInventoryItem(payload: Record<string, unknown>) {
    return this.http.post<InventoryItem>(`${this.api}/inventory/items/`, payload);
  }

  createStockMovement(payload: Record<string, unknown>) {
    return this.http.post<StockMovement>(
      `${this.api}/inventory/movements/create/`,
      payload
    );
  }

  listStockMovements(itemId = '') {
    let params = new HttpParams();
    if (itemId) {
      params = params.set('item', itemId);
    }
    return this.all<StockMovement>(
      `${this.api}/inventory/movements/`,
      { params }
    );
  }

  physicalInventory(payload: {
    item: string;
    counted_quantity: string | number;
    notes?: string;
    reference?: string;
  }) {
    return this.http.post<StockMovement>(
      `${this.api}/inventory/physical-inventory/`,
      payload
    );
  }

  // Partners / commercial
  listPartners(search = '') {
    return this.all<Partner>(`${this.api}/partners/`, {
      params: this.pageParams(search),
    });
  }

  createPartner(payload: Record<string, unknown>) {
    return this.http.post<Partner>(`${this.api}/partners/`, payload);
  }

  getPartner(id: string) {
    return this.http.get<Partner>(`${this.api}/partners/${id}/`);
  }

  partnerBalance(partnerId: string) {
    return this.http.get<PartnerBalance>(
      `${this.api}/payments/partners/${partnerId}/balance/`
    );
  }

  listPurchaseRequests() {
    return this.all<PurchaseRequest>(`${this.api}/purchasing/requests/`);
  }

  createPurchaseRequest(payload: Record<string, unknown>) {
    return this.http.post<PurchaseRequest>(`${this.api}/purchasing/requests/`, payload);
  }

  submitPurchaseRequest(id: string) {
    return this.http.post<PurchaseRequest>(
      `${this.api}/purchasing/requests/${id}/submit/`,
      {}
    );
  }

  approvePurchaseRequest(id: string) {
    return this.http.post<PurchaseRequest>(
      `${this.api}/purchasing/requests/${id}/approve/`,
      {}
    );
  }

  rejectPurchaseRequest(id: string, reason: string) {
    return this.http.post<PurchaseRequest>(
      `${this.api}/purchasing/requests/${id}/reject/`,
      { reason }
    );
  }

  createOrderFromRequest(id: string) {
    return this.http.post<PurchaseOrder>(
      `${this.api}/purchasing/requests/${id}/create-order/`,
      {}
    );
  }

  listPurchaseOrders(purchaseRequestId = '') {
    let params = this.pageParams();
    if (purchaseRequestId) {
      params = params.set('purchase_request', purchaseRequestId);
    }
    return this.all<PurchaseOrder>(`${this.api}/purchasing/orders/`, {
      params,
    });
  }

  receivePurchaseOrder(id: string) {
    return this.http.post<GoodsReceipt>(
      `${this.api}/purchasing/orders/${id}/receive/`,
      { auto_validate: true }
    );
  }

  createInvoiceFromOrder(id: string, taxXof = '0') {
    return this.http.post<Invoice>(
      `${this.api}/purchasing/orders/${id}/create-invoice/`,
      { tax_xof: taxXof }
    );
  }

  listSalesQuotes() {
    return this.all<SalesQuote>(`${this.api}/sales/quotes/`);
  }

  createSalesQuote(payload: Record<string, unknown>) {
    return this.http.post<SalesQuote>(`${this.api}/sales/quotes/`, payload);
  }

  listSalesOrders() {
    return this.all<SalesOrder>(`${this.api}/sales/orders/`);
  }

  createSalesOrderFromQuote(customerId: string, quoteId: string) {
    return this.http.post<SalesOrder>(`${this.api}/sales/orders/`, {
      customer: customerId,
      quote: quoteId,
      ordered_at: new Date().toISOString().slice(0, 10),
    });
  }

  deliverSalesOrder(id: string) {
    return this.http.post<DeliveryNote>(
      `${this.api}/sales/orders/${id}/deliver/`,
      { auto_confirm: true }
    );
  }

  createInvoiceFromSalesOrder(id: string, taxXof = '0') {
    return this.http.post<Invoice>(
      `${this.api}/sales/orders/${id}/create-invoice/`,
      { tax_xof: taxXof }
    );
  }

  listDeliveries(salesOrderId = '') {
    let params = new HttpParams();
    if (salesOrderId) {
      params = params.set('sales_order', salesOrderId);
    }
    return this.all<DeliveryNote>(`${this.api}/deliveries/`, {
      params,
    });
  }

  listInvoices() {
    return this.all<Invoice>(`${this.api}/invoices/`);
  }

  /** Factures ouvertes (émises ou partielles), filtrées au besoin. */
  openInvoices(query: Record<string, string> = {}) {
    return this.all<Invoice>(`${this.api}/invoices/`, {
      params: new HttpParams({ fromObject: { open: '1', ...query } }),
    });
  }

  /** Encaissement ou paiement réparti sur une ou plusieurs factures. */
  recordPayment(payload: Record<string, unknown>) {
    return this.http.post<Payment>(`${this.api}/payments/create/`, payload);
  }

  salesCatalog() {
    return this.http.get<SalesCatalog>(`${this.api}/sales/catalog/`);
  }

  quickSale(payload: Record<string, unknown>) {
    return this.http.post<QuickSaleResult>(`${this.api}/sales/quick-sale/`, payload);
  }

  authorizeInvoicePayment(id: string) {
    return this.http.post<Invoice>(
      `${this.api}/payments/invoices/${id}/authorize/`,
      {}
    );
  }

  payInvoice(
    id: string,
    payload: {
      amount_xof: string;
      method: string;
      cash_account_id?: string;
      notes?: string;
      mm_operator?: string;
      mm_transaction_ref?: string;
    }
  ) {
    return this.http.post<Payment>(
      `${this.api}/payments/invoices/${id}/pay/`,
      {
        ...payload,
        paid_at: new Date().toISOString(),
      }
    );
  }

  listPayments() {
    return this.all<Payment>(`${this.api}/payments/`);
  }

  listCashAccounts() {
    return this.all<CashAccount>(`${this.api}/treasury/accounts/`);
  }

  createCashAccount(payload: Record<string, unknown>) {
    return this.http.post<CashAccount>(`${this.api}/treasury/accounts/`, payload);
  }

  listTreasuryTransactions(accountId = '') {
    let params = new HttpParams();
    if (accountId) {
      params = params.set('account', accountId);
    }
    return this.all<TreasuryTransaction>(
      `${this.api}/treasury/transactions/`,
      { params }
    );
  }

  createTreasuryMovement(payload: {
    account_id: string;
    tx_type: string;
    amount_xof: string;
    category?: string;
    reference?: string;
    notes?: string;
  }) {
    return this.http.post<TreasuryTransaction>(
      `${this.api}/treasury/movements/`,
      payload
    );
  }

  transferTreasury(payload: {
    from_account_id: string;
    to_account_id: string;
    amount_xof: string;
    notes?: string;
  }) {
    return this.http.post<{ out: TreasuryTransaction; in: TreasuryTransaction }>(
      `${this.api}/treasury/transfer/`,
      payload
    );
  }

  listTasks(status = '', assignedEmployeeId = '') {
    let params = new HttpParams();
    if (status) {
      params = params.set('status', status);
    }
    if (assignedEmployeeId) {
      params = params.set('assigned_employee', assignedEmployeeId);
    }
    return this.all<FarmTask>(`${this.api}/tasks/`, { params });
  }

  createTask(payload: Record<string, unknown>) {
    return this.http.post<FarmTask>(`${this.api}/tasks/`, payload);
  }

  updateTaskStatus(id: string, status: string, note = '') {
    return this.http.post<FarmTask>(`${this.api}/tasks/${id}/status/`, {
      status,
      note,
    });
  }

  listEmployees() {
    return this.all<Employee>(`${this.api}/employees/`);
  }

  getEmployee(id: string) {
    return this.http.get<Employee>(`${this.api}/employees/${id}/`);
  }

  createEmployee(payload: Record<string, unknown>) {
    return this.http.post<Employee>(`${this.api}/employees/`, payload);
  }

  updateEmployee(id: string, payload: Record<string, unknown>) {
    return this.http.patch<Employee>(`${this.api}/employees/${id}/`, payload);
  }

  listAttendance(params?: {
    date?: string;
    from?: string;
    to?: string;
    employee?: string;
  }) {
    let httpParams = new HttpParams();
    if (params?.date) httpParams = httpParams.set('date', params.date);
    if (params?.from) httpParams = httpParams.set('from', params.from);
    if (params?.to) httpParams = httpParams.set('to', params.to);
    if (params?.employee) httpParams = httpParams.set('employee', params.employee);
    return this.http.get<{ results: AttendanceRecord[] }>(
      `${this.api}/employees/attendance/`,
      { params: httpParams }
    );
  }

  saveAttendance(payload: Record<string, unknown>) {
    return this.http.post<AttendanceRecord>(
      `${this.api}/employees/attendance/`,
      payload
    );
  }

  saveAttendanceBulk(payload: {
    date: string;
    items: Array<{ employee_id: string; status: string; notes?: string }>;
  }) {
    return this.http.post<{ results: AttendanceRecord[]; count: number }>(
      `${this.api}/employees/attendance/`,
      payload
    );
  }

  listPayroll(params?: { kind?: string; employee?: string }) {
    let httpParams = new HttpParams();
    if (params?.kind) httpParams = httpParams.set('kind', params.kind);
    if (params?.employee)
      httpParams = httpParams.set('employee', params.employee);
    return this.http.get<{ results: PayrollDisbursement[] }>(
      `${this.api}/employees/payroll/`,
      { params: httpParams }
    );
  }

  createPayroll(payload: Record<string, unknown>) {
    return this.http.post<PayrollDisbursement>(
      `${this.api}/employees/payroll/`,
      payload
    );
  }

  listFarmRoles() {
    return this.http.get<FarmRole[]>(`${this.api}/farms/roles/`);
  }

  listFarmMembers() {
    return this.http.get<FarmMembership[]>(`${this.api}/farms/members/`);
  }

  inviteFarmMember(payload: {
    username: string;
    role_code?: string;
    role_codes?: string[];
  }) {
    return this.http.post<FarmMembership>(`${this.api}/farms/members/`, payload);
  }

  /** Compte neuf ; le mot de passe provisoire n’est renvoyé qu’une fois. */
  createFarmAccount(payload: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    role_codes: string[];
  }) {
    return this.http.post<FarmMembership & { temporary_password: string }>(
      `${this.api}/farms/members/`,
      { ...payload, create_account: true }
    );
  }

  updateFarmMember(
    id: string,
    payload: {
      role_code?: string;
      role_codes?: string[];
      is_active?: boolean;
    }
  ) {
    return this.http.patch<FarmMembership>(
      `${this.api}/farms/members/${id}/`,
      payload
    );
  }

  resetMemberPassword(id: string) {
    return this.http.post<{ username: string; temporary_password: string }>(
      `${this.api}/farms/members/${id}/reset-password/`,
      {}
    );
  }

  listHealthReminders() {
    return this.all<HealthReminder>(
      `${this.api}/health/reminders/`
    );
  }

  listVaccinationProtocols() {
    return this.http.get<Paginated<VaccinationProtocol> | VaccinationProtocol[]>(
      `${this.api}/health/protocols/`
    );
  }

  createVaccinationProtocol(payload: Record<string, unknown>) {
    return this.http.post<VaccinationProtocol>(
      `${this.api}/health/protocols/`,
      payload
    );
  }

  updateVaccinationProtocol(id: string, payload: Record<string, unknown>) {
    return this.http.patch<VaccinationProtocol>(
      `${this.api}/health/protocols/${id}/`,
      payload
    );
  }

  healthCalendar(params?: { from?: string; to?: string }) {
    let httpParams = new HttpParams();
    if (params?.from) httpParams = httpParams.set('from', params.from);
    if (params?.to) httpParams = httpParams.set('to', params.to);
    return this.http.get<{
      period_start: string;
      period_end: string;
      results: HealthCalendarItem[];
      count: number;
    }>(`${this.api}/health/calendar/`, { params: httpParams });
  }

  listHealthNotifyLogs() {
    return this.all<HealthNotifyLog>(
      `${this.api}/health/notify/`
    );
  }

  prepareHealthNotify(payload: Record<string, unknown>) {
    return this.http.post<HealthNotifyLog>(
      `${this.api}/health/notify/prepare/`,
      payload
    );
  }

  saasAccess() {
    return this.http.get<Record<string, unknown>>(`${this.api}/saas/access/`);
  }

  reportsDashboard() {
    return this.http.get<Record<string, unknown>>(`${this.api}/reports/dashboard/`);
  }

  downloadInvoicePdf(id: string) {
    return this.http.get(`${this.api}/reports/invoices/${id}/pdf/`, {
      responseType: 'blob',
    });
  }

  downloadAccountingExport(params?: { from?: string; to?: string }) {
    let httpParams = new HttpParams();
    if (params?.from) httpParams = httpParams.set('from', params.from);
    if (params?.to) httpParams = httpParams.set('to', params.to);
    return this.http.get(`${this.api}/reports/accounting-export/`, {
      params: httpParams,
      responseType: 'blob',
    });
  }

  ownerPeriod(params?: { from?: string; to?: string }) {
    let httpParams = new HttpParams();
    if (params?.from) httpParams = httpParams.set('from', params.from);
    if (params?.to) httpParams = httpParams.set('to', params.to);
    return this.http.get<Record<string, unknown>>(
      `${this.api}/reports/owner-period/`,
      { params: httpParams }
    );
  }

  ownerConsolidation() {
    return this.http.get<OwnerConsolidation>(
      `${this.api}/reports/consolidation/`
    );
  }

  setActiveFarmRemote(farmId: string) {
    return this.http.post<{ farm: Farm; membership: FarmMembership }>(
      `${this.api}/farms/active/`,
      { farm_id: farmId }
    );
  }

  getFarmSettings() {
    return this.http.get<FarmSettings>(`${this.api}/farms/settings/`);
  }

  updateFarmSettings(payload: Partial<FarmSettings> & { profile?: Record<string, string> }) {
    return this.http.patch<FarmSettings>(
      `${this.api}/farms/settings/`,
      payload
    );
  }

  listOwnerReports() {
    return this.http.get<Paginated<OwnerPeriodicReport> | OwnerPeriodicReport[]>(
      `${this.api}/reports/owner-reports/`
    );
  }

  createOwnerReport(payload: Record<string, unknown>) {
    return this.http.post<OwnerPeriodicReport>(
      `${this.api}/reports/owner-reports/`,
      payload
    );
  }

  updateOwnerReport(id: string, payload: Record<string, unknown>) {
    return this.http.patch<OwnerPeriodicReport>(
      `${this.api}/reports/owner-reports/${id}/`,
      payload
    );
  }

  submitOwnerReport(id: string) {
    return this.http.post<OwnerPeriodicReport>(
      `${this.api}/reports/owner-reports/${id}/submit/`,
      {}
    );
  }

  downloadOwnerReportPdf(id: string) {
    return this.http.get(`${this.api}/reports/owner-reports/${id}/pdf/`, {
      responseType: 'blob',
    });
  }

  traceLookup(q: string) {
    let params = new HttpParams();
    if (q) params = params.set('q', q);
    return this.http.get<TraceLookupResult>(`${this.api}/traceability/lookup/`, {
      params,
    });
  }

  traceDossier(params: { animal?: string; batch?: string }) {
    let httpParams = new HttpParams();
    if (params.animal) httpParams = httpParams.set('animal', params.animal);
    if (params.batch) httpParams = httpParams.set('batch', params.batch);
    return this.http.get<TraceDossier>(`${this.api}/traceability/dossier/`, {
      params: httpParams,
    });
  }

  listTraceCertificates(params?: { animal?: string; batch?: string }) {
    let httpParams = new HttpParams();
    if (params?.animal) httpParams = httpParams.set('animal', params.animal);
    if (params?.batch) httpParams = httpParams.set('batch', params.batch);
    return this.http.get<{ results: TraceCertificate[] }>(
      `${this.api}/traceability/certificates/`,
      { params: httpParams }
    );
  }

  issueTraceCertificate(payload: Record<string, unknown>) {
    return this.http.post<TraceCertificate>(
      `${this.api}/traceability/certificates/`,
      payload
    );
  }

  downloadTraceCertificatePdf(id: string) {
    return this.http.get(`${this.api}/traceability/certificates/${id}/pdf/`, {
      responseType: 'blob',
    });
  }

  listBackups() {
    return this.http.get<{ results: FarmBackup[] }>(
      `${this.api}/support/backups/`
    );
  }

  createBackup(label = '') {
    return this.http.post<FarmBackup>(`${this.api}/support/backups/`, { label });
  }

  downloadBackup(id: string) {
    return this.http.get(`${this.api}/support/backups/${id}/download/`, {
      responseType: 'blob',
    });
  }

  restoreBackup(id: string) {
    return this.http.post<{ report: Record<string, number>; backup: FarmBackup }>(
      `${this.api}/support/backups/${id}/restore/`,
      {}
    );
  }

  listSupportTickets() {
    return this.http.get<{ results: SupportTicket[] }>(
      `${this.api}/support/tickets/`
    );
  }

  createSupportTicket(payload: Record<string, unknown>) {
    return this.http.post<SupportTicket>(
      `${this.api}/support/tickets/`,
      payload
    );
  }

  replySupportTicket(id: string, reply: string) {
    return this.http.post<SupportTicket>(
      `${this.api}/support/tickets/${id}/reply/`,
      { reply }
    );
  }

  listNotifications(unreadOnly = false) {
    let params = new HttpParams();
    if (unreadOnly) params = params.set('unread', '1');
    return this.http.get<{
      results: InAppNotification[];
      unread_count: number;
    }>(`${this.api}/support/notifications/`, { params });
  }

  syncNotifications() {
    return this.http.post<{ created: number }>(
      `${this.api}/support/notifications/sync/`,
      {}
    );
  }

  markNotificationsRead(id?: string) {
    const url = id
      ? `${this.api}/support/notifications/${id}/read/`
      : `${this.api}/support/notifications/read/`;
    return this.http.post<{ marked: number }>(url, {});
  }

  listAuditLogs(params?: { action?: string; entity_type?: string }) {
    let httpParams = new HttpParams();
    if (params?.action) httpParams = httpParams.set('action', params.action);
    if (params?.entity_type) {
      httpParams = httpParams.set('entity_type', params.entity_type);
    }
    return this.all<AuditLogEntry>(`${this.api}/audit/logs/`, {
      params: httpParams,
    });
  }

  /* ---- Indicateurs d'élevage, prévisions, rapport mensuel ---- */

  getBreedingKpis(from?: string, to?: string) {
    let params = new HttpParams();
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    return this.http.get<BreedingKpis>(`${this.api}/reports/kpis/`, { params });
  }

  getForecasts() {
    return this.http.get<Forecasts>(`${this.api}/reports/forecasts/`);
  }

  downloadMonthlyReport(month: string) {
    return this.http.get(`${this.api}/reports/monthly/pdf/`, {
      params: new HttpParams().set('month', month),
      responseType: 'blob',
    });
  }

  /* ---- WhatsApp / SMS ---- */

  sendInvoiceMessage(id: string, body: { phone?: string; receipt?: boolean; channel?: 'WHATSAPP' | 'SMS' } = {}) {
    return this.http.post<SendInvoiceResult>(`${this.api}/messaging/invoices/${id}/send/`, body);
  }

  listReminders() {
    return this.http.get<{ live: boolean; results: ReminderRow[] }>(`${this.api}/messaging/reminders/`);
  }

  sendReminders(invoice_ids?: string[]) {
    return this.http.post<{
      sent: Array<{ invoice: string }>;
      skipped: Array<{ invoice: string; reason: string }>;
      failed: Array<{ invoice: string; error: string }>;
    }>(`${this.api}/messaging/reminders/`, { invoice_ids });
  }

  getVaccineAlerts() {
    return this.http.get<VaccineAlerts>(`${this.api}/messaging/vaccines/`);
  }

  sendVaccineAlerts() {
    return this.http.post<{ items: number; sent: unknown[]; failed: unknown[] }>(
      `${this.api}/messaging/vaccines/`,
      {}
    );
  }

  /* ---- Paiement Mobile Money en ligne ---- */

  startOnlinePayment(body: {
    invoice_id: string;
    provider: MobileMoneyProvider;
    amount_xof?: number;
    phone?: string;
  }) {
    return this.http.post<PaymentIntent>(`${this.api}/payments/online/`, body);
  }

  getOnlinePayment(id: string) {
    return this.http.get<PaymentIntent>(`${this.api}/payments/online/${id}/`);
  }

  listOnlinePayments(invoice?: string) {
    let params = new HttpParams();
    if (invoice) params = params.set('invoice', invoice);
    return this.http.get<{ sandbox: boolean; results: PaymentIntent[] }>(`${this.api}/payments/online/`, { params });
  }
}
