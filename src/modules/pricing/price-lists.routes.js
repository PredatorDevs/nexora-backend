import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/http/responses.js';
import { auditActions } from '../audit/audit.constants.js';
import { createAudited, requestContext } from './pricing-audit.js';
import {
  createPriceListBody, priceListDefaultBody, priceListIdParams, priceListStatusBody, priceListsQuery, updatePriceListBody,
} from './price-lists.schemas.js';

export function createPriceListsRouter(service, auditService) {
  const router = Router();
  const audited = createAudited(auditService);
  const id = (request) => request.validated.params.priceListId;
  const company = (request) => request.tenant.companyId;
  router.use(authenticate);
  router.get('/', authorizeCompany('price_lists.read'), validate({ query: priceListsQuery }), async (request, response) => {
    const result = await service.list(company(request), request.validated.query);
    return sendSuccess(response, result.priceLists, { meta: { pagination: result.pagination } });
  });
  router.get('/:priceListId', authorizeCompany('price_lists.read'), validate({ params: priceListIdParams }), async (request, response) =>
    sendSuccess(response, await service.get(company(request), id(request))));
  router.post('/', authorizeCompany('price_lists.create'), validate({ body: createPriceListBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'price_list', { action: auditActions.priceListCreated, resourceId: (value) => value.id },
      () => service.create(company(request), request.validated.body, requestContext(request))), { statusCode: 201 }));
  router.put('/:priceListId', authorizeCompany('price_lists.update'), validate({ params: priceListIdParams, body: updatePriceListBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'price_list', { action: auditActions.priceListUpdated, resourceId: id(request), metadata: { fields: Object.keys(request.validated.body) } },
      () => service.update(company(request), id(request), request.validated.body, requestContext(request)))));
  router.patch('/:priceListId/status', authorizeCompany('price_lists.change_status'), validate({ params: priceListIdParams, body: priceListStatusBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'price_list', { action: auditActions.priceListStatusChanged, resourceId: id(request), metadata: { isActive: request.validated.body.isActive } },
      () => service.changeStatus(company(request), id(request), request.validated.body, requestContext(request)))));
  router.patch('/:priceListId/default', authorizeCompany('price_lists.update'), validate({ params: priceListIdParams, body: priceListDefaultBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'price_list', { action: auditActions.priceListDefaultChanged, resourceId: id(request) },
      () => service.setDefault(company(request), id(request), request.validated.body, requestContext(request)))));
  return router;
}
