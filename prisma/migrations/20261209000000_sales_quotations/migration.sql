-- ERS v1.1 §6.13: cotizaciones de venta.
-- CreateTable
CREATE TABLE `sales_quotations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `branch_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `customer_id` INTEGER UNSIGNED NOT NULL,
    `price_list_id` INTEGER UNSIGNED NOT NULL,
    `seller_employee_id` INTEGER UNSIGNED NULL,
    `quotation_date` DATE NOT NULL,
    `valid_until` DATE NOT NULL,
    `intended_document_type` ENUM('FCF', 'CCF', 'FEX', 'NR', 'NC', 'ND') NOT NULL,
    `payment_condition` ENUM('CASH', 'CREDIT') NOT NULL DEFAULT 'CASH',
    `credit_days` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `vat_rate` DECIMAL(7, 4) NOT NULL,
    `subtotal` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `discount_total` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `taxable_total` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `exempt_total` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `non_subject_total` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `vat_total` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `vat_withheld` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `vat_perceived` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `status` ENUM('DRAFT', 'ISSUED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'CONVERTED') NOT NULL DEFAULT 'DRAFT',
    `sale_id` INTEGER UNSIGNED NULL,
    `notes` TEXT NULL,
    `rejection_reason` TEXT NULL,
    `cancellation_reason` TEXT NULL,
    `created_by_user_id` INTEGER UNSIGNED NOT NULL,
    `issued_by_user_id` INTEGER UNSIGNED NULL,
    `accepted_by_user_id` INTEGER UNSIGNED NULL,
    `rejected_by_user_id` INTEGER UNSIGNED NULL,
    `cancelled_by_user_id` INTEGER UNSIGNED NULL,
    `issued_at` DATETIME(3) NULL,
    `accepted_at` DATETIME(3) NULL,
    `rejected_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `expired_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sales_quotations_company_status_valid_idx`(`company_id`, `status`, `valid_until`),
    INDEX `sales_quotations_company_date_idx`(`company_id`, `quotation_date`),
    INDEX `sales_quotations_branch_company_idx`(`branch_id`, `company_id`),
    INDEX `sales_quotations_customer_company_idx`(`customer_id`, `company_id`),
    INDEX `sales_quotations_price_list_company_idx`(`price_list_id`, `company_id`),
    INDEX `sales_quotations_seller_company_idx`(`seller_employee_id`, `company_id`),
    INDEX `sales_quotations_created_by_idx`(`created_by_user_id`),
    INDEX `sales_quotations_issued_by_idx`(`issued_by_user_id`),
    INDEX `sales_quotations_accepted_by_idx`(`accepted_by_user_id`),
    INDEX `sales_quotations_rejected_by_idx`(`rejected_by_user_id`),
    INDEX `sales_quotations_cancelled_by_idx`(`cancelled_by_user_id`),
    UNIQUE INDEX `sales_quotations_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `sales_quotations_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sales_quotation_details` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `sales_quotation_id` INTEGER UNSIGNED NOT NULL,
    `line_number` SMALLINT UNSIGNED NOT NULL,
    `product_id` INTEGER UNSIGNED NOT NULL,
    `sale_unit_id` INTEGER UNSIGNED NOT NULL,
    `quantity` DECIMAL(18, 4) NOT NULL,
    `unit_price` DECIMAL(18, 6) NOT NULL,
    `list_unit_price` DECIMAL(18, 6) NULL,
    `min_unit_price` DECIMAL(18, 6) NULL,
    `price_overridden` BOOLEAN NOT NULL DEFAULT false,
    `discount_percent` DECIMAL(7, 4) NOT NULL DEFAULT 0,
    `discount_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `tax_classification` ENUM('TAXED', 'EXEMPT', 'NON_SUBJECT') NOT NULL DEFAULT 'TAXED',
    `line_subtotal` DECIMAL(18, 6) NOT NULL,
    `vat_amount` DECIMAL(18, 6) NOT NULL,
    `line_total` DECIMAL(18, 6) NOT NULL,
    `notes` VARCHAR(500) NULL,

    INDEX `sales_quotation_details_quotation_company_idx`(`sales_quotation_id`, `company_id`),
    INDEX `sales_quotation_details_product_company_idx`(`product_id`, `company_id`),
    INDEX `sales_quotation_details_unit_company_idx`(`sale_unit_id`, `company_id`),
    UNIQUE INDEX `sales_quotation_details_line_key`(`sales_quotation_id`, `line_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_branch_id_company_id_fkey` FOREIGN KEY (`branch_id`, `company_id`) REFERENCES `branches`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_customer_id_company_id_fkey` FOREIGN KEY (`customer_id`, `company_id`) REFERENCES `customers`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_price_list_id_company_id_fkey` FOREIGN KEY (`price_list_id`, `company_id`) REFERENCES `price_lists`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_seller_employee_id_company_id_fkey` FOREIGN KEY (`seller_employee_id`, `company_id`) REFERENCES `employees`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_issued_by_user_id_fkey` FOREIGN KEY (`issued_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_accepted_by_user_id_fkey` FOREIGN KEY (`accepted_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_rejected_by_user_id_fkey` FOREIGN KEY (`rejected_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_cancelled_by_user_id_fkey` FOREIGN KEY (`cancelled_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotation_details` ADD CONSTRAINT `sales_quotation_details_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotation_details` ADD CONSTRAINT `sales_quotation_details_sales_quotation_id_company_id_fkey` FOREIGN KEY (`sales_quotation_id`, `company_id`) REFERENCES `sales_quotations`(`id`, `company_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotation_details` ADD CONSTRAINT `sales_quotation_details_product_id_company_id_fkey` FOREIGN KEY (`product_id`, `company_id`) REFERENCES `products`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales_quotation_details` ADD CONSTRAINT `sales_quotation_details_sale_unit_id_company_id_fkey` FOREIGN KEY (`sale_unit_id`, `company_id`) REFERENCES `product_units`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Permisos ERS v1.1 §6.13.8 (sales.override_price se usa ya en cotizaciones).
INSERT INTO `permissions` (`code`,`resource`,`action`,`description`,`scope`,`created_at`)
VALUES
  ('sales_quotations.read','sales_quotations','read','Consultar cotizaciones de venta.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_quotations.create','sales_quotations','create','Registrar cotizaciones de venta.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_quotations.update','sales_quotations','update','Editar cotizaciones en borrador.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_quotations.issue','sales_quotations','issue','Emitir cotizaciones al cliente.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_quotations.accept','sales_quotations','accept','Registrar la aceptación del cliente.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_quotations.reject','sales_quotations','reject','Registrar el rechazo del cliente.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_quotations.cancel','sales_quotations','cancel','Cancelar cotizaciones.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_quotations.convert','sales_quotations','convert','Convertir cotizaciones en venta.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales.override_price','sales','override_price','Precios manuales, bajo el mínimo o sin precio aprobado.','COMPANY',CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `resource` = VALUES(`resource`),
  `action` = VALUES(`action`),
  `description` = VALUES(`description`),
  `scope` = VALUES(`scope`);

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'sales_quotations.read','sales_quotations.create','sales_quotations.update','sales_quotations.issue',
  'sales_quotations.accept','sales_quotations.reject','sales_quotations.cancel','sales_quotations.convert',
  'sales.override_price'
)
WHERE `cr`.`code` IN ('OWNER','ADMIN');

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'sales_quotations.read','sales_quotations.create','sales_quotations.update','sales_quotations.issue',
  'sales_quotations.accept','sales_quotations.reject','sales_quotations.cancel','sales_quotations.convert'
)
WHERE `cr`.`code` = 'OPERATOR';

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` = 'sales_quotations.read'
WHERE `cr`.`code` = 'READ_ONLY';
