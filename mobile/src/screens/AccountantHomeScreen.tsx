import React, { useCallback, useState } from 'react';
import { fetchDashboard, fetchInvoices } from '../api';
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  shortFcfa,
} from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';

function isOpen(i: any) {
  return (
    i.status !== 'PAID' &&
    i.status !== 'CANCELLED' &&
    Number(i.balance_due_xof || 0) > 0
  );
}

export function AccountantHomeScreen({ navigation }: any) {
  const [finance, setFinance] = useState({
    treasury: '—',
    receivable: '—',
    payable: '—',
  });
  const [customer, setCustomer] = useState<any[]>([]);
  const [supplier, setSupplier] = useState<any[]>([]);

  const load = useCallback(async (online: boolean) => {
    if (!online) return;
    const [dash, customerInv, supplierInv] = await Promise.all([
      fetchDashboard().catch(() => null),
      fetchInvoices('CUSTOMER'),
      fetchInvoices('SUPPLIER').catch(() => []),
    ]);
    if (dash) {
      setFinance({
        treasury: shortFcfa(dash.finance?.treasury_total_xof),
        receivable: shortFcfa(dash.commercial?.customer_receivable_xof),
        payable: shortFcfa(dash.commercial?.supplier_payable_xof),
      });
    }
    setCustomer(customerInv.filter(isOpen));
    setSupplier(supplierInv.filter(isOpen));
  }, []);

  const tab = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  const authorized = supplier.filter((i) => i.payment_authorized_at);

  return (
    <RoleHome
      roleKey="accountant"
      subtitle="Trésorerie, créances et encaissements"
      load={load}
      offlineNote="La comptabilité a besoin du réseau."
      kpis={[
        {
          label: 'Trésorerie',
          value: finance.treasury,
          hint: 'FCFA',
          onPress: tab('Treasury'),
        },
        {
          label: 'Créances',
          value: finance.receivable,
          hint: `${customer.length} facture${customer.length > 1 ? 's' : ''}`,
          onPress: tab('Invoices'),
        },
        {
          label: 'Dettes',
          value: finance.payable,
          hint: `${supplier.length} facture${supplier.length > 1 ? 's' : ''}`,
          onPress: tab('Invoices'),
        },
        {
          label: 'À payer',
          value: authorized.length,
          hint: 'autorisées par le gérant',
          onPress: tab('Collect'),
        },
      ]}
      actions={[
        { label: 'Encaisser', icon: 'plus', onPress: tab('Collect') },
        { label: 'Décaisser', icon: 'wallet', onPress: tab('Collect') },
        { label: 'Transfert', icon: 'sync', onPress: tab('Treasury') },
        { label: 'Factures', icon: 'file', onPress: tab('Invoices') },
      ]}
    >
      {supplier.length > 0 && (
        <>
          <SectionHead
            title="Factures fournisseur"
            action="Tout voir"
            onAction={tab('Collect')}
          />
          {authorized.length < supplier.length && (
            <Banner
              icon="shield"
              tone="info"
              text="Une facture se paie après l’autorisation du gérant."
            />
          )}
          <ListCard>
            {[
              ...authorized,
              ...supplier.filter((i) => !i.payment_authorized_at),
            ]
              .slice(0, 4)
              .map((i) => (
                <ListRow
                  key={i.id}
                  icon="truck"
                  tone={i.payment_authorized_at ? 'ok' : 'warn'}
                  title={i.partner_name || i.number}
                  subtitle={`${i.number} · ${formatFcfa(i.balance_due_xof)} FCFA`}
                  pill={i.payment_authorized_at ? 'Autorisé' : 'Attente'}
                  onPress={tab('Collect')}
                />
              ))}
          </ListCard>
        </>
      )}
      <SectionHead
        title="À encaisser"
        action="Tout voir"
        onAction={tab('Collect')}
      />
      <ListCard empty="Rien à encaisser pour le moment.">
        {customer.slice(0, 5).map((i) => (
          <ListRow
            key={i.id}
            icon="file"
            tone="info"
            title={i.partner_name || i.number}
            subtitle={i.number}
            value={formatFcfa(i.balance_due_xof)}
            onPress={tab('Collect')}
          />
        ))}
      </ListCard>
    </RoleHome>
  );
}
