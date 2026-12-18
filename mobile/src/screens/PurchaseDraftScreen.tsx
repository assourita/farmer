import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Banner } from '../blocks';
import { ChipRow, confirmQueued, FormPage, Stepper, TextBox } from '../form';
import { useShell } from '../shell/ShellContext';
import { enqueueOperation } from '../sync';
import { PrimaryButton } from '../ui';

const CATEGORIES = [
  { key: 'FEED', label: 'Aliment' },
  { key: 'MEDICINE', label: 'Médicament' },
  { key: 'VACCINE', label: 'Vaccin' },
  { key: 'EQUIPMENT', label: 'Équipement' },
  { key: 'MATERIAL', label: 'Matériel' },
  { key: 'OTHER', label: 'Autre' },
];

export function PurchaseDraftScreen({ route }: any) {
  const { roleCode } = useShell();
  const asked = route?.params as { description?: string; category?: string } | undefined;
  const [category, setCategory] = useState(
    asked?.category || (roleCode === 'VET' ? 'MEDICINE' : 'MATERIAL')
  );
  const [description, setDescription] = useState(asked?.description || '');
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!description.trim()) {
      Alert.alert('Article manquant', 'Indiquez ce dont vous avez besoin.');
      return;
    }
    const qty = Number(quantity.replace(',', '.'));
    if (!qty || qty <= 0) {
      Alert.alert('Quantité', 'Indiquez une quantité positive.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_PURCHASE_REQUEST_DRAFT', {
        description: description.trim(),
        quantity: String(qty),
        unit_price_xof: String(Number(price.replace(/\D/g, '')) || 0),
        category,
        notes: (notes.trim() || 'Saisie mobile') + ' [besoin matériel terrain]',
      });
      setDescription('');
      setQuantity('1');
      setPrice('');
      setNotes('');
      await confirmQueued(
        'Demande enregistrée',
        'Le gérant la verra dans ses approbations.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton label="Envoyer la demande" onPress={save} busy={busy} />
      }
    >
      <ChipRow
        label="De quoi avez-vous besoin ?"
        options={CATEGORIES}
        value={category}
        onChange={setCategory}
      />
      <TextBox
        label="Article"
        placeholder="Ex. Abreuvoirs, fil de fer…"
        value={description}
        onChangeText={setDescription}
      />
      <Stepper label="Quantité" value={quantity} onChange={setQuantity} min={1} />
      <TextBox
        label="Prix unitaire estimé en FCFA (facultatif)"
        keyboardType="number-pad"
        value={price}
        onChangeText={setPrice}
      />
      <TextBox
        label="Pourquoi ?"
        placeholder="Urgence, lieu…"
        value={notes}
        onChangeText={setNotes}
        multiline
      />
      <Banner
        icon="shield"
        tone="info"
        text="Seul le gérant peut approuver cette demande."
      />
    </FormPage>
  );
}
