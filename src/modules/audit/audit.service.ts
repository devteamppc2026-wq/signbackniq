import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_REPOSITORY, type AuditAction, type AuditEntry, type AuditRepository } from './audit.repository.js';

const pageSize = 25;

@Injectable()
export class AuditService {
  constructor(@Inject(AUDIT_REPOSITORY) private readonly repository: AuditRepository) {}

  atomic<T>(run: () => Promise<T>) {
    return this.repository.atomic(run);
  }

  record(entry: AuditEntry) {
    return this.repository.append(entry);
  }

  async page(before?: number, action?: AuditAction) {
    const rows = await this.repository.list(pageSize + 1, before, action);
    const events = rows.slice(0, pageSize);
    return { events, next: rows.length > pageSize ? events.at(-1)!.id : null };
  }
}
