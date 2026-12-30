# Comptes de démo

> **Développement local uniquement.** Ce mot de passe est public. En ligne, l'API
> désactive au démarrage tout compte démo qui l'utilise encore.

Ferme : **Ferme Familiale Diallo**  
Mot de passe commun : **`Ferme2026!`**

| Identifiant | Rôle | Espace |
|-------------|------|--------|
| `prop.ferme` | Propriétaire | `/app/spaces/owner` |
| `gerant.ferme` | Gérant | `/app/spaces/manager` |

Recréer / mettre à jour :

```powershell
cd backend
$env:USE_SQLITE="True"
..\.venv\Scripts\python.exe manage.py seed_role_users
```
