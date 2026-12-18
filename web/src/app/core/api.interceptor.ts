import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService, isServerUnavailable } from './auth.service';

/** Points d'entrée publics : un ancien jeton les ferait refuser. */
const PUBLIC_PATHS = [
  '/auth/login/',
  '/auth/login/verify/',
  '/auth/login/resend/',
  '/auth/refresh/',
  '/auth/register/',
  '/auth/password/forgot/',
  '/auth/password/reset/',
  '/farms/onboard/',
];

/** Pages publiques (marché, vérification QR) : jamais de jeton ni d'en-tête de ferme. */
function isPublicRequest(url: string): boolean {
  if (PUBLIC_PATHS.some((path) => url.endsWith(path))) return true;
  if (url.includes('/traceability/verify/')) return true;
  return /\/market\/(\?|$|listings\/)/.test(url);
}

export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (isPublicRequest(req.url)) {
    return next(req);
  }
  const auth = inject(AuthService);
  const farmId = auth.activeFarmId();

  const authorized = (token: string | null): HttpRequest<unknown> => {
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (
      farmId &&
      !req.url.includes('/auth/') &&
      !req.url.includes('/farms/mine')
    ) {
      headers['X-Farm-Id'] = farmId;
    }
    return req.clone({ setHeaders: headers });
  };

  const expire = (err: unknown) => {
    auth.expireSession();
    return throwError(() => err);
  };

  return next(authorized(auth.getAccessToken())).pipe(
    catchError((err) => {
      if (err?.status !== 401) return throwError(() => err);
      return auth.refreshAccess().pipe(
        catchError((refreshErr) =>
          isServerUnavailable(refreshErr)
            ? throwError(() => refreshErr)
            : expire(refreshErr)
        ),
        switchMap((token) =>
          next(authorized(token)).pipe(
            catchError((retryErr) =>
              retryErr?.status === 401
                ? expire(retryErr)
                : throwError(() => retryErr)
            )
          )
        )
      );
    })
  );
};
