# Comptes de démo par rôle

> **Développement local uniquement.** Ce mot de passe est public. En ligne, l'API
> désactive au démarrage tout compte démo qui l'utilise encore.

Ferme : **Ferme Familiale Assourita**  
Mot de passe commun : **`Ferme2026!`**

| Identifiant | Rôle | Espace |
|-------------|------|--------|
| `prop.ferme` | Propriétaire | `/app/spaces/owner` |
| `admin.ferme` | Administrateur | `/app/spaces/admin` |
| `gerant.ferme` | Gérant | `/app/spaces/manager` |
| `elevage.ferme` | Responsable d’élevage | `/app/spaces/livestock` |
| `vet.ferme` | Vétérinaire | `/app/spaces/vet` |
| `magasin.ferme` | Magasinier | `/app/spaces/store` |
| `compta.ferme` | Comptable | `/app/spaces/accountant` |
| `commercial.ferme` | Commercial | `/app/spaces/sales` |
| `ouvrier.ferme` | Employé | `/app/spaces/employee` |

Recréer / mettre à jour :

```powershell
cd backend
$env:USE_SQLITE="True"
..\.venv\Scripts\python.exe manage.py seed_role_users
```
