import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/http/responses.js';
import { auditActions } from '../audit/audit.constants.js';
import { createAudited, requestContext } from '../pricing/pricing-audit.js';
import { generateSalePdf } from './sale-pdf.js';
import {
  confirmSaleBody, convertQuotationBody, createSaleBody, deliverSaleBody, productOptionsQuery, quotationParams,
  reasonBody, saleIdParams, salesQuery, updateSaleBody,
} from './sales.schemas.js';

/** BigInt (correlativo, movimiento) a texto para JSON. */
export const serialize = (value) => JSON.parse(JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? item.toString() : item)));
const costFields = ['costTotal', 'unitCost'];
/** Sin `sales.view_costs` se ocultan costos de venta y de entrega. */
export function hideCosts(sale) {
  if (!sale || typeof sale !== 'object') return sale;
  const strip = (item) => Object.fromEntries(Object.entries(item).filter(([key]) => !costFields.includes(key) && key !== 'totalCost'));
  return {
    ...strip(sale),
    ...(sale.details ? { details: sale.details.map(strip) } : {}),
    ...(sale.deliveries ? { deliveries: sale.deliveries.map((delivery) => ({ ...strip(delivery), details: delivery.details?.map(strip) })) } : {}),
  };
}

export function createSalesRouter(service, auditService, { renderPdf = generateSalePdf } = {}) {
  const router = Router();
  const audited = createAudited(auditService);
  const company = (request) => request.tenant.companyId;
  const id = (request) => request.validated.params.saleId;
  const codes = (request) => request.auth.companyPermissionCodes ?? [];
  const options = (request) => ({ canOverride: codes(request).includes('sales.override_price') });
  const view = (request, sale) => serialize(codes(request).includes('sales.view_costs') ? sale : hideCosts(sale));
  const audit = (request, action, operation, metadata) =>
    audited(request, 'sale', { action, resourceId: (value) => value.id, metadata }, operation);
  router.use(authenticate);
  router.get('/product-options', authorizeCompany('sales.read'), validate({ query: productOptionsQuery }), async (request, response) =>
    sendSuccess(response, await service.productOptions(company(request), request.validated.query)));
  router.get('/', authorizeCompany('sales.read'), validate({ query: salesQuery }), async (request, response) => {
    const result = await service.list(company(request), request.validated.query);
    return sendSuccess(response, result.sales.map((sale) => view(request, sale)), { meta: { pagination: result.pagination } });
  });
  router.get('/:saleId', authorizeCompany('sales.read'), validate({ params: saleIdParams }), async (request, response) =>
    sendSuccess(response, view(request, await service.get(company(request), id(request)))));
  router.get('/:saleId/pdf', authorizeCompany('sales.read'), validate({ params: saleIdParams }), async (request, response) => {
    const data = await service.pdfData(company(request), id(request));
    const buffer = Buffer.from(await renderPdf(data));
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="venta-${data.sale.code}.pdf"`,
      'Content-Length': buffer.length,
    });
    return response.send(buffer);
  });
  router.post('/', authorizeCompany('sales.create'), validate({ body: createSaleBody }), async (request, response) =>
    sendSuccess(response, view(request, await audit(request, auditActions.saleCreated,
      () => service.create(company(request), request.validated.body, requestContext(request), options(request)))), { statusCode: 201 }));
  router.post('/from-quotation/:quotationId', authorizeCompany('sales_quotations.convert'), authorizeCompany('sales.create'),
    validate({ params: quotationParams, body: convertQuotationBody }), async (request, response) =>
      sendSuccess(response, view(request, await audit(request, auditActions.salesQuotationConverted,
        () => service.convertQuotation(company(request), request.validated.params.quotationId, request.validated.body, requestContext(request), options(request)),
        { quotationId: request.validated.params.quotationId })), { statusCode: 201 }));
  router.patch('/:saleId', authorizeCompany('sales.create'), validate({ params: saleIdParams, body: updateSaleBody }), async (request, response) =>
    sendSuccess(response, view(request, await audit(request, auditActions.saleUpdated,
      () => service.update(company(request), id(request), request.validated.body, requestContext(request), options(request))))));
  const transitions = [
    ['confirm', 'sales.confirm', confirmSaleBody, auditActions.saleConfirmed],
    ['deliver', 'sales.deliver', deliverSaleBody, auditActions.saleDelivered],
    ['cancel', 'sales.cancel', reasonBody, auditActions.saleCancelled],
    ['void', 'sales.void', reasonBody, auditActions.saleVoided],
  ];
  for (const [action, permission, body, auditAction] of transitions) {
    router.post(`/:saleId/${action}`, authorizeCompany(permission), validate({ params: saleIdParams, body }), async (request, response) =>
      sendSuccess(response, view(request, await audit(request, auditAction,
        () => service[action](company(request), id(request), request.validated.body, requestContext(request)),
        request.validated.body.reason ? { reason: request.validated.body.reason } : undefined))));
  }
  return router;
}
