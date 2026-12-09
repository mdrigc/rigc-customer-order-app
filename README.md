# RIGC Professional Application v2

## Implemented
- Frontend company website and order form.
- Node.js backend validates and persists orders to data.json.
- Customer receives unique order reference.
- Admin login UI, dashboard, order counts, customer/order details, quotation amount field, payment state (Pending/Paid/Rejected), job status (Received/In Progress/Completed/Cancelled).
- OPay bank transfer instructions and contacts.

## Start
Node.js 18 or newer. Run `npm start`, then visit `http://localhost:3000`.

## Admin login configuration (local demo default)
Username: admin
Password: ChangeMe-StrongPassword-2026

Change credentials before deployment. Windows PowerShell:
`$env:ADMIN_USER="admin"; $env:ADMIN_PASSWORD="a-long-unique-secret"; npm start`

## Customer tracking
Customers receive an order ID and can contact company with it; a customer-facing tracking page has not been implemented in this bundle.

## Payment gateway
Automatic payment verification is not activated: merchant credentials, live account onboarding, server verification and webhook signing are required. Admin may manually set payment status after checking bank receipt. Do not trust a customer screenshot alone.

## Production
For deployment, use HTTPS, database persistence, secure credentials, backups, rate limiting, CSRF protection, and privacy/legal notices. JSON file is demo/small use only.
