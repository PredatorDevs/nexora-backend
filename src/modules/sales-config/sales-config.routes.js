import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/http/responses.js';
import { auditActions } from '../audit/audit.constants.js';
import { createAudited, requestContext } from '../pricing/pricing-audit.js';
import {
  createPointOfSaleBody, pointOfSaleIdParams, pointOfSaleStatusBody, pointsOfSaleQuery, sequenceParams,
  updatePointOfSaleBody, updateSequenceBody,
} from './points-of-sale.schemas.js';
import { updateSalesSettingsBody } from './sales-settings.js';

export function createSalesSettingsRouter(service, auditService) {
  const router = Router();
  const audited = createAudited(auditService);
  router.use(authenticate);
  router.get('/', authorizeCompany('sales_settings.read'), async (request, response) =>
    sendSuccess(response, await service.get(request.tenant.companyId)));
  router.put('/', authorizeCompany('sales_settings.update'), validate({ body: updateSalesSettingsBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'sales_settings', {
      action: auditActions.salesSettingsUpdated, resourceId: (value) => value.id,
      metadata: { fields: Object.keys(request.validated.body).filter((key) => key !== 'expectedUpdatedAt') },
    }, () => service.update(request.tenant.companyId, request.validated.body, requestContext(request)))));
  return router;
}

export function createPointsOfSaleRouter(service, auditService) {
  const router = Router();
  const audited = createAudited(auditService);
  const company = (request) => request.tenant.companyId;
  const id = (request) => request.validated.params.pointOfSaleId;
  router.use(authenticate);
  router.get('/', authorizeCompany('points_of_sale.read'), validate({ query: pointsOfSaleQuery }), async (request, response) => {
    const result = await service.list(company(request), request.validated.query);
    return sendSuccess(response, result.pointsOfSale, { meta: { pagination: result.pagination } });
  });
  router.get('/:pointOfSaleId', authorizeCompany('points_of_sale.read'), validate({ params: pointOfSaleIdParams }), async (request, response) =>
    sendSuccess(response, await service.get(company(request), id(request))));
  router.post('/', authorizeCompany('points_of_sale.create'), validate({ body: createPointOfSaleBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'point_of_sale', { action: auditActions.pointOfSaleCreated, resourceId: (value) => value.id },
      () => service.create(company(request), request.validated.body, requestContext(request))), { statusCode: 201 }));
  router.put('/:pointOfSaleId', authorizeCompany('points_of_sale.update'), validate({ params: pointOfSaleIdParams, body: updatePointOfSaleBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'point_of_sale', { action: auditActions.pointOfSaleUpdated, resourceId: id(request), metadata: { fields: Object.keys(request.validated.body) } },
      () => service.update(company(request), id(request), request.validated.body, requestContext(request)))));
  router.patch('/:pointOfSaleId/status', authorizeCompany('points_of_sale.change_status'), validate({ params: pointOfSaleIdParams, body: pointOfSaleStatusBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'point_of_sale', { action: auditActions.pointOfSaleStatusChanged, resourceId: id(request), metadata: { isActive: request.validated.body.isActive } },
      () => service.changeStatus(company(request), id(request), request.validated.body, requestContext(request)))));
  router.get('/:pointOfSaleId/sequences', authorizeCompany('points_of_sale.read'), validate({ params: pointOfSaleIdParams }), async (request, response) =>
    sendSuccess(response, await service.listSequences(company(request), id(request))));
  router.put('/:pointOfSaleId/sequences/:documentType', authorizeCompany('points_of_sale.update'), validate({ params: sequenceParams, body: updateSequenceBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'document_sequence', {
      action: auditActions.documentSequenceUpdated, resourceId: id(request),
      metadata: { documentType: request.validated.params.documentType, nextNumber: request.validated.body.nextNumber, prefix: request.validated.body.prefix },
    }, () => service.updateSequence(company(request), id(request), request.validated.params.documentType, request.validated.body, requestContext(request)))));
  return router;
}
