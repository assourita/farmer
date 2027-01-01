import { Pipe, PipeTransform } from '@angular/core';

/** Codes de l'API → français. Second libellé : forme féminine si elle diffère. */
const LABELS: Record<string, string | [string, string]> = {
  // Statuts
  ACCEPTED: ['Accepté', 'Acceptée'],
  ACTIVE: ['Actif', 'Active'],
  ANSWERED: ['Répondu', 'Répondue'],
  APPROVED: ['Approuvé', 'Approuvée'],
  ARCHIVED: ['Archivé', 'Archivée'],
  CANCELLED: ['Annulé', 'Annulée'],
  CLOSED: ['Clos', 'Close'],
  COMPLETED: ['Terminé', 'Terminée'],
  CONFIRMED: ['Confirmé', 'Confirmée'],
  CONVERTED: ['Converti', 'Convertie'],
  DEAD: ['Mort', 'Morte'],
  DELIVERED: ['Livré', 'Livrée'],
  DRAFT: 'Brouillon',
  EXPIRED: ['Expiré', 'Expirée'],
  FAILED: ['Échoué', 'Échouée'],
  GRACE: 'Période de grâce',
  IN_PROGRESS: 'En cours',
  ISSUED: ['Émis', 'Émise'],
  ON_LEAVE: 'En congé',
  OPEN: ['Ouvert', 'Ouverte'],
  ORDERED: ['Commandé', 'Commandée'],
  OVERDUE: 'En retard',
  PAID: ['Payé', 'Payée'],
  PARTIALLY_DELIVERED: 'Livraison partielle',
  PARTIALLY_PAID: ['Partiellement payé', 'Partiellement payée'],
  PARTIALLY_RECEIVED: 'Réception partielle',
  PAST_DUE: 'En retard',
  PENDING: 'En attente',
  PENDING_APPROVAL: 'À approuver',
  PREPARED: ['Préparé', 'Préparée'],
  QUARANTINE: 'En quarantaine',
  POULTRY_HOUSE: 'Poulailler',
  BARN: 'Étable / hangar',
  STORE: 'Magasin',
  RECEIVED: ['Réceptionné', 'Réceptionnée'],
  REFUNDED: ['Remboursé', 'Remboursée'],
  REJECTED: ['Rejeté', 'Rejetée'],
  REVOKED: ['Révoqué', 'Révoquée'],
  SENT: ['Envoyé', 'Envoyée'],
  SICK: 'Malade',
  SOLD: ['Vendu', 'Vendue'],
  SUBMITTED: ['Soumis', 'Soumise'],
  SUSPENDED: ['Suspendu', 'Suspendue'],
  TERMINATED: 'Départ',
  TODO: 'À faire',
  TRANSFERRED: ['Transféré', 'Transférée'],
  TRIAL: 'Essai',
  TRIALING: 'Essai',
  VALIDATED: ['Validé', 'Validée'],
  // Priorités
  LOW: 'Basse',
  MEDIUM: 'Moyenne',
  HIGH: 'Haute',
  URGENT: 'Urgente',
  // Animaux
  FEMALE: 'Femelle',
  MALE: 'Mâle',
  UNKNOWN: 'Inconnu',
  // Santé
  CONSULTATION: 'Consultation',
  DISEASE: 'Maladie',
  INTERVENTION: 'Intervention',
  OBSERVATION: 'Observation',
  TREATMENT: 'Traitement',
  VACCINATION: 'Vaccination',
  // Mouvements
  ADJUSTMENT: 'Ajustement',
  BATCH_CHANGE: 'Changement de lot',
  BIRTH: 'Naissance',
  BUILDING_TRANSFER: 'Transfert entre bâtiments',
  DEATH: 'Décès',
  ENCLOSURE_TRANSFER: 'Transfert entre enclos',
  TRANSHUMANCE_OUT: 'Départ en transhumance',
  TRANSHUMANCE_IN: 'Retour de transhumance',
  ENTRY: 'Entrée',
  EXIT: 'Sortie',
  FARM_ENTRY: 'Entrée dans la ferme',
  FARM_EXIT: 'Sortie de la ferme',
  IN: 'Entrée',
  INVENTORY: 'Inventaire',
  OUT: 'Sortie',
  PURCHASE: 'Achat',
  RETURN: 'Retour',
  SALE: 'Vente',
  TRANSFER: 'Transfert',
  // Finance
  BANK: 'Banque',
  BANK_TRANSFER: 'Virement',
  CASH: 'Espèces',
  CHECK: 'Chèque',
  INBOUND: 'Encaissement',
  MOBILE_MONEY: 'Mobile Money',
  OUTBOUND: 'Décaissement',
  // Partenaires
  CLIENT: 'Client',
  CLIENT_SUPPLIER: 'Client et fournisseur',
  CUSTOMER: 'Client',
  SERVICE_PROVIDER: 'Prestataire',
  SUPPLIER: 'Fournisseur',
  TRANSPORTER: 'Transporteur',
  // Articles et demandes
  AGRICULTURAL: 'Produits agricoles',
  CLEANING: 'Produits de nettoyage',
  EQUIPMENT: 'Équipements',
  FEED: 'Aliments',
  LIVESTOCK_MATERIAL: "Matériel d'élevage",
  MATERIAL: 'Matériel',
  MEDICINE: 'Médicaments',
  OTHER: 'Autre',
  SERVICE: 'Services',
  VACCINE: 'Vaccins',
  VET_MATERIAL: 'Matériel vétérinaire',
  ANIMALS: 'Animaux',
  TRANSPORT: 'Transport',
  // Support et licences
  AUTRE: 'Autre',
  FACTURATION: 'Facturation',
  METIER: 'Métier / usage',
  TECHNIQUE: 'Technique',
  CUSTOM: 'Personnalisée',
  LIFETIME: 'Permanente',
  SUBSCRIPTION: 'Abonnement',
  // Recherche
  animal: 'Animal',
  partner: 'Partenaire',
  stock: 'Stock',
};

const TONES: Record<string, 'warn' | 'danger' | 'info'> = {
  CANCELLED: 'danger',
  DEAD: 'danger',
  EXPIRED: 'danger',
  FAILED: 'danger',
  OVERDUE: 'danger',
  REJECTED: 'danger',
  SICK: 'danger',
  URGENT: 'danger',
  HIGH: 'warn',
  OUT: 'warn',
  OUTBOUND: 'warn',
  PARTIALLY_DELIVERED: 'warn',
  PARTIALLY_PAID: 'warn',
  PARTIALLY_RECEIVED: 'warn',
  PENDING: 'warn',
  PENDING_APPROVAL: 'warn',
  QUARANTINE: 'warn',
  SUSPENDED: 'warn',
  DRAFT: 'info',
  IN_PROGRESS: 'info',
  ISSUED: 'info',
  ORDERED: 'info',
  PREPARED: 'info',
  SENT: 'info',
};

/** `{{ a.status | label }}`, `{{ facture.status | label: 'f' }}` */
@Pipe({ name: 'label', standalone: true })
export class LabelPipe implements PipeTransform {
  transform(code: string | null | undefined, gender: 'm' | 'f' = 'm'): string {
    if (!code) return '—';
    const label = LABELS[code];
    if (!label) return code;
    return typeof label === 'string' ? label : label[gender === 'f' ? 1 : 0];
  }
}

/** Couleur d'une pastille : `<span class="pill" [class]="a.status | tone">`. */
@Pipe({ name: 'tone', standalone: true })
export class TonePipe implements PipeTransform {
  transform(code: string | null | undefined): string {
    return (code && TONES[code]) || '';
  }
}
