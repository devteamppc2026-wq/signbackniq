import type { Permission } from '../auth/identity.js';

export const AUDIT_REPOSITORY = Symbol('AuditRepository');

export const auditActions = [
  'auth.login', 'auth.logout',
  'news.create', 'news.update', 'news.archive', 'news.restore', 'news.delete',
  'ticker.update', 'settings.update', 'screen.create',
  'schedule.create', 'schedule.update', 'schedule.cancel',
  'user.create', 'user.permissions', 'user.password.reset',
] as const;

export type AuditAction = (typeof auditActions)[number];
export type AuditEntry = {
  action: AuditAction;
  actorId: number;
  actorEmail: string;
  targetId: number | null;
  permissions: Permission[] | null;
};
export type AuditEvent = AuditEntry & { id: number; occurredAt: Date };

export interface AuditRepository {
  atomic<T>(run: () => Promise<T>): Promise<T>;
  append(entry: AuditEntry): Promise<void>;
  list(limit: number, before?: number, action?: AuditAction): Promise<AuditEvent[]>;
}
