import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';

/** Crea la lista predeterminada «General» si la empresa aún no tiene listas. */
export async function provisionDefaultPriceList(client, companyId, generateCode = generateBusinessCode) {
  const existing = await client.priceList.findFirst({ where: { companyId }, select: { id: true } });
  if (existing) return existing;
  const code = await generateCode(client, businessCodeEntities.priceList, { companyId });
  return client.priceList.create({
    data: { companyId, code, name: 'General', description: 'Lista predeterminada de la empresa.', isDefault: true },
    select: { id: true },
  });
}
