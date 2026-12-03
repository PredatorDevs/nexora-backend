import { auditRequestContext } from '../../core/audit/request-context.js';
import { sendSuccess } from '../../core/http/responses.js';
import { auditActions } from '../audit/audit.constants.js';

export function createCustomersController(service, auditService) {
  const context = (request) => ({
    actorUserId: request.auth.userId,
    requestId: request.id,
    companyId: request.tenant.companyId,
    membershipId: request.tenant.membershipId,
  });
  const audited = (request, resourceType, event, operation) => auditService
    ? auditService.execute({
        actorUserId: request.auth.userId,
        resourceType,
        context: auditRequestContext(request),
        ...event,
        metadata: { companyId: request.tenant.companyId, ...event.metadata },
      }, operation)
    : Promise.resolve().then(operation);
  return {
    async list(request, response) {
      const result = await service.list(request.tenant.companyId, request.validated.query);
      return sendSuccess(response, result.customers, { meta: { pagination: result.pagination } });
    },
    async finalConsumer(request, response) {
      return sendSuccess(response, await service.getFinalConsumer(request.tenant.companyId));
    },
    async get(request, response) {
      return sendSuccess(response, await service.get(request.tenant.companyId, request.validated.params.customerId));
    },
    async create(request, response) {
      return sendSuccess(response, await audited(request, 'customer', {
        action: auditActions.customerCreated,
        resourceId: (value) => value.id,
      }, () => service.create(request.tenant.companyId, request.validated.body, context(request))), { statusCode: 201 });
    },
    async update(request, response) {
      return sendSuccess(response, await audited(request, 'customer', {
        action: auditActions.customerUpdated,
        resourceId: request.validated.params.customerId,
        metadata: { fields: Object.keys(request.validated.body) },
      }, () => service.update(request.tenant.companyId, request.validated.params.customerId, request.validated.body, context(request))));
    },
    async changeStatus(request, response) {
      return sendSuccess(response, await audited(request, 'customer', {
        action: auditActions.customerStatusChanged,
        resourceId: request.validated.params.customerId,
        metadata: { isActive: request.validated.body.isActive },
      }, () => service.changeStatus(request.tenant.companyId, request.validated.params.customerId, request.validated.body, context(request))));
    },
    async listContacts(request, response) {
      const result = await service.listContacts(
        request.tenant.companyId,
        request.validated.params.customerId,
        request.validated.query,
      );
      return sendSuccess(response, result.contacts, { meta: { pagination: result.pagination } });
    },
    async getContact(request, response) {
      const { customerId, contactId } = request.validated.params;
      return sendSuccess(response, await service.getContact(request.tenant.companyId, customerId, contactId));
    },
    async createContact(request, response) {
      const { customerId } = request.validated.params;
      return sendSuccess(response, await audited(request, 'customer_contact', {
        action: auditActions.customerContactCreated,
        resourceId: (value) => value.id,
        metadata: { customerId },
      }, () => service.createContact(request.tenant.companyId, customerId, request.validated.body, context(request))), { statusCode: 201 });
    },
    async updateContact(request, response) {
      const { customerId, contactId } = request.validated.params;
      return sendSuccess(response, await audited(request, 'customer_contact', {
        action: auditActions.customerContactUpdated,
        resourceId: contactId,
        metadata: { customerId, fields: Object.keys(request.validated.body) },
      }, () => service.updateContact(request.tenant.companyId, customerId, contactId, request.validated.body, context(request))));
    },
    async changeContactStatus(request, response) {
      const { customerId, contactId } = request.validated.params;
      return sendSuccess(response, await audited(request, 'customer_contact', {
        action: auditActions.customerContactStatusChanged,
        resourceId: contactId,
        metadata: { customerId, isActive: request.validated.body.isActive },
      }, () => service.changeContactStatus(request.tenant.companyId, customerId, contactId, request.validated.body, context(request))));
    },
    async setPrimaryContact(request, response) {
      const { customerId, contactId } = request.validated.params;
      return sendSuccess(response, await audited(request, 'customer_contact', {
        action: auditActions.customerContactPrimaryChanged,
        resourceId: contactId,
        metadata: { customerId },
      }, () => service.setPrimaryContact(request.tenant.companyId, customerId, contactId, request.validated.body, context(request))));
    },
  };
}
