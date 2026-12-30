import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { AuthService, safeNextUrl } from './auth.service';

/**
 * Attend la fin du chargement de la session : les gardes des pages enfants
 * s'exécutent ensuite, une fois les droits connus.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) {
    return auth.loginUrl(state.url);
  }
  return auth.ensureSession(state.url).pipe(
    map((result) => {
      const mustChange = auth.user()?.must_change_password;
      if (result === true && mustChange && !state.url.startsWith('/app/profile')) {
        return router.createUrlTree(['/app/profile']);
      }
      return result;
    })
  );
};

/** Page de connexion : une session encore valable ouvre directement l’espace. */
export const guestGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) return true;
  return auth.ensureSession('/app').pipe(
    map((result) => {
      if (result === false) return false;
      // Session refusée par le serveur : elle vient d’être effacée.
      if (result !== true) return true;
      const next = safeNextUrl(route.queryParamMap.get('next'));
      if (next) return router.parseUrl(next);
      const platformOnly = auth.user()?.is_platform_admin && !auth.memberships().length;
      return router.createUrlTree([platformOnly ? '/platform' : '/app']);
    })
  );
};
