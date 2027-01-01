import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  confirmQueued,
  FormPage,
  isoDay,
  SelectField,
  Stepper,
  TextBox,
} from '../form';
import {
  enqueueOperation,
  getCachedBatches,
  getCachedFeedItems,
} from '../sync';
import { PrimaryButton } from '../ui';

export function FeedScreen() {
  const [batches, setBatches] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [batchId, setBatchId] = useState('');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const b = await getCachedBatches();
        const i = await getCachedFeedItems();
        setBatches(b);
        setItems(i);
        setBatchId((prev) => prev || (b[0]?.id ?? ''));
        setItemId((prev) => prev || (i[0]?.id ?? ''));
      })();
    }, [])
  );

  const save = async () => {
    const qty = Number(quantity.replace(',', '.'));
    if (!batchId || !itemId || !qty || qty <= 0) {
      Alert.alert('Champs manquants', 'Lot, aliment et quantité sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_FEED_CONSUMPTION', {
        batch: batchId,
        item: itemId,
        quantity: String(qty),
        notes: notes.trim(),
        consumed_at: isoDay(),
      });
      setQuantity('1');
      setNotes('');
      await confirmQueued('Aliment enregistré');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton label="Enregistrer l’aliment" onPress={save} busy={busy} />
      }
    >
      <SelectField
        label="Lot"
        value={batchId}
        onChange={setBatchId}
        options={batches.map((b) => ({
          key: b.id,
          label: `${b.code} · ${b.building_name || b.name} (${b.current_count})`,
        }))}
      />
      <SelectField
        label="Aliment"
        value={itemId}
        onChange={setItemId}
        options={items.map((i) => ({
          key: i.id,
          label: `${i.name} · ${Number(i.quantity_on_hand)} ${i.unit}`,
        }))}
      />
      <Stepper
        label="Quantité"
        value={quantity}
        onChange={setQuantity}
        unit={items.find((i) => i.id === itemId)?.unit}
      />
      <TextBox label="Remarque" value={notes} onChangeText={setNotes} />
    </FormPage>
  );
}
