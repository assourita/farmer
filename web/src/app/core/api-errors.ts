import { HttpErrorResponse } from '@angular/common/http';
import { isServerUnavailable } from './auth.service';

/** Message lisible à partir d'une réponse d'erreur de l'API. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (isServerUnavailable(err)) {
    return 'Serveur injoignable. Vérifiez votre connexion, puis réessayez.';
  }
  if (!(err instanceof HttpErrorResponse)) return fallback;
  if (err.status === 429) {
    return 'Trop de tentatives. Patientez quelques minutes avant de réessayer.';
  }
  const body = err.error;
  const first = body?.detail ?? body?.password ?? body?.non_field_errors;
  if (Array.isArray(first)) return first.join(' ');
  return typeof first === 'string' ? first : fallback;
}
