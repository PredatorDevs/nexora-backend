function iso(value) {
  return value instanceof Date ? value.toISOString() : value;
}

export function userSnapshot(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
    securityVersion: user.securityVersion,
    mustChangePassword: user.mustChangePassword,
    roleCodes: user.roles?.map(({ role }) => role.code).sort() ?? [],
    createdAt: iso(user.createdAt),
    updatedAt: iso(user.updatedAt),
  };
}

export function roleSnapshot(role) {
  if (!role) return null;
  return {
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissionCodes:
      role.permissions?.map(({ permission }) => permission.code).sort() ?? [],
    createdAt: iso(role.createdAt),
    updatedAt: iso(role.updatedAt),
  };
}

export function companySnapshot(company) {
  if (!company) return null;
  return {
    id: company.id,
    code: company.code,
    legalName: company.legalName,
    commercialName: company.commercialName,
    nit: company.nit,
    nrc: company.nrc,
    countryId: company.countryId,
    departmentId: company.departmentId,
    municipalityId: company.municipalityId,
    districtId: company.districtId,
    foreignAdministrativeArea: company.foreignAdministrativeArea,
    foreignLocality: company.foreignLocality,
    addressLine: company.addressLine,
    phone: company.phone,
    email: company.email,
    website: company.website,
    logoStorageKey: company.logoStorageKey,
    status: company.status,
    defaultCurrencyCode: company.defaultCurrencyCode,
    timezone: company.timezone,
    locale: company.locale,
    economicActivities:
      company.economicActivities?.map(({ type, economicActivity }) => ({
        type,
        economicActivityId: economicActivity.id,
      })) ?? [],
    createdAt: iso(company.createdAt),
    updatedAt: iso(company.updatedAt),
  };
}

export function companyMembershipSnapshot(membership) {
  if (!membership) return null;
  return {
    id: membership.id,
    companyId: membership.companyId,
    userId: membership.userId,
    status: membership.status,
    securityVersion: membership.securityVersion,
    roleCodes: membership.roles?.map(({ role }) => role.code).sort() ?? [],
    joinedAt: iso(membership.joinedAt),
    createdAt: iso(membership.createdAt),
    updatedAt: iso(membership.updatedAt),
  };
}

export function companyRoleSnapshot(role) {
  if (!role) return null;
  return {
    id: role.id,
    companyId: role.companyId,
    code: role.code,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissionCodes:
      role.permissions?.map(({ permission }) => permission.code).sort() ?? [],
    createdAt: iso(role.createdAt),
    updatedAt: iso(role.updatedAt),
  };
}

export function branchSnapshot(branch) {
  if (!branch) return null;
  return {
    id: branch.id,
    companyId: branch.companyId,
    code: branch.code,
    name: branch.name,
    isHeadquarters: branch.isHeadquarters,
    countryId: branch.countryId,
    departmentId: branch.departmentId,
    municipalityId: branch.municipalityId,
    districtId: branch.districtId,
    foreignAdministrativeArea: branch.foreignAdministrativeArea,
    foreignLocality: branch.foreignLocality,
    addressLine: branch.addressLine,
    phone: branch.phone,
    email: branch.email,
    status: branch.status,
    createdAt: iso(branch.createdAt),
    updatedAt: iso(branch.updatedAt),
  };
}

