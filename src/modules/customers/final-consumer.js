import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';

export const finalConsumerName = 'Consumidor final';

/** RN-CLI-003: crea (una sola vez) el cliente genérico "Consumidor final" de la empresa. */
export async function provisionFinalConsumer(client, companyId, generateCode = generateBusinessCode) {
  const existing = await client.customer.findFirst({ where: { companyId, isFinalConsumer: true }, select: { id: true } });
  if (existing) return existing;
  const company = await client.company.findUnique({ where: { id: companyId }, select: { countryId: true } });
  const code = await generateCode(client, businessCodeEntities.customer, { companyId });
  return client.customer.create({
    data: {
      companyId, code, isFinalConsumer: true, personType: 'NATURAL',
      legalName: finalConsumerName, taxpayerType: 'NONE', countryId: company.countryId,
    },
    select: { id: true },
  });
}
