import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';

export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.getAccessToken();
  const farmId = auth.activeFarmId();
  const headers: Record<string, string> = {};

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (farmId && !req.url.includes('/auth/') && !req.url.includes('/farms/mine')) {
    headers['X-Farm-Id'] = farmId;
  }

  return next(req.clone({ setHeaders: headers }));
};
