-- ERS v1.1 §6.13: ventas, pagos y entregas (SALE_ISSUE), conversión de cotizaciones.
-- CreateTable
CREATE TABLE `sales` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `branch_id` INTEGER UNSIGNED NOT NULL,
    `point_of_sale_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `document_type` ENUM('FCF', 'CCF', 'FEX', 'NR', 'NC', 'ND') NOT NULL,
    `document_number` BIGINT UNSIGNED NULL,
    `dte_generation_code` CHAR(36) NULL,
    `dte_control_number` VARCHAR(31) NULL,
    `dte_reception_stamp` VARCHAR(100) NULL,
    `dte_status` ENUM('NOT_TRANSMITTED', 'TRANSMITTED', 'REJECTED', 'INVALIDATED') NOT NULL DEFAULT 'NOT_TRANSMITTED',
    `customer_id` INTEGER UNSIGNED NOT NULL,
    `customer_snapshot` JSON NULL,
    `receiver_name` VARCHAR(200) NULL,
    `receiver_document` VARCHAR(30) NULL,
    `sales_quotation_id` INTEGER UNSIGNED NULL,
    `price_list_id` INTEGER UNSIGNED NOT NULL,
    `seller_employee_id` INTEGER UNSIGNED NULL,
    `sale_date` DATETIME(3) NULL,
    `currency_code` CHAR(3) NOT NULL DEFAULT 'USD',
    `payment_condition` ENUM('CASH', 'CREDIT') NOT NULL DEFAULT 'CASH',
    `credit_days` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `due_date` DATE NULL,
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
    `amount_in_words` VARCHAR(300) NULL,
    `cost_total` DECIMAL(18, 6) NOT NULL DEFAULT 0,
    `status` ENUM('DRAFT', 'CONFIRMED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED', 'VOIDED') NOT NULL DEFAULT 'DRAFT',
    `delivery_mode` ENUM('IMMEDIATE', 'SCHEDULED') NOT NULL DEFAULT 'IMMEDIATE',
    `notes` TEXT NULL,
    `void_reason` TEXT NULL,
    `cancellation_reason` TEXT NULL,
    `created_by_user_id` INTEGER UNSIGNED NOT NULL,
    `confirmed_by_user_id` INTEGER UNSIGNED NULL,
    `cancelled_by_user_id` INTEGER UNSIGNED NULL,
    `voided_by_user_id` INTEGER UNSIGNED NULL,
    `confirmed_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `voided_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sales_company_status_date_idx`(`company_id`, `status`, `sale_date`),
    INDEX `sales_branch_company_idx`(`branch_id`, `company_id`),
    INDEX `sales_pos_company_idx`(`point_of_sale_id`, `company_id`),
    INDEX `sales_customer_company_idx`(`customer_id`, `company_id`),
    INDEX `sales_quotation_company_idx`(`sales_quotation_id`, `company_id`),
    INDEX `sales_price_list_company_idx`(`price_list_id`, `company_id`),
    INDEX `sales_seller_company_idx`(`seller_employee_id`, `company_id`),
    INDEX `sales_created_by_idx`(`created_by_user_id`),
    INDEX `sales_confirmed_by_idx`(`confirmed_by_user_id`),
    INDEX `sales_cancelled_by_idx`(`cancelled_by_user_id`),
    INDEX `sales_voided_by_idx`(`voided_by_user_id`),
    UNIQUE INDEX `sales_uuid_key`(`uuid`),
    UNIQUE INDEX `sales_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `sales_id_company_key`(`id`, `company_id`),
    UNIQUE INDEX `sales_pos_document_number_key`(`point_of_sale_id`, `document_type`, `document_number`),
    UNIQUE INDEX `sales_dte_generation_code_key`(`dte_generation_code`),
    UNIQUE INDEX `sales_dte_control_number_key`(`dte_control_number`),
    UNIQUE INDEX `sales_sales_quotation_key`(`sales_quotation_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_details` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `sale_id` INTEGER UNSIGNED NOT NULL,
    `line_number` SMALLINT UNSIGNED NOT NULL,
    `product_id` INTEGER UNSIGNED NOT NULL,
    `sale_unit_id` INTEGER UNSIGNED NOT NULL,
    `conversion_factor` DECIMAL(18, 6) NOT NULL DEFAULT 1,
    `description` VARCHAR(255) NOT NULL,
    `quantity` DECIMAL(18, 4) NOT NULL,
    `quantity_delivered` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `unit_price` DECIMAL(18, 6) NOT NULL,
    `list_unit_price` DECIMAL(18, 6) NULL,
    `min_unit_price` DECIMAL(18, 6) NULL,
    `price_source` ENUM('LIST', 'MANUAL') NOT NULL DEFAULT 'LIST',
    `discount_percent` DECIMAL(7, 4) NOT NULL DEFAULT 0,
    `discount_amount` DECIMAL(18, 6) NOT NULL DEFAULT 0,
    `tax_classification` ENUM('TAXED', 'EXEMPT', 'NON_SUBJECT') NOT NULL DEFAULT 'TAXED',
    `line_subtotal` DECIMAL(18, 6) NOT NULL,
    `vat_amount` DECIMAL(18, 6) NOT NULL DEFAULT 0,
    `line_total` DECIMAL(18, 6) NOT NULL,
    `unit_cost` DECIMAL(18, 6) NOT NULL DEFAULT 0,
    `cost_total` DECIMAL(18, 6) NOT NULL DEFAULT 0,
    `notes` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sale_details_sale_company_idx`(`sale_id`, `company_id`),
    INDEX `sale_details_product_company_idx`(`product_id`, `company_id`),
    INDEX `sale_details_unit_company_idx`(`sale_unit_id`, `company_id`),
    UNIQUE INDEX `sale_details_sale_line_key`(`sale_id`, `line_number`),
    UNIQUE INDEX `sale_details_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_payments` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `sale_id` INTEGER UNSIGNED NOT NULL,
    `payment_method` ENUM('CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'CHECK', 'TRANSFER', 'ELECTRONIC_MONEY', 'OTHER') NOT NULL,
    `mh_payment_code` VARCHAR(4) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `reference` VARCHAR(100) NULL,
    `received_at` DATETIME(3) NOT NULL,
    `received_by_user_id` INTEGER UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sale_payments_sale_company_idx`(`sale_id`, `company_id`),
    INDEX `sale_payments_received_by_idx`(`received_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_deliveries` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `sale_id` INTEGER UNSIGNED NOT NULL,
    `warehouse_id` INTEGER UNSIGNED NOT NULL,
    `delivery_type` ENUM('PICKUP', 'DISPATCH') NOT NULL DEFAULT 'PICKUP',
    `vehicle_id` INTEGER UNSIGNED NULL,
    `driver_employee_id` INTEGER UNSIGNED NULL,
    `delivered_at` DATETIME(3) NOT NULL,
    `received_by_name` VARCHAR(200) NULL,
    `received_by_document` VARCHAR(30) NULL,
    `status` ENUM('CONFIRMED', 'REVERSED') NOT NULL DEFAULT 'CONFIRMED',
    `cost_total` DECIMAL(18, 6) NOT NULL DEFAULT 0,
    `notes` VARCHAR(500) NULL,
    `created_by_user_id` INTEGER UNSIGNED NOT NULL,
    `reversed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sale_deliveries_sale_company_idx`(`sale_id`, `company_id`),
    INDEX `sale_deliveries_warehouse_company_idx`(`warehouse_id`, `company_id`),
    INDEX `sale_deliveries_vehicle_company_idx`(`vehicle_id`, `company_id`),
    INDEX `sale_deliveries_driver_company_idx`(`driver_employee_id`, `company_id`),
    INDEX `sale_deliveries_created_by_idx`(`created_by_user_id`),
    UNIQUE INDEX `sale_deliveries_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `sale_deliveries_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_delivery_details` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `sale_delivery_id` INTEGER UNSIGNED NOT NULL,
    `sale_detail_id` INTEGER UNSIGNED NOT NULL,
    `inventory_lot_id` INTEGER UNSIGNED NOT NULL,
    `inventory_location_id` INTEGER UNSIGNED NOT NULL,
    `quantity` DECIMAL(18, 4) NOT NULL,
    `base_quantity` DECIMAL(18, 4) NOT NULL,
    `unit_cost` DECIMAL(18, 6) NOT NULL,
    `total_cost` DECIMAL(18, 6) NOT NULL,
    `inventory_movement_id` BIGINT UNSIGNED NOT NULL,

    INDEX `sale_delivery_details_delivery_company_idx`(`sale_delivery_id`, `company_id`),
    INDEX `sale_delivery_details_detail_company_idx`(`sale_detail_id`, `company_id`),
    INDEX `sale_delivery_details_lot_company_idx`(`inventory_lot_id`, `company_id`),
    INDEX `sale_delivery_details_location_company_idx`(`inventory_location_id`, `company_id`),
    UNIQUE INDEX `sale_delivery_details_movement_key`(`inventory_movement_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `sales_quotations_sale_company_idx` ON `sales_quotations`(`sale_id`, `company_id`);

-- AddForeignKey
ALTER TABLE `sales_quotations` ADD CONSTRAINT `sales_quotations_sale_id_company_id_fkey` FOREIGN KEY (`sale_id`, `company_id`) REFERENCES `sales`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_branch_id_company_id_fkey` FOREIGN KEY (`branch_id`, `company_id`) REFERENCES `branches`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_point_of_sale_id_company_id_fkey` FOREIGN KEY (`point_of_sale_id`, `company_id`) REFERENCES `points_of_sale`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_customer_id_company_id_fkey` FOREIGN KEY (`customer_id`, `company_id`) REFERENCES `customers`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_sales_quotation_id_company_id_fkey` FOREIGN KEY (`sales_quotation_id`, `company_id`) REFERENCES `sales_quotations`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_price_list_id_company_id_fkey` FOREIGN KEY (`price_list_id`, `company_id`) REFERENCES `price_lists`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_seller_employee_id_company_id_fkey` FOREIGN KEY (`seller_employee_id`, `company_id`) REFERENCES `employees`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_confirmed_by_user_id_fkey` FOREIGN KEY (`confirmed_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_cancelled_by_user_id_fkey` FOREIGN KEY (`cancelled_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_voided_by_user_id_fkey` FOREIGN KEY (`voided_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_details` ADD CONSTRAINT `sale_details_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_details` ADD CONSTRAINT `sale_details_sale_id_company_id_fkey` FOREIGN KEY (`sale_id`, `company_id`) REFERENCES `sales`(`id`, `company_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_details` ADD CONSTRAINT `sale_details_product_id_company_id_fkey` FOREIGN KEY (`product_id`, `company_id`) REFERENCES `products`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_details` ADD CONSTRAINT `sale_details_sale_unit_id_company_id_fkey` FOREIGN KEY (`sale_unit_id`, `company_id`) REFERENCES `product_units`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_payments` ADD CONSTRAINT `sale_payments_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_payments` ADD CONSTRAINT `sale_payments_sale_id_company_id_fkey` FOREIGN KEY (`sale_id`, `company_id`) REFERENCES `sales`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_payments` ADD CONSTRAINT `sale_payments_received_by_user_id_fkey` FOREIGN KEY (`received_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_deliveries` ADD CONSTRAINT `sale_deliveries_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_deliveries` ADD CONSTRAINT `sale_deliveries_sale_id_company_id_fkey` FOREIGN KEY (`sale_id`, `company_id`) REFERENCES `sales`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_deliveries` ADD CONSTRAINT `sale_deliveries_warehouse_id_company_id_fkey` FOREIGN KEY (`warehouse_id`, `company_id`) REFERENCES `warehouses`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_deliveries` ADD CONSTRAINT `sale_deliveries_vehicle_id_company_id_fkey` FOREIGN KEY (`vehicle_id`, `company_id`) REFERENCES `vehicles`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_deliveries` ADD CONSTRAINT `sale_deliveries_driver_employee_id_company_id_fkey` FOREIGN KEY (`driver_employee_id`, `company_id`) REFERENCES `employees`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_deliveries` ADD CONSTRAINT `sale_deliveries_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_delivery_details` ADD CONSTRAINT `sale_delivery_details_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_delivery_details` ADD CONSTRAINT `sale_delivery_details_sale_delivery_id_company_id_fkey` FOREIGN KEY (`sale_delivery_id`, `company_id`) REFERENCES `sale_deliveries`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_delivery_details` ADD CONSTRAINT `sale_delivery_details_sale_detail_id_company_id_fkey` FOREIGN KEY (`sale_detail_id`, `company_id`) REFERENCES `sale_details`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_delivery_details` ADD CONSTRAINT `sale_delivery_details_inventory_lot_id_company_id_fkey` FOREIGN KEY (`inventory_lot_id`, `company_id`) REFERENCES `inventory_lots`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_delivery_details` ADD CONSTRAINT `sale_delivery_details_inventory_location_id_company_id_fkey` FOREIGN KEY (`inventory_location_id`, `company_id`) REFERENCES `inventory_locations`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_delivery_details` ADD CONSTRAINT `sale_delivery_details_inventory_movement_id_fkey` FOREIGN KEY (`inventory_movement_id`) REFERENCES `inventory_movements`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Permisos ERS v1.1 §6.13.8.
INSERT INTO `permissions` (`code`,`resource`,`action`,`description`,`scope`,`created_at`)
VALUES
  ('sales.read','sales','read','Consultar ventas.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales.create','sales','create','Crear y editar ventas en borrador.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales.confirm','sales','confirm','Emitir el documento de venta.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales.deliver','sales','deliver','Registrar entregas de mercancía vendida.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales.cancel','sales','cancel','Cancelar ventas sin entregas.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales.void','sales','void','Anular ventas emitidas o entregadas.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales.view_costs','sales','view_costs','Ver costos y márgenes en ventas.','COMPANY',CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `resource` = VALUES(`resource`),
  `action` = VALUES(`action`),
  `description` = VALUES(`description`),
  `scope` = VALUES(`scope`);

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'sales.read','sales.create','sales.confirm','sales.deliver','sales.cancel','sales.void','sales.view_costs'
)
WHERE `cr`.`code` IN ('OWNER','ADMIN');

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN ('sales.read','sales.create','sales.confirm','sales.deliver','sales.cancel')
WHERE `cr`.`code` = 'OPERATOR';

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` = 'sales.read'
WHERE `cr`.`code` = 'READ_ONLY';
