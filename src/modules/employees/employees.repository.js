import { activeTransferStatuses } from '../inventory-transfers/inventory-transfers.repository.js';

export const employeeSelect = {
  id: true, companyId: true, code: true, firstNames: true, lastNames: true,
  dui: true, email: true, phone: true, jobTitle: true, branchId: true,
  isDriver: true, driverLicenseNumber: true, driverLicenseExpiresAt: true,
  membershipId: true, isActive: true, createdAt: true, updatedAt: true,
  branch: { select: { id: true, code: true, name: true, status: true } },
  membership: { select: { id: true, status: true, user: { select: { id: true, displayName: true, email: true } } } },
};

export function createEmployeesRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, search, branchId, isDriver, isActive, sortBy, sortOrder }) {
      const where = {
        companyId,
        ...(branchId ? { branchId } : {}),
        ...(isDriver === undefined ? {} : { isDriver }),
        ...(isActive === undefined ? {} : { isActive }),
        ...(search ? { OR: [
          { code: { contains: search } },
          { firstNames: { contains: search } },
          { lastNames: { contains: search } },
          { dui: { contains: search } },
        ] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.employee.findMany({ where, select: employeeSelect, skip: (page - 1) * pageSize, take: pageSize, orderBy: { [sortBy]: sortOrder } }),
        prisma.employee.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.employee.findFirst({ where: { id, companyId }, select: employeeSelect });
    },
    findBranch(companyId, branchId, client = prisma) {
      return client.branch.findFirst({ where: { id: branchId, companyId }, select: { id: true, status: true } });
    },
    findMembership(companyId, membershipId, client = prisma) {
      return client.companyMembership.findFirst({ where: { id: membershipId, companyId }, select: { id: true, status: true } });
    },
    findConflicts(companyId, { dui, membershipId }, excludeId, client = prisma) {
      const not = excludeId ? { NOT: { id: excludeId } } : {};
      return Promise.all([
        dui ? client.employee.findFirst({ where: { companyId, dui, ...not }, select: { id: true, code: true } }) : null,
        membershipId ? client.employee.findFirst({ where: { companyId, membershipId, ...not }, select: { id: true, code: true } }) : null,
      ]).then(([duiOwner, membershipOwner]) => ({ duiOwner, membershipOwner }));
    },
    countActiveTransfersAsDriver(companyId, employeeId, client = prisma) {
      return client.inventoryTransfer.count({
        where: { companyId, driverEmployeeId: employeeId, status: { in: [...activeTransferStatuses] } },
      });
    },
    countActiveVehiclesResponsible(companyId, employeeId, client = prisma) {
      return client.vehicle.count({ where: { companyId, responsibleEmployeeId: employeeId, isActive: true } });
    },
    create(companyId, data, client = prisma) {
      return client.employee.create({ data: { companyId, ...data }, select: employeeSelect });
    },
    async update(companyId, id, expectedUpdatedAt, data, client = prisma) {
      const result = await client.employee.updateMany({ where: { id, companyId, updatedAt: expectedUpdatedAt }, data });
      return result.count === 1 ? this.find(companyId, id, client) : null;
    },
  };
}
