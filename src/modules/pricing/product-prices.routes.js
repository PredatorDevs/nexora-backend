import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/http/responses.js';
import { auditActions } from '../audit/audit.constants.js';
import { createAudited, requestContext } from './pricing-audit.js';
import {
  approveProductPriceBody, bulkApproveBody, bulkProposeBody, priceCatalogQuery, productPriceIdParams,
  productPricesQuery, proposeProductPriceBody, rejectProductPriceBody,
} from './product-prices.schemas.js';

export function createProductPricesRouter(service, auditService) {
  const router = Router();
  const audited = createAudited(auditService);
  const company = (request) => request.tenant.companyId;
  const id = (request) => request.validated.params.productPriceId;
  router.use(authenticate);
  router.get('/catalog', authorizeCompany('product_prices.read'), validate({ query: priceCatalogQuery }), async (request, response) => {
    const result = await service.catalog(company(request), request.validated.query);
    return sendSuccess(response, result.rows, { meta: { pagination: result.pagination, summary: result.summary } });
  });
  router.get('/', authorizeCompany('product_prices.read'), validate({ query: productPricesQuery }), async (request, response) => {
    const result = await service.list(company(request), request.validated.query);
    return sendSuccess(response, result.prices, { meta: { pagination: result.pagination } });
  });
  router.get('/:productPriceId', authorizeCompany('product_prices.read'), validate({ params: productPriceIdParams }), async (request, response) =>
    sendSuccess(response, await service.get(company(request), id(request))));
  router.post('/', authorizeCompany('product_prices.propose'), validate({ body: proposeProductPriceBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'product_price', {
      action: auditActions.productPriceProposed, resourceId: (value) => value.id,
      metadata: { priceListId: request.validated.body.priceListId, productId: request.validated.body.productId, confirmBelowCost: request.validated.body.confirmBelowCost },
    }, () => service.propose(company(request), request.validated.body, requestContext(request))), { statusCode: 201 }));
  router.post('/bulk', authorizeCompany('product_prices.propose'), validate({ body: bulkProposeBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'product_price', {
      action: auditActions.productPriceBulkProposed, resourceId: request.validated.body.priceListId,
      metadata: { ...request.validated.body },
    }, () => service.bulkPropose(company(request), request.validated.body, requestContext(request))), { statusCode: 201 }));
  router.post('/approve', authorizeCompany('product_prices.approve'), validate({ body: bulkApproveBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'product_price', {
      action: auditActions.productPriceApproved, resourceId: request.validated.body.items[0].id,
      metadata: { ids: request.validated.body.items.map((item) => item.id) },
    }, () => service.bulkApprove(company(request), request.validated.body, requestContext(request)))));
  router.post('/:productPriceId/approve', authorizeCompany('product_prices.approve'), validate({ params: productPriceIdParams, body: approveProductPriceBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'product_price', { action: auditActions.productPriceApproved, resourceId: id(request) },
      () => service.approve(company(request), id(request), request.validated.body, requestContext(request)))));
  router.post('/:productPriceId/reject', authorizeCompany('product_prices.approve'), validate({ params: productPriceIdParams, body: rejectProductPriceBody }), async (request, response) =>
    sendSuccess(response, await audited(request, 'product_price', { action: auditActions.productPriceRejected, resourceId: id(request) },
      () => service.reject(company(request), id(request), request.validated.body, requestContext(request)))));
  return router;
}
