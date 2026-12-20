const firebaseDashboardOrigins = new Set([
  'https://control-board-2d1be.web.app',
  'https://control-board-2d1be.firebaseapp.com',
]);

const firebaseDisplayOrigins = new Set([
  'https://petroleum-union.web.app',
  'https://petroleum-union.firebaseapp.com',
]);

const firebaseReceptionOrigins = new Set([
  'https://resiption-screen.web.app',
  'https://resiption-screen.firebaseapp.com',
]);

const portalOrigins = new Set([
  'https://petroleumunion-77237.web.app',
  'https://petroleumunion-77237.firebaseapp.com',
]);

export function isPortalOrigin(origin: string | undefined, production: boolean): origin is string {
  return origin !== undefined && (portalOrigins.has(origin) || (!production && origin === 'http://127.0.0.1:4193'));
}

export function isFirebaseReceptionOrigin(origin: string | undefined): origin is string {
  return origin !== undefined && firebaseReceptionOrigins.has(origin);
}

export function isFirebaseDashboardOrigin(origin: string | undefined): origin is string {
  return origin !== undefined && firebaseDashboardOrigins.has(origin);
}

export function isFirebaseDisplayOrigin(origin: string | undefined): origin is string {
  return origin !== undefined && firebaseDisplayOrigins.has(origin);
}

export function isFirebaseSignInOrigin(origin: string | undefined) {
  return isFirebaseDashboardOrigin(origin) || isFirebaseDisplayOrigin(origin);
}
