# Digital Udhar — InfinityFree Deployment

## 1. One-time mobile setup

1. Open InfinityFree Client Area in Chrome, using Desktop site if needed. Open the hosting account and check FTP Details, the website's actual htdocs path and the hosting-account password.
2. Create a database from InfinityFree's MySQL Databases panel. Use its actual MySQL hostname (not localhost), database name, username and database password shown in the account; do not share them in chat.
3. In GitHub's mobile browser (Desktop site), open this repository's Settings → Secrets and variables → Actions → New repository secret.

| Secret | Value |
|---|---|
| FTP_HOST | ftpupload.net, if shown in the account |
| FTP_USERNAME | Hosting FTP username |
| FTP_PASSWORD | Hosting account FTP password |
| FTP_DIR | Actual absolute htdocs path, e.g. /htdocs or /your-domain/htdocs |
| DB_HOST | Actual MySQL hostname from InfinityFree |
| DB_NAME | Full database name |
| DB_USERNAME | Database username |
| DB_PASSWORD | Database password (normally the hosting-account password) |

Only the four FTP secrets are needed for ordinary updates. The four DB secrets are needed for automated first-time configuration. Do not commit real credentials, include them in screenshots, or put them into workflow inputs.

## 2. Configure database

The checked-in config.example.php contains placeholders only. The real config.php must reside beside index.php on the hosting account, never in GitHub. Choose one method:

- Automated first setup: select initialize_config when running the approved workflow for the first time. It generates and lints a guarded PHP config in memory, then uploads it only if config.php is absent. It never replaces an existing config. Do not create a manual config concurrently with this run.
- Manual setup: open the example file, copy its contents into config.php using InfinityFree's private file manager, and set the four real values there. Escape quotes and backslashes correctly for PHP strings. Leave initialize_config unchecked.

The app creates all five required tables upon first successful database setup. Alternatively, import database.sql once via phpMyAdmin after selecting the correct database. The schema uses CREATE TABLE IF NOT EXISTS and contains no credentials, customer data, database deletion or overwrite commands. Do not upload SQL files into the public website directory.

## 3. Deployment

1. Enable a valid HTTPS certificate before recording real customer data. Download private backups of existing index.php, config.php and the database (if present).
2. Review the main branch changes first. A push alone never deploys.
3. Open GitHub → Actions → Deploy Digital Udhar to InfinityFree → Run workflow.
4. Select main, type DEPLOY and select initialize_config only for initial setup if needed. Confirm the upload.
5. The workflow lints the PHP source and uploads index.php over certificate-verified explicit FTPS on port 21. It may create config.php only when explicitly authorized and absent. It does not delete files, upload the schema or access MySQL directly from GitHub. If upload fails, check the site before retrying; FTP updates are not atomic.
6. Visit the HTTPS website and test signup, login, customer, udhar, wasooli and receipt functions with fake test data before recording real customer details.
7. Back up the database periodically. Test and review schema changes separately before deployment.

## References
- InfinityFree administrator approval: https://forum.infinityfree.com/t/using-github-actions-for-automatic-upload-to-infinityfree/111008/3
- MySQL settings: https://forum.infinityfree.com/t/common-mysql-connection-errors/49338/1
- GitHub secrets: https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets
- Manual workflows: https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow
