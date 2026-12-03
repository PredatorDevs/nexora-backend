import { auditRequestContext } from '../../core/audit/request-context.js';
import { sendSuccess } from '../../core/http/responses.js';

export function createInventoryTransfersController(service, auditService) {
  const context = (request) => ({ actorUserId: request.auth.userId });
  const audited = (request, action, operation, metadata = {}) => auditService ? auditService.execute({
    actorUserId: request.auth.userId, action, resourceType: 'inventory_transfer',
    resourceId: request.validated.params?.id ?? ((value) => value.id),
    context: auditRequestContext(request), metadata: { companyId: request.tenant.companyId, ...metadata },
  }, operation) : Promise.resolve().then(operation);
  const transition = (action, method, metadata) => async (request, response) => sendSuccess(response, await audited(
    request, action,
    () => service[method](request.tenant.companyId, request.validated.params.id, request.validated.body, context(request)),
    metadata?.(request),
  ));
  return {
    async list(request, response) {
      const result = await service.list(request.tenant.companyId, request.validated.query);
      return sendSuccess(response, result.transfers, { meta: { pagination: result.pagination } });
    },
    async get(request, response) {
      return sendSuccess(response, await service.get(request.tenant.companyId, request.validated.params.id));
    },
    async transit(request, response) {
      return sendSuccess(response, await service.transit(request.tenant.companyId, request.validated.query));
    },
    async create(request, response) {
      return sendSuccess(response, await audited(request, 'INVENTORY_TRANSFER.CREATED', () =>
        service.create(request.tenant.companyId, request.validated.body, context(request))), { statusCode: 201 });
    },
    async relocate(request, response) {
      return sendSuccess(response, await audited(request, 'INVENTORY_RELOCATION.CREATED', () =>
        service.relocate(request.tenant.companyId, request.validated.body, context(request))), { statusCode: 201 });
    },
    authorize: transition('INVENTORY_TRANSFER.AUTHORIZED', 'authorize', (request) => ({
      vehicleId: request.validated.body.vehicleId, driverEmployeeId: request.validated.body.driverEmployeeId,
    })),
    dispatch: transition('INVENTORY_TRANSFER.DISPATCHED', 'dispatch'),
    receive: transition('INVENTORY_TRANSFER.RECEIVED', 'receive', (request) => ({ lines: request.validated.body.lines })),
    reportDiscrepancy: transition('INVENTORY_TRANSFER.DISCREPANCY_REPORTED', 'reportDiscrepancy', (request) => ({ lines: request.validated.body.lines })),
    resolveDiscrepancy: transition('INVENTORY_TRANSFER.DISCREPANCY_RESOLVED', 'resolveDiscrepancy'),
    cancel: transition('INVENTORY_TRANSFER.CANCELLED', 'cancel'),
  };
}
