-- ERS v1.1 §6.13.3: configuración fiscal de ventas, puntos de venta y correlativos.
-- CreateTable
CREATE TABLE `sales_settings` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `vat_rate` DECIMAL(7, 4) NOT NULL DEFAULT 0.13,
    `is_large_taxpayer` BOOLEAN NOT NULL DEFAULT false,
    `is_withholding_agent` BOOLEAN NOT NULL DEFAULT false,
    `withholding_rate` DECIMAL(7, 4) NOT NULL DEFAULT 0.01,
    `perception_rate` DECIMAL(7, 4) NOT NULL DEFAULT 0.01,
    `withholding_threshold` DECIMAL(18, 2) NOT NULL DEFAULT 100,
    `final_consumer_id_threshold` DECIMAL(18, 2) NOT NULL DEFAULT 25000,
    `quotation_validity_days` SMALLINT UNSIGNED NOT NULL DEFAULT 15,
    `allow_sale_below_cost` BOOLEAN NOT NULL DEFAULT false,
    `minimum_margin_percent` DECIMAL(9, 4) NOT NULL DEFAULT 20,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sales_settings_company_key`(`company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `points_of_sale` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `branch_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `mh_establishment_code` VARCHAR(4) NOT NULL,
    `mh_point_of_sale_code` VARCHAR(4) NOT NULL,
    `default_warehouse_id` INTEGER UNSIGNED NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `points_of_sale_branch_company_idx`(`branch_id`, `company_id`),
    INDEX `points_of_sale_warehouse_company_idx`(`default_warehouse_id`, `company_id`),
    INDEX `points_of_sale_company_active_name_idx`(`company_id`, `is_active`, `name`),
    UNIQUE INDEX `points_of_sale_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `points_of_sale_company_mh_codes_key`(`company_id`, `mh_establishment_code`, `mh_point_of_sale_code`),
    UNIQUE INDEX `points_of_sale_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_sequences` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `point_of_sale_id` INTEGER UNSIGNED NOT NULL,
    `document_type` ENUM('FCF', 'CCF', 'FEX', 'NR', 'NC', 'ND') NOT NULL,
    `next_number` BIGINT UNSIGNED NOT NULL DEFAULT 1,
    `prefix` VARCHAR(20) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `document_sequences_pos_company_idx`(`point_of_sale_id`, `company_id`),
    UNIQUE INDEX `document_sequences_pos_type_key`(`point_of_sale_id`, `document_type`),
    UNIQUE INDEX `document_sequences_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sales_settings` ADD CONSTRAINT `sales_settings_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `points_of_sale` ADD CONSTRAINT `points_of_sale_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `points_of_sale` ADD CONSTRAINT `points_of_sale_branch_id_company_id_fkey` FOREIGN KEY (`branch_id`, `company_id`) REFERENCES `branches`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `points_of_sale` ADD CONSTRAINT `points_of_sale_default_warehouse_id_company_id_fkey` FOREIGN KEY (`default_warehouse_id`, `company_id`) REFERENCES `warehouses`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_sequences` ADD CONSTRAINT `document_sequences_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_sequences` ADD CONSTRAINT `document_sequences_point_of_sale_id_company_id_fkey` FOREIGN KEY (`point_of_sale_id`, `company_id`) REFERENCES `points_of_sale`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Configuración de ventas con los valores por defecto para cada empresa existente.
INSERT INTO `sales_settings` (`company_id`, `created_at`, `updated_at`)
SELECT `c`.`id`, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `companies` AS `c`;

-- Permisos ERS v1.1 §6.13.8
INSERT INTO `permissions` (`code`,`resource`,`action`,`description`,`scope`,`created_at`)
VALUES
  ('points_of_sale.read','points_of_sale','read','Consultar puntos de venta y correlativos.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('points_of_sale.create','points_of_sale','create','Registrar puntos de venta.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('points_of_sale.update','points_of_sale','update','Actualizar puntos de venta y correlativos.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('points_of_sale.change_status','points_of_sale','change_status','Activar o desactivar puntos de venta.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_settings.read','sales_settings','read','Consultar la configuración fiscal de ventas.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('sales_settings.update','sales_settings','update','Actualizar la configuración fiscal de ventas.','COMPANY',CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `resource` = VALUES(`resource`),
  `action` = VALUES(`action`),
  `description` = VALUES(`description`),
  `scope` = VALUES(`scope`);

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'points_of_sale.read','points_of_sale.create','points_of_sale.update','points_of_sale.change_status',
  'sales_settings.read','sales_settings.update'
)
WHERE `cr`.`code` IN ('OWNER','ADMIN');

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN ('points_of_sale.read','sales_settings.read')
WHERE `cr`.`code` IN ('OPERATOR','READ_ONLY');
