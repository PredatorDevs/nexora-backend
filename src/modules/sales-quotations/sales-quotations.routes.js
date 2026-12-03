import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/http/responses.js';
import { auditActions } from '../audit/audit.constants.js';
import { createAudited, requestContext } from '../pricing/pricing-audit.js';
import { generateSalesQuotationPdf } from './sales-quotation-pdf.js';
import {
  createQuotationBody, productOptionsQuery, quotationIdParams, quotationsQuery, reasonBody, transitionBody, updateQuotationBody,
} from './sales-quotations.schemas.js';

export function createSalesQuotationsRouter(service, auditService, { renderPdf = generateSalesQuotationPdf } = {}) {
  const router = Router();
  const audited = createAudited(auditService);
  const company = (request) => request.tenant.companyId;
  const id = (request) => request.validated.params.quotationId;
  const options = (request) => ({ canOverride: (request.auth.companyPermissionCodes ?? []).includes('sales.override_price') });
  const audit = (request, action, operation, metadata) =>
    audited(request, 'sales_quotation', { action, resourceId: (value) => value.id, metadata }, operation);
  router.use(authenticate);
  router.get('/product-options', authorizeCompany('sales_quotations.read'), validate({ query: productOptionsQuery }), async (request, response) =>
    sendSuccess(response, await service.productOptions(company(request), request.validated.query)));
  router.get('/', authorizeCompany('sales_quotations.read'), validate({ query: quotationsQuery }), async (request, response) => {
    const result = await service.list(company(request), request.validated.query);
    return sendSuccess(response, result.quotations, { meta: { pagination: result.pagination } });
  });
  router.get('/:quotationId', authorizeCompany('sales_quotations.read'), validate({ params: quotationIdParams }), async (request, response) =>
    sendSuccess(response, await service.get(company(request), id(request))));
  router.get('/:quotationId/pdf', authorizeCompany('sales_quotations.read'), validate({ params: quotationIdParams }), async (request, response) => {
    const data = await service.pdfData(company(request), id(request));
    const buffer = Buffer.from(await renderPdf(data));
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="cotizacion-${data.quotation.code}.pdf"`,
      'Content-Length': buffer.length,
    });
    return response.send(buffer);
  });
  router.post('/', authorizeCompany('sales_quotations.create'), validate({ body: createQuotationBody }), async (request, response) =>
    sendSuccess(response, await audit(request, auditActions.salesQuotationCreated,
      () => service.create(company(request), request.validated.body, requestContext(request), options(request))), { statusCode: 201 }));
  router.patch('/:quotationId', authorizeCompany('sales_quotations.update'), validate({ params: quotationIdParams, body: updateQuotationBody }), async (request, response) =>
    sendSuccess(response, await audit(request, auditActions.salesQuotationUpdated,
      () => service.update(company(request), id(request), request.validated.body, requestContext(request), options(request)))));
  const transitions = [
    ['issue', 'sales_quotations.issue', transitionBody, auditActions.salesQuotationIssued],
    ['accept', 'sales_quotations.accept', transitionBody, auditActions.salesQuotationAccepted],
    ['reject', 'sales_quotations.reject', reasonBody, auditActions.salesQuotationRejected],
    ['cancel', 'sales_quotations.cancel', reasonBody, auditActions.salesQuotationCancelled],
  ];
  for (const [action, permission, body, auditAction] of transitions) {
    router.post(`/:quotationId/${action}`, authorizeCompany(permission), validate({ params: quotationIdParams, body }), async (request, response) =>
      sendSuccess(response, await audit(request, auditAction,
        () => service[action](company(request), id(request), request.validated.body, requestContext(request)),
        request.validated.body.reason ? { reason: request.validated.body.reason } : undefined)));
  }
  return router;
}
