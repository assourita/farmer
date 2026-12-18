import React, { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Banner } from '../blocks';
import {
  confirmQueued,
  FormPage,
  InfoCard,
  SelectField,
  Stepper,
  TextBox,
} from '../form';
import {
  CachedInventoryItem,
  enqueueOperation,
  getCachedInventoryItems,
} from '../sync';
import { colors } from '../theme';
import { PrimaryButton } from '../ui';

export function StockIssueScreen({ navigation, route }: any) {
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const asked: string | undefined = route?.params?.itemId;
  useEffect(() => {
    if (!asked) return;
    setItemId(asked);
    navigation.setParams({ itemId: undefined });
  }, [asked, navigation]);

  useFocusEffect(
    useCallback(() => {
      void getCachedInventoryItems().then(setItems);
    }, [])
  );

  const item = items.find((i) => i.id === itemId);
  const qty = Number(quantity.replace(',', '.')) || 0;
  const after = item
    ? Math.round((Number(item.quantity_on_hand) - qty) * 1000) / 1000
    : 0;

  const save = async () => {
    if (!item) {
      Alert.alert('Article manquant', 'Choisissez un article.');
      return;
    }
    if (qty <= 0) {
      Alert.alert('Quantité', 'Indiquez une quantité positive.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_STOCK_MOVEMENT', {
        item: itemId,
        movement_type: 'OUT',
        quantity: String(qty),
        reason: reason.trim(),
        notes: notes.trim(),
        moved_at: new Date().toISOString(),
      });
      setQuantity('1');
      setReason('');
      setNotes('');
      await confirmQueued('Sortie enregistrée');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton
          label="Enregistrer la sortie"
          onPress={save}
          busy={busy}
          disabled={!items.length}
        />
      }
    >
      <SelectField
        label="Article"
        value={itemId}
        onChange={setItemId}
        options={items.map((i) => ({
          key: i.id,
          label: `${i.name} · ${Number(i.quantity_on_hand)} ${i.unit}`,
          hint: i.code,
        }))}
      />
      <Stepper
        label="Quantité"
        value={quantity}
        onChange={setQuantity}
        unit={item?.unit}
      />
      <TextBox
        label="Destination ou motif"
        value={reason}
        onChangeText={setReason}
        placeholder="Usage, bâtiment…"
      />
      <TextBox label="Remarque" value={notes} onChangeText={setNotes} />
      {!!item && (
        <InfoCard
          rows={[
            [
              'Stock après sortie',
              `${after} ${item.unit}`,
              after <= Number(item.alert_threshold) ? colors.danger : undefined,
            ],
          ]}
        />
      )}
      {after < 0 && (
        <Banner
          icon="alert"
          tone="warn"
          text="La quantité dépasse le stock connu : le serveur peut refuser cette sortie."
        />
      )}
      <Banner
        icon="leaf"
        tone="info"
        text="Aliment donné à un lot : choisissez plutôt le menu « Aliment → lot »."
      />
    </FormPage>
  );
}
