import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { AuthService } from './auth.service';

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
