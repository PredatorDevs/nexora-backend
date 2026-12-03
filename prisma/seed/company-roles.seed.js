import { provisionFinalConsumer } from '../../src/modules/customers/final-consumer.js';
import { provisionDefaultPriceList } from '../../src/modules/pricing/default-price-list.js';
import { provisionSalesSettings } from '../../src/modules/sales-config/sales-settings.js';
import { provisionCompanyRoles } from '../../src/modules/company-access/company-role-templates.js';

export async function seedCompanyRoles(prisma) {
  const companies = await prisma.company.findMany({ select: { id: true } });
  for (const company of companies) {
    await prisma.$transaction(async (transaction) => {
      await provisionCompanyRoles(transaction, company.id);
      await provisionFinalConsumer(transaction, company.id);
      await provisionDefaultPriceList(transaction, company.id);
      await provisionSalesSettings(transaction, company.id);
    });
  }
  return companies.length;
}
