import { auditRequestContext } from '../../core/audit/request-context.js';

export const requestContext = (request) => ({
  actorUserId: request.auth.userId,
  requestId: request.id,
  companyId: request.tenant.companyId,
  membershipId: request.tenant.membershipId,
});

export function createAudited(auditService) {
  return (request, resourceType, event, operation) => auditService
    ? auditService.execute({
        actorUserId: request.auth.userId,
        resourceType,
        context: auditRequestContext(request),
        ...event,
        metadata: { companyId: request.tenant.companyId, ...event.metadata },
      }, operation)
    : Promise.resolve().then(operation);
}
