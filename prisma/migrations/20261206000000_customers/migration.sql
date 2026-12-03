-- ERS v1.1 §6.11: clientes y contactos de clientes.
-- CreateTable
CREATE TABLE `customers` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `is_final_consumer` BOOLEAN NOT NULL DEFAULT false,
    `person_type` ENUM('NATURAL', 'JURIDICA') NOT NULL,
    `legal_name` VARCHAR(250) NOT NULL,
    `commercial_name` VARCHAR(250) NULL,
    `document_type` ENUM('NIT', 'DUI', 'PASSPORT', 'RESIDENT_CARD', 'OTHER') NULL,
    `document_number` VARCHAR(30) NULL,
    `nrc` VARCHAR(20) NULL,
    `taxpayer_type` ENUM('NONE', 'SMALL', 'MEDIUM', 'LARGE') NOT NULL DEFAULT 'NONE',
    `economic_activity_id` INTEGER UNSIGNED NULL,
    `is_withholding_agent` BOOLEAN NOT NULL DEFAULT false,
    `is_vat_exempt` BOOLEAN NOT NULL DEFAULT false,
    `exemption_reference` VARCHAR(250) NULL,
    `country_id` INTEGER UNSIGNED NOT NULL,
    `department_id` INTEGER UNSIGNED NULL,
    `municipality_id` INTEGER UNSIGNED NULL,
    `district_id` INTEGER UNSIGNED NULL,
    `address_line` VARCHAR(500) NULL,
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(30) NULL,
    `default_payment_condition` ENUM('CASH', 'CREDIT') NOT NULL DEFAULT 'CASH',
    `credit_days` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `credit_limit` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `customers_company_active_name_idx`(`company_id`, `is_active`, `legal_name`),
    INDEX `customers_company_final_consumer_idx`(`company_id`, `is_final_consumer`),
    INDEX `customers_economic_activity_id_idx`(`economic_activity_id`),
    INDEX `customers_country_id_idx`(`country_id`),
    INDEX `customers_department_id_idx`(`department_id`),
    INDEX `customers_municipality_id_idx`(`municipality_id`),
    INDEX `customers_district_id_idx`(`district_id`),
    UNIQUE INDEX `customers_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `customers_company_document_key`(`company_id`, `document_type`, `document_number`),
    UNIQUE INDEX `customers_company_nrc_key`(`company_id`, `nrc`),
    UNIQUE INDEX `customers_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_contacts` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `customer_id` INTEGER UNSIGNED NOT NULL,
    `full_name` VARCHAR(191) NOT NULL,
    `job_title` VARCHAR(120) NULL,
    `phone` VARCHAR(30) NULL,
    `email` VARCHAR(191) NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `notes` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `customer_contacts_customer_active_primary_idx`(`company_id`, `customer_id`, `is_active`, `is_primary`),
    INDEX `customer_contacts_customer_company_idx`(`customer_id`, `company_id`),
    UNIQUE INDEX `customer_contacts_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_economic_activity_id_fkey` FOREIGN KEY (`economic_activity_id`) REFERENCES `economic_activities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_country_id_fkey` FOREIGN KEY (`country_id`) REFERENCES `countries`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_municipality_id_fkey` FOREIGN KEY (`municipality_id`) REFERENCES `municipalities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_district_id_fkey` FOREIGN KEY (`district_id`) REFERENCES `districts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_contacts` ADD CONSTRAINT `customer_contacts_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_contacts` ADD CONSTRAINT `customer_contacts_customer_id_company_id_fkey` FOREIGN KEY (`customer_id`, `company_id`) REFERENCES `customers`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- RN-CLI-003: cliente genérico "Consumidor final" por empresa (código CLI-000001).
INSERT INTO `customers` (
  `company_id`, `code`, `is_final_consumer`, `person_type`, `legal_name`,
  `taxpayer_type`, `country_id`, `default_payment_condition`, `created_at`, `updated_at`
)
SELECT `c`.`id`, 'CLI-000001', true, 'NATURAL', 'Consumidor final',
  'NONE', `c`.`country_id`, 'CASH', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `companies` AS `c`;

INSERT INTO `code_sequences` (`namespace`, `next_value`, `created_at`, `updated_at`)
SELECT CONCAT('customer:', `c`.`id`), 2, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `companies` AS `c`
ON DUPLICATE KEY UPDATE `next_value` = GREATEST(`next_value`, 2);

-- Permisos ERS v1.1 §6.11.5
INSERT INTO `permissions` (`code`,`resource`,`action`,`description`,`scope`,`created_at`)
VALUES
  ('customers.read','customers','read','Consultar clientes.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('customers.create','customers','create','Registrar clientes.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('customers.update','customers','update','Actualizar clientes.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('customers.change_status','customers','change_status','Activar o desactivar clientes.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('customer_contacts.read','customer_contacts','read','Consultar contactos de clientes.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('customer_contacts.create','customer_contacts','create','Registrar contactos de clientes.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('customer_contacts.update','customer_contacts','update','Actualizar contactos de clientes y su contacto principal.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('customer_contacts.change_status','customer_contacts','change_status','Activar o desactivar contactos de clientes.','COMPANY',CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `resource` = VALUES(`resource`),
  `action` = VALUES(`action`),
  `description` = VALUES(`description`),
  `scope` = VALUES(`scope`);

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'customers.read','customers.create','customers.update','customers.change_status',
  'customer_contacts.read','customer_contacts.create','customer_contacts.update','customer_contacts.change_status'
)
WHERE `cr`.`code` IN ('OWNER','ADMIN');

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'customers.read','customers.create','customers.update',
  'customer_contacts.read','customer_contacts.create','customer_contacts.update'
)
WHERE `cr`.`code` = 'OPERATOR';

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN ('customers.read','customer_contacts.read')
WHERE `cr`.`code` = 'READ_ONLY';
