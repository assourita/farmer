import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { getMeta, setMeta } from './db';
import { colors, spacing } from './theme';
import { Card, GhostButton, PrimaryButton } from './ui';

type FirstUseTips = { title: string; tips: [string, string, string] };

export const HOME_FIRST_TIPS: Record<
  | 'employee'
  | 'livestock'
  | 'vet'
  | 'store'
  | 'manager'
  | 'sales'
  | 'accountant'
  | 'owner'
  | 'admin',
  FirstUseTips
> = {
  employee: {
    title: 'Bienvenue sur le terrain',
    tips: [
      'Consultez « Mes tâches » chaque matin avant de commencer.',
      'Enregistrez la collecte d’œufs même sans réseau : tout part à la sync.',
      'Un animal malade ? Signalez-le tout de suite dans Santé.',
    ],
  },
  livestock: {
    title: 'Espace élevage',
    tips: [
      'Mettez à jour les effectifs des lots après chaque mouvement.',
      'Les fiches animaux servent au suivi individuel et à la traçabilité.',
      'Synchronisez régulièrement pour partager les données avec l’équipe.',
    ],
  },
  vet: {
    title: 'Espace sanitaire',
    tips: [
      'Enregistrez chaque acte (traitement, vaccination) dès l’intervention.',
      'Priorisez les animaux à risque ou en quarantaine.',
      'Les tâches sanitaires planifiées apparaissent dans « Mes tâches ».',
    ],
  },
  store: {
    title: 'Magasin',
    tips: [
      'Réceptionnez les livraisons pour mettre à jour les stocks.',
      'Chaque sortie doit être liée à un usage (lot, service, vente).',
      'Surveillez les articles sous le seuil pour lancer les commandes.',
    ],
  },
  manager: {
    title: 'Vue gérant',
    tips: [
      'Traitez les approbations (achats et paiements) en début de journée.',
      'Le personnel et les présences se gèrent depuis l’onglet dédié.',
      'La trésorerie consolide les comptes : vérifiez avant les gros paiements.',
    ],
  },
  sales: {
    title: 'Commercial',
    tips: [
      'Créez une vente ou un devis depuis « Nouvelle vente ».',
      'Tenez les fiches clients à jour pour faciliter la facturation.',
      'Les factures ouvertes sont visibles dans l’onglet Factures.',
    ],
  },
  accountant: {
    title: 'Comptabilité',
    tips: [
      'Encaissez les paiements clients dès réception des fonds.',
      'Consultez la trésorerie pour les soldes et virements.',
      'Relancez les factures fournisseur et client depuis Factures.',
    ],
  },
  owner: {
    title: 'Pilotage propriétaire',
    tips: [
      'Les résultats donnent une photo financière et opérationnelle.',
      'Les rapports du gérant centralisent l’activité de la période.',
      'Basculez entre sites depuis l’onglet Sites si vous en gérez plusieurs.',
    ],
  },
  admin: {
    title: 'Configuration ferme',
    tips: [
      'Créez les comptes et attribuez les bons rôles à chaque utilisateur.',
      'Les fiches personnel complètent les comptes pour la RH.',
      'Les réglages régionaux (devise, plateaux) impactent toute l’app.',
    ],
  },
};

export function FirstUseCard({
  roleKey,
  title,
  tips,
  accent,
}: {
  roleKey: string;
  title: string;
  tips: string[];
  accent?: string;
}) {
  const [visible, setVisible] = useState<boolean | null>(null);
  const metaKey = `first_use_done_${roleKey}`;

  useEffect(() => {
    let alive = true;
    (async () => {
      const done = await getMeta(metaKey);
      if (alive) setVisible(done !== '1');
    })();
    return () => {
      alive = false;
    };
  }, [metaKey]);

  const dismiss = useCallback(async () => {
    await setMeta(metaKey, '1');
    setVisible(false);
  }, [metaKey]);

  if (visible === null || !visible) return null;

  const tipLines = tips.slice(0, 4);
  const borderColor = accent || colors.greenPrimary;

  return (
    <Card
      style={{
        ...styles.firstUseCard,
        borderLeftColor: borderColor,
      }}
    >
      <Text style={styles.firstUseTitle}>{title}</Text>
      {tipLines.map((line, i) => (
        <Text key={i} style={styles.firstUseTip}>
          • {line}
        </Text>
      ))}
      <View style={styles.firstUseBtn}>
        <PrimaryButton label="Compris" onPress={dismiss} />
      </View>
    </Card>
  );
}

export type HomeAction = {
  key: string;
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
};

export function HomePrimaryActions({ actions }: { actions: HomeAction[] }) {
  const shown = actions.slice(0, 3);
  return (
    <View style={styles.actionStack}>
      {shown.map((a, i) => {
        const emphasized = i === 0;
        const useGhost = !emphasized && a.primary === false;
        if (useGhost) {
          return (
            <GhostButton
              key={a.key}
              label={a.label}
              onPress={a.onPress}
              disabled={a.disabled || a.busy}
            />
          );
        }
        return (
          <PrimaryButton
            key={a.key}
            label={a.label}
            onPress={a.onPress}
            disabled={a.disabled}
            busy={a.busy}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  firstUseCard: {
    marginBottom: spacing.md,
    borderLeftWidth: 4,
    paddingVertical: spacing.md,
  },
  firstUseTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 6,
  },
  firstUseTip: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 19,
    marginBottom: 2,
  },
  firstUseBtn: { marginTop: 10 },
  actionStack: { gap: 8, marginBottom: spacing.sm },
});