import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map, of } from 'rxjs';
import { AuthService } from './auth.service';

/** Accès réservé aux super-admins plateforme (`is_platform_admin`). */
export const platformGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login'], {
      queryParams: { next: '/platform' },
    });
  }

  const ensureUser = auth.user()
    ? of(auth.user()!)
    : auth.loadSession();

  return ensureUser.pipe(
    map((user) =>
      user?.is_platform_admin ? true : router.createUrlTree(['/app'])
    )
  );
};
