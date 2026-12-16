-- Digital Udhar: empty schema only; select your existing database before import.
-- No credentials, records, DROP, or TRUNCATE statements.

CREATE TABLE IF NOT EXISTS du_users (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, shop VARCHAR(120) NOT NULL, owner VARCHAR(100) NOT NULL,
      email VARCHAR(190) NOT NULL UNIQUE, phone VARCHAR(30) NOT NULL DEFAULT '', password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS du_customers (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, name VARCHAR(120) NOT NULL,
      phone VARCHAR(30) NOT NULL DEFAULT '', address VARCHAR(255) NOT NULL DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY du_customer_owner (id,user_id), KEY du_customer_list (user_id,name),
      CONSTRAINT du_customer_user FOREIGN KEY(user_id) REFERENCES du_users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS du_entries (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, customer_id INT UNSIGNED NOT NULL,
      kind ENUM('credit','payment') NOT NULL, total DECIMAL(14,2) NOT NULL, balance_after DECIMAL(14,2) NOT NULL,
      entry_date DATE NOT NULL, note VARCHAR(500) NOT NULL DEFAULT '', request_key CHAR(32) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY du_entry_request (user_id,request_key),
      KEY du_entry_customer (user_id,customer_id,id), KEY du_entry_date (user_id,entry_date,id),
      CONSTRAINT du_entry_customer_fk FOREIGN KEY(customer_id,user_id) REFERENCES du_customers(id,user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS du_items (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, entry_id INT UNSIGNED NOT NULL, name VARCHAR(150) NOT NULL,
      qty DECIMAL(10,3) NOT NULL, price DECIMAL(12,2) NOT NULL, total DECIMAL(14,2) NOT NULL,
      KEY du_item_entry(entry_id), CONSTRAINT du_item_entry_fk FOREIGN KEY(entry_id) REFERENCES du_entries(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS du_login_attempts (
      attempt_key CHAR(64) PRIMARY KEY, attempts INT UNSIGNED NOT NULL DEFAULT 0, expires INT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
