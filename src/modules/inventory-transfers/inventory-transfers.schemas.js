import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';

const nullableText = z.string().trim().min(1).max(5000).nullable().optional();
export const transferStatuses = [
  'DRAFT', 'AUTHORIZED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'WITH_DISCREPANCY', 'CANCELLED',
];
const positiveId = z.number().int().positive();
const lineQuantity = z.coerce.number().min(0).max(1e14);
export const inventoryTransfersQuery = createListQuerySchema([
  'createdAt', 'code', 'status', 'dispatchedAt', 'receivedAt',
]).extend({
  status: z.enum(transferStatuses).optional(),
  transferType: z.enum(['TRANSFER', 'RELOCATION']).optional(),
  vehicleId: z.coerce.number().int().positive().optional(),
  sourceWarehouseId: z.coerce.number().int().positive().optional(),
  destinationWarehouseId: z.coerce.number().int().positive().optional(),
});
export const inventoryTransferParams = z.object({ id: z.coerce.number().int().positive() });
export const createInventoryTransferBody = z.object({
  sourceWarehouseId: z.number().int().positive(),
  destinationWarehouseId: z.number().int().positive(),
  vehicleId: positiveId.nullable().optional(),
  driverEmployeeId: positiveId.nullable().optional(),
  transferDate: z.string().datetime().optional(),
  notes: nullableText,
  details: z.array(z.object({
    inventoryLotId: z.number().int().positive(),
    sourceLocationId: z.number().int().positive(),
    destinationLocationId: z.number().int().positive(),
    quantity: z.coerce.number().positive().max(1e14),
    notes: nullableText,
  })).min(1).max(500),
}).superRefine((value, context) => {
  if (value.sourceWarehouseId === value.destinationWarehouseId)
    context.addIssue({ code: 'custom', path: ['destinationWarehouseId'], message: 'El almacén destino debe ser diferente al origen.' });
  const keys = new Set();
  value.details.forEach((item, index) => {
    const key = `${item.inventoryLotId}:${item.sourceLocationId}:${item.destinationLocationId}`;
    if (keys.has(key)) context.addIssue({ code: 'custom', path: ['details', index], message: 'La misma combinación de lote y ubicaciones no puede repetirse.' });
    keys.add(key);
  });
});
export const inventoryTransferTransitionBody = z.object({ expectedUpdatedAt: z.string().datetime() });
export const inventoryTransferReasonBody = inventoryTransferTransitionBody.extend({
  reason: z.string().trim().min(3).max(5000),
});
const uniqueLines = (value, context) => {
  const ids = new Set();
  value.lines?.forEach((line, index) => {
    if (ids.has(line.detailId)) context.addIssue({ code: 'custom', path: ['lines', index], message: 'Cada línea del traslado puede indicarse una sola vez.' });
    ids.add(line.detailId);
  });
};
export const authorizeInventoryTransferBody = inventoryTransferTransitionBody.extend({
  vehicleId: positiveId.optional(),
  driverEmployeeId: positiveId.optional(),
});
/** Sin `lines` se despacha la cantidad solicitada de cada línea. */
export const dispatchInventoryTransferBody = inventoryTransferTransitionBody.extend({
  lines: z.array(z.object({ detailId: positiveId, quantity: lineQuantity })).min(1).max(500).optional(),
}).superRefine(uniqueLines);
export const receiveInventoryTransferBody = inventoryTransferTransitionBody.extend({
  lines: z.array(z.object({ detailId: positiveId, quantity: lineQuantity, notes: nullableText })).min(1).max(500),
}).superRefine(uniqueLines);
export const reportTransferDiscrepancyBody = inventoryTransferReasonBody.extend({
  lines: z.array(z.object({
    detailId: positiveId, quantity: lineQuantity,
    type: z.enum(['SHORTAGE', 'DAMAGE']), notes: nullableText,
  })).min(1).max(500),
}).superRefine(uniqueLines);
export const resolveTransferDiscrepancyBody = inventoryTransferTransitionBody.extend({
  notes: z.string().trim().min(3).max(5000),
});
export const inventoryTransitQuery = z.object({
  vehicleId: z.coerce.number().int().positive().optional(),
});

export const createInventoryRelocationBody = z.object({
  warehouseId: z.number().int().positive(),
  reason: z.string().trim().min(3).max(500),
  notes: nullableText,
  details: z.array(z.object({
    inventoryLotId: z.number().int().positive(),
    sourceLocationId: z.number().int().positive(),
    destinationLocationId: z.number().int().positive(),
    quantity: z.coerce.number().positive().max(1e14),
    notes: nullableText,
  }).superRefine((item, context) => {
    if (item.sourceLocationId === item.destinationLocationId)
      context.addIssue({ code: 'custom', path: ['destinationLocationId'], message: 'La ubicación destino debe ser diferente al origen.' });
  })).min(1).max(500),
}).superRefine((value, context) => {
  const keys = new Set();
  value.details.forEach((item, index) => {
    const key = `${item.inventoryLotId}:${item.sourceLocationId}:${item.destinationLocationId}`;
    if (keys.has(key)) context.addIssue({ code: 'custom', path: ['details', index], message: 'La misma combinación de lote y ubicaciones no puede repetirse.' });
    keys.add(key);
  });
});
