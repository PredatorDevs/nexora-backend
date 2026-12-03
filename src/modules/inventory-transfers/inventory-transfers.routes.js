import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { createInventoryTransfersController } from './inventory-transfers.controller.js';
import {
  authorizeInventoryTransferBody, createInventoryRelocationBody, createInventoryTransferBody,
  dispatchInventoryTransferBody, inventoryTransferParams, inventoryTransferReasonBody,
  inventoryTransfersQuery, inventoryTransitQuery, receiveInventoryTransferBody,
  reportTransferDiscrepancyBody, resolveTransferDiscrepancyBody,
} from './inventory-transfers.schemas.js';

export function createInventoryTransfersRouter(service, auditService) {
  const router = Router();
  const controller = createInventoryTransfersController(service, auditService);
  const params = inventoryTransferParams;
  router.use(authenticate);
  router.get('/', authorizeCompany('inventory.read'), validate({ query: inventoryTransfersQuery }), controller.list);
  router.get('/transit', authorizeCompany('inventory.transit_read'), validate({ query: inventoryTransitQuery }), controller.transit);
  router.get('/:id', authorizeCompany('inventory.read'), validate({ params }), controller.get);
  router.post('/', authorizeCompany('inventory.transfers_create'), validate({ body: createInventoryTransferBody }), controller.create);
  router.post('/relocations', authorizeCompany('inventory.relocations_create'), validate({ body: createInventoryRelocationBody }), controller.relocate);
  router.post('/:id/authorize', authorizeCompany('inventory.transfers_authorize'), validate({ params, body: authorizeInventoryTransferBody }), controller.authorize);
  router.post('/:id/dispatch', authorizeCompany('inventory.transfers_dispatch'), validate({ params, body: dispatchInventoryTransferBody }), controller.dispatch);
  router.post('/:id/receive', authorizeCompany('inventory.transfers_receive'), validate({ params, body: receiveInventoryTransferBody }), controller.receive);
  router.post('/:id/discrepancies', authorizeCompany('inventory.transfers_receive'), validate({ params, body: reportTransferDiscrepancyBody }), controller.reportDiscrepancy);
  router.post('/:id/resolve', authorizeCompany('inventory.transfers_resolve'), validate({ params, body: resolveTransferDiscrepancyBody }), controller.resolveDiscrepancy);
  router.post('/:id/cancel', authorizeCompany('inventory.transfers_cancel'), validate({ params, body: inventoryTransferReasonBody }), controller.cancel);
  return router;
}
