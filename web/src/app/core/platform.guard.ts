import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { AuthService } from './auth.service';

/** Accès réservé aux super-admins plateforme (`is_platform_admin`). */
export const platformGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated()) {
    return auth.loginUrl(state.url);
  }
  return auth.ensureSession(state.url).pipe(
    map((result) => {
      if (result !== true) return result;
      const user = auth.user();
      if (user?.must_change_password) {
        return router.createUrlTree(['/app/profile']);
      }
      return user?.is_platform_admin ? true : router.createUrlTree(['/app']);
    })
  );
};