export function warehouseCategorySnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    code: value.code,
    name: value.name,
    description: value.description,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function warehouseSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    branchId: value.branchId,
    warehouseCategoryId: value.warehouseCategoryId,
    code: value.code,
    name: value.name,
    description: value.description,
    locationSeparator: value.locationSeparator,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function locationSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    warehouseId: value.warehouseId,
    code: value.code,
    aisle: value.aisle,
    rack: value.rack,
    level: value.level,
    position: value.position,
    capacity: value.capacity?.toString() ?? null,
    capacityUnit: value.capacityUnit,
    notes: value.notes,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function supplierSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    code: value.code,
    name: value.name,
    nit: value.nit,
    nrc: value.nrc,
    countryId: value.countryId,
    departmentId: value.departmentId,
    municipalityId: value.municipalityId,
    districtId: value.districtId,
    foreignAdministrativeArea: value.foreignAdministrativeArea,
    foreignLocality: value.foreignLocality,
    addressLine: value.addressLine,
    phone: value.phone,
    email: value.email,
    website: value.website,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function supplierContactSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    supplierId: value.supplierId,
    fullName: value.fullName,
    jobTitle: value.jobTitle,
    department: value.department,
    phone: value.phone,
    email: value.email,
    isPrimary: value.isPrimary,
    validFrom: iso(value.validFrom),
    validUntil: iso(value.validUntil),
    notes: value.notes,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function brandSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    code: value.code,
    name: value.name,
    description: value.description,
    website: value.website,
    logoStorageKey: value.logoStorageKey,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function productCategorySnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    parentCategoryId: value.parentCategoryId,
    code: value.code,
    name: value.name,
    description: value.description,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function productUnitSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    measurementUnitId: value.measurementUnitId,
    code: value.code,
    name: value.name,
    type: value.type,
    description: value.description,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function productSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    uuid: value.uuid,
    companyId: value.companyId,
    productCategoryId: value.productCategoryId,
    brandId: value.brandId,
    purchaseUnitId: value.purchaseUnitId,
    saleUnitId: value.saleUnitId,
    sku: value.sku,
    originalCode: value.originalCode,
    internalCode: value.internalCode,
    name: value.name,
    size: value.size,
    dimensions: value.dimensions,
    description: value.description,
    presentation: value.presentation,
    purchaseToSaleFactor: value.purchaseToSaleFactor?.toString() ?? null,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function productImageSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    productId: value.productId,
    storageKey: value.storageKey,
    altText: value.altText,
    caption: value.caption,
    sortOrder: value.sortOrder,
    isPrimary: value.isPrimary,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function purchaseRequestSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    uuid: value.uuid,
    companyId: value.companyId,
    code: value.code,
    requestType: value.requestType,
    consolidatedIntoId: value.consolidatedIntoId,
    consolidatedAt: iso(value.consolidatedAt),
    consolidatedByUserId: value.consolidatedByUserId,
    branchId: value.branchId,
    warehouseId: value.warehouseId,
    requestedByUserId: value.requestedByUserId,
    requestDate: iso(value.requestDate),
    requiredDate: iso(value.requiredDate),
    justification: value.justification,
    status: value.status,
    notes: value.notes,
    submittedAt: iso(value.submittedAt),
    approvedAt: iso(value.approvedAt),
    approvedByUserId: value.approvedByUserId,
    rejectedAt: iso(value.rejectedAt),
    rejectedByUserId: value.rejectedByUserId,
    rejectionReason: value.rejectionReason,
    cancelledAt: iso(value.cancelledAt),
    cancelledByUserId: value.cancelledByUserId,
    cancellationReason: value.cancellationReason,
    details: value.details?.map((detail) => ({
      lineNumber: detail.lineNumber,
      productId: detail.productId,
      productUnitId: detail.productUnitId,
      quantity: detail.quantity?.toString(),
      description: detail.description,
      notes: detail.notes,
    })),
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function expenseTypeSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    code: value.code,
    name: value.name,
    description: value.description,
    isActive: value.isActive,
    landedCostCategory: value.landedCostCategory,
    defaultAllocationMethod: value.defaultAllocationMethod,
    isCapitalizable: value.isCapitalizable,
    isRecoverableTax: value.isRecoverableTax,
    isCifComponent: value.isCifComponent,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function purchaseQuotationSnapshot(value) {
  if (!value) return null;
  const decimal = (item) => item?.toString() ?? null;
  return {
    id: value.id,
    uuid: value.uuid,
    companyId: value.companyId,
    code: value.code,
    supplierId: value.supplierId,
    supplierContactId: value.supplierContactId,
    supplierQuotationNumber: value.supplierQuotationNumber,
    quotationDate: iso(value.quotationDate),
    validUntil: iso(value.validUntil),
    currencyCode: value.currencyCode,
    exchangeRate: decimal(value.exchangeRate),
    exchangeRateDate: iso(value.exchangeRateDate),
    paymentTerms: value.paymentTerms,
    deliveryDays: value.deliveryDays,
    subtotal: decimal(value.subtotal),
    discount: decimal(value.discount),
    tax: decimal(value.tax),
    total: decimal(value.total),
    costingMode: value.costingMode,
    status: value.status,
    notes: value.notes,
    registeredByUserId: value.registeredByUserId,
    receivedAt: iso(value.receivedAt),
    underReviewAt: iso(value.underReviewAt),
    cancelledAt: iso(value.cancelledAt),
    cancelledByUserId: value.cancelledByUserId,
    cancellationReason: value.cancellationReason,
    selectedAt: iso(value.selectedAt),
    selectedByUserId: value.selectedByUserId,
    selectionReason: value.selectionReason,
    rejectedAt: iso(value.rejectedAt),
    rejectedByUserId: value.rejectedByUserId,
    rejectionReason: value.rejectionReason,
    details: value.details?.map((detail) => ({
      lineNumber: detail.lineNumber,
      productId: detail.productId,
      productUnitId: detail.productUnitId,
      quantity: decimal(detail.quantity),
      unitPrice: decimal(detail.unitPrice),
      grossAmount: decimal(detail.grossAmount),
      discountRate: decimal(detail.discountRate),
      discountAmount: decimal(detail.discountAmount),
      subtotal: decimal(detail.subtotal),
      taxRate: decimal(detail.taxRate),
      taxAmount: decimal(detail.taxAmount),
      total: decimal(detail.total),
      deliveryDays: detail.deliveryDays,
      availableQuantity: decimal(detail.availableQuantity),
      notes: detail.notes,
    })),
    requestLinks: value.requestLinks?.map((link) => ({
      purchaseRequestId: link.purchaseRequestId,
      decidedAt: iso(link.decidedAt),
      decidedByUserId: link.decidedByUserId,
      decisionReason: link.decisionReason,
      details: link.details?.map((detail) => ({
        purchaseQuotationDetailId: detail.purchaseQuotationDetailId,
        purchaseRequestDetailId: detail.purchaseRequestDetailId,
        quantity: decimal(detail.quantity),
        awardedQuantity: decimal(detail.awardedQuantity),
      })),
    })),
    expenses: value.expenses?.map((expense) => ({
      lineNumber: expense.lineNumber,
      expenseTypeId: expense.expenseTypeId,
      description: expense.description,
      amount: decimal(expense.amount),
    })),
    expenseTotal: decimal(value.expenseTotal),
    grandTotal: decimal(value.grandTotal),
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function purchaseOrderSnapshot(value) {
  if (!value) return null;
  const decimal = (item) => item?.toString() ?? null;
  return {
    id: value.id,
    uuid: value.uuid,
    companyId: value.companyId,
    code: value.code,
    supplierId: value.supplierId,
    supplierContactId: value.supplierContactId,
    branchId: value.branchId,
    warehouseId: value.warehouseId,
    purchaseQuotationId: value.purchaseQuotationId,
    createdByUserId: value.createdByUserId,
    orderDate: iso(value.orderDate),
    expectedDate: iso(value.expectedDate),
    currencyCode: value.currencyCode,
    exchangeRate: decimal(value.exchangeRate),
    paymentTerms: value.paymentTerms,
    subtotal: decimal(value.subtotal),
    discount: decimal(value.discount),
    tax: decimal(value.tax),
    additionalExpenses: decimal(value.additionalExpenses),
    total: decimal(value.total),
    status: value.status,
    notes: value.notes,
    expenses: value.expenses?.map((expense) => ({
      id: expense.id,
      lineNumber: expense.lineNumber,
      expenseTypeId: expense.expenseTypeId,
      description: expense.description,
      amount: decimal(expense.amount),
      isCostable: expense.isCostable,
      documents: expense.documents?.map((document) => ({
        id: document.id,
        storageKey: document.storageKey,
        originalFileName: document.originalFileName,
        contentType: document.contentType,
        sizeBytes: document.sizeBytes,
      })),
    })),
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function purchaseSnapshot(value) {
  if (!value) return null;
  const decimal = (item) => item?.toString() ?? null;
  return {
    id: value.id,
    uuid: value.uuid,
    companyId: value.companyId,
    code: value.code,
    purchaseOrderId: value.purchaseOrderId,
    supplierId: value.supplierId,
    branchId: value.branchId,
    warehouseId: value.warehouseId,
    receivedByUserId: value.receivedByUserId,
    purchaseDate: iso(value.purchaseDate),
    supplierInvoiceNumber: value.supplierInvoiceNumber,
    supplierInvoiceDate: iso(value.supplierInvoiceDate),
    currencyCode: value.currencyCode,
    exchangeRate: decimal(value.exchangeRate),
    exchangeRateDate: iso(value.exchangeRateDate),
    subtotal: decimal(value.subtotal),
    discount: decimal(value.discount),
    tax: decimal(value.tax),
    total: decimal(value.total),
    status: value.status,
    notes: value.notes,
    receivedAt: iso(value.receivedAt),
    verifiedAt: iso(value.verifiedAt),
    verifiedByUserId: value.verifiedByUserId,
    cancelledAt: iso(value.cancelledAt),
    cancelledByUserId: value.cancelledByUserId,
    cancellationReason: value.cancellationReason,
    closedAt: iso(value.closedAt),
    details: value.details?.map((detail) => ({
      lineNumber: detail.lineNumber,
      purchaseOrderDetailId: detail.purchaseOrderDetailId,
      productId: detail.productId,
      productUnitId: detail.productUnitId,
      quantityOrdered: decimal(detail.quantityOrdered),
      quantityReceived: decimal(detail.quantityReceived),
      unitPrice: decimal(detail.unitPrice),
      grossAmount: decimal(detail.grossAmount),
      discountRate: decimal(detail.discountRate),
      discountAmount: decimal(detail.discountAmount),
      subtotal: decimal(detail.subtotal),
      taxRate: decimal(detail.taxRate),
      taxAmount: decimal(detail.taxAmount),
      total: decimal(detail.total),
      notes: detail.notes,
    })),
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function retaceoSnapshot(value) {
  if (!value) return null;
  const decimal = (item) => item?.toString() ?? null;
  return {
    id: value.id,
    uuid: value.uuid,
    companyId: value.companyId,
    code: value.code,
    purchaseId: value.purchaseId,
    supplierId: value.supplierId,
    originCountryId: value.originCountryId,
    retaceoDate: iso(value.retaceoDate),
    currencyCode: value.currencyCode,
    exchangeRate: decimal(value.exchangeRate),
    importInvoiceNumber: value.importInvoiceNumber,
    importInvoiceDate: iso(value.importInvoiceDate),
    importPolicyNumber: value.importPolicyNumber,
    importPolicyDate: iso(value.importPolicyDate),
    status: value.status,
    totalFob: decimal(value.totalFob),
    totalCif: decimal(value.totalCif),
    totalCapitalizableCosts: decimal(value.totalCapitalizableCosts),
    totalRecoverableTaxes: decimal(value.totalRecoverableTaxes),
    totalLandedCost: decimal(value.totalLandedCost),
    notes: value.notes,
    calculationVersion: value.calculationVersion,
    calculatedAt: iso(value.calculatedAt),
    calculatedByUserId: value.calculatedByUserId,
    verifiedAt: iso(value.verifiedAt),
    verifiedByUserId: value.verifiedByUserId,
    closedAt: iso(value.closedAt),
    closedByUserId: value.closedByUserId,
    cancelledAt: iso(value.cancelledAt),
    cancelledByUserId: value.cancelledByUserId,
    cancellationReason: value.cancellationReason,
    details: value.details?.map((detail) => ({
      id: detail.id,
      purchaseDetailId: detail.purchaseDetailId,
      productId: detail.productId,
      productUnitId: detail.productUnitId,
      quantity: decimal(detail.quantity),
      weight: decimal(detail.weight),
      volume: decimal(detail.volume),
      fobTotal: decimal(detail.fobTotal),
      totalCost: decimal(detail.totalCost),
      unitCost: decimal(detail.unitCost),
    })),
    costs: value.costs?.map((cost) => ({
      id: cost.id,
      expenseTypeId: cost.expenseTypeId,
      purchaseOrderExpenseId: cost.purchaseOrderExpenseId,
      originalAmount: decimal(cost.originalAmount),
      baseAmount: decimal(cost.baseAmount),
      category: cost.category,
      isCapitalizable: cost.isCapitalizable,
      isRecoverableTax: cost.isRecoverableTax,
      isCifComponent: cost.isCifComponent,
      allocationMethod: cost.allocationMethod,
      allocations: cost.allocations?.map((allocation) => ({
        retaceoDetailId: allocation.retaceoDetailId,
        allocationMethod: allocation.allocationMethod,
        baseValue: decimal(allocation.baseValue),
        totalBaseValue: decimal(allocation.totalBaseValue),
        allocationFactor: decimal(allocation.allocationFactor),
        originalCost: decimal(allocation.originalCost),
        allocatedCost: decimal(allocation.allocatedCost),
        roundingAdjustment: decimal(allocation.roundingAdjustment),
      })),
    })),
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function employeeSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    code: value.code,
    firstNames: value.firstNames,
    lastNames: value.lastNames,
    dui: value.dui,
    email: value.email,
    phone: value.phone,
    jobTitle: value.jobTitle,
    branchId: value.branchId,
    isDriver: value.isDriver,
    driverLicenseNumber: value.driverLicenseNumber,
    driverLicenseExpiresAt: iso(value.driverLicenseExpiresAt),
    membershipId: value.membershipId,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function vehicleSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id,
    companyId: value.companyId,
    code: value.code,
    plate: value.plate,
    brand: value.brand,
    model: value.model,
    year: value.year,
    vehicleType: value.vehicleType,
    capacityKg: value.capacityKg?.toString() ?? null,
    responsibleEmployeeId: value.responsibleEmployeeId,
    baseWarehouseId: value.baseWarehouseId,
    vehicleLocationId: value.vehicleLocation?.id ?? null,
    inventoryLocationId: value.vehicleLocation?.inventoryLocation?.id ?? null,
    isActive: value.isActive,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function customerSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id, companyId: value.companyId, code: value.code,
    isFinalConsumer: value.isFinalConsumer, personType: value.personType,
    legalName: value.legalName, commercialName: value.commercialName,
    documentType: value.documentType, documentNumber: value.documentNumber, nrc: value.nrc,
    taxpayerType: value.taxpayerType, economicActivityId: value.economicActivityId,
    isWithholdingAgent: value.isWithholdingAgent, isVatExempt: value.isVatExempt,
    exemptionReference: value.exemptionReference, countryId: value.countryId,
    departmentId: value.departmentId, municipalityId: value.municipalityId,
    districtId: value.districtId, addressLine: value.addressLine,
    email: value.email, phone: value.phone,
    defaultPaymentCondition: value.defaultPaymentCondition, creditDays: value.creditDays,
    creditLimit: value.creditLimit?.toString(), priceListId: value.priceListId, notes: value.notes, isActive: value.isActive,
    createdAt: iso(value.createdAt), updatedAt: iso(value.updatedAt),
  };
}

export function customerContactSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id, companyId: value.companyId, customerId: value.customerId,
    fullName: value.fullName, jobTitle: value.jobTitle, phone: value.phone, email: value.email,
    isPrimary: value.isPrimary, notes: value.notes, isActive: value.isActive,
    createdAt: iso(value.createdAt), updatedAt: iso(value.updatedAt),
  };
}

export function priceListSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id, companyId: value.companyId, code: value.code, name: value.name,
    description: value.description, isDefault: value.isDefault, isActive: value.isActive,
    createdAt: iso(value.createdAt), updatedAt: iso(value.updatedAt),
  };
}

export function productPriceSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id, companyId: value.companyId, priceListId: value.priceListId, productId: value.productId,
    unitPrice: value.unitPrice?.toString(), minUnitPrice: value.minUnitPrice?.toString(),
    referenceCost: value.referenceCost?.toString(), marginPercent: value.marginPercent?.toString() ?? null,
    belowCostConfirmed: value.belowCostConfirmed, status: value.status,
    validFrom: iso(value.validFrom), validTo: iso(value.validTo),
    requestedByUserId: value.requestedByUserId, approvedByUserId: value.approvedByUserId,
    rejectedByUserId: value.rejectedByUserId, rejectionReason: value.rejectionReason,
    createdAt: iso(value.createdAt), updatedAt: iso(value.updatedAt),
  };
}

