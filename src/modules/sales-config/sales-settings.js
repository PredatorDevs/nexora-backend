import { z } from 'zod';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { salesSettingsSnapshot } from '../entity-changes/entity-change.snapshots.js';

const rate = z.coerce.number().min(0).max(1);
const money = z.coerce.number().min(0).max(1e12);
export const updateSalesSettingsBody = z.object({
  vatRate: rate.optional(),
  isLargeTaxpayer: z.boolean().optional(),
  isWithholdingAgent: z.boolean().optional(),
  withholdingRate: rate.optional(),
  perceptionRate: rate.optional(),
  withholdingThreshold: money.optional(),
  finalConsumerIdThreshold: money.optional(),
  quotationValidityDays: z.number().int().min(1).max(365).optional(),
  allowSaleBelowCost: z.boolean().optional(),
  minimumMarginPercent: z.coerce.number().min(-100).max(10000).optional(),
  expectedUpdatedAt: z.string().datetime(),
}).refine((value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt'), 'At least one field is required.');

/** Crea (si falta) la configuración de ventas con los valores por defecto de la ERS. */
export function provisionSalesSettings(client, companyId) {
  return client.salesSettings.upsert({ where: { companyId }, create: { companyId }, update: {} });
}

export function createSalesSettingsService({ prisma, entityChangeService, runInTransaction }) {
  return {
    get(companyId, client = prisma) {
      return provisionSalesSettings(client, companyId);
    },
    async minimumMarginPercent(companyId) {
      const settings = await provisionSalesSettings(prisma, companyId);
      return Number(settings.minimumMarginPercent);
    },
    update(companyId, { expectedUpdatedAt, ...changes }, context) {
      return runInTransaction(async (client) => {
        const existing = await provisionSalesSettings(client, companyId);
        const result = await client.salesSettings.updateMany({ where: { companyId, updatedAt: new Date(expectedUpdatedAt) }, data: changes });
        if (result.count !== 1) throw concurrencyConflict('sales settings', existing.updatedAt);
        const updated = await client.salesSettings.findUnique({ where: { companyId } });
        await entityChangeService?.record({
          schemaName: entitySchemas.companies, entityType: entityTypes.salesSettings, entityId: updated.id, companyId,
          operation: entityChangeOperations.update, context,
          oldValues: salesSettingsSnapshot(existing), newValues: salesSettingsSnapshot(updated),
        }, client);
        return updated;
      });
    },
  };
}
