<?php
declare(strict_types=1);

if (!defined('DU_BOOTSTRAP')) { http_response_code(404); exit; }

// Copy to config.php on the hosting server only; never commit real credentials.
return [
    'host' => 'YOUR_MYSQL_HOST',
    'name' => 'YOUR_DATABASE_NAME',
    'user' => 'YOUR_DATABASE_USERNAME',
    'pass' => 'YOUR_DATABASE_PASSWORD',
];