const plain = (value) => (value === null || value === undefined ? value : value.toString());

export function salesSettingsSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id, companyId: value.companyId, vatRate: plain(value.vatRate),
    isLargeTaxpayer: value.isLargeTaxpayer, isWithholdingAgent: value.isWithholdingAgent,
    withholdingRate: plain(value.withholdingRate), perceptionRate: plain(value.perceptionRate),
    withholdingThreshold: plain(value.withholdingThreshold), finalConsumerIdThreshold: plain(value.finalConsumerIdThreshold),
    quotationValidityDays: value.quotationValidityDays, allowSaleBelowCost: value.allowSaleBelowCost,
    minimumMarginPercent: plain(value.minimumMarginPercent), updatedAt: iso(value.updatedAt),
  };
}

export function pointOfSaleSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id, companyId: value.companyId, branchId: value.branchId, code: value.code, name: value.name,
    mhEstablishmentCode: value.mhEstablishmentCode, mhPointOfSaleCode: value.mhPointOfSaleCode,
    defaultWarehouseId: value.defaultWarehouseId, isActive: value.isActive,
    createdAt: iso(value.createdAt), updatedAt: iso(value.updatedAt),
  };
}

export function documentSequenceSnapshot(value) {
  if (!value) return null;
  return {
    id: value.id, companyId: value.companyId, pointOfSaleId: value.pointOfSaleId,
    documentType: value.documentType, nextNumber: plain(value.nextNumber), prefix: value.prefix,
    updatedAt: iso(value.updatedAt),
  };
}
