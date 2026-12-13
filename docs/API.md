# EcoBridge REST API

The development base URL is `http://localhost:5000/api`. Routes below are relative to that URL. The Postman collection includes request bodies and assertion examples. Sign in to establish the `ecobridge_session` HTTP-only cookie. The browser client sends it with Axios credentials.

All successful responses use `{ "success": true, "message": "…", "data": … }`. Errors return `success: false` and a readable message. Successful reads and updates use HTTP 200 and creation normally uses 201. Validation errors use 400, missing sessions use 401, role violations use 403, unavailable or unowned resources use 404, and conflicts use 409. Integration or database unavailability may return 502 or 503.

Paginated endpoints return `data.items`, `data.page`, `data.pages`, and `data.total`. Pass `page` (default 1) and `limit` (default 10, maximum 100). List endpoints accept relevant combinations of `search`, `status`, `categoryId`, `location`, `from` and `to`. Date fields use `YYYY-MM-DD` and pickup time slots use India Standard Time. Resource IDs are MongoDB ObjectIDs unless specified as a tracking ID or certificate ID.

## Sessions and public data

| Method | Path | Access or result |
| --- | --- | --- |
| GET | `/health` | API and MongoDB connection status |
| POST | `/auth/register` | Customer, collector or recycler registration |
| POST | `/auth/login` | Email and password, sets the cookie |
| POST | `/auth/logout` | Clears the session cookie |
| GET | `/auth/me` | Signed-in account |
| PUT | `/auth/change-password` | Current, new and confirmation passwords. Clears existing sessions. |
| GET, PUT | `/users/profile` | Signed-in profile. PUT accepts name, mobile and an address object. |
| PUT | `/users/profile-image` | Multipart `image` |
| GET | `/public/statistics` | Actual platform totals |
| GET | `/public/categories`, `/public/centres`, `/public/settings` | Public catalogue, active approved centres, support contact |
| POST | `/public/contact` | Name, email, subject and description |
| GET | `/tracking/:trackingId` | Timeline and dates without private pickup data |
| GET | `/certificates/verify/:certificateId` | Limited public acknowledgement data |

Registration accepts `name`, `email`, `mobile`, `role`, `password`, `confirmPassword` and `address`. An address contains `address` (street address), `state`, `district`, `city`, `pinCode` and optional `landmark`.

## Categories, waste and pickups

| Method | Path | Access or result |
| --- | --- | --- |
| GET | `/categories`, `/categories/:id` | Public active categories |
| POST | `/categories` | Admin creates a category |
| PUT, DELETE | `/categories/:id` | Admin edits or deletes an unreferenced category |
| GET | `/waste/my-waste` | Customer’s registered items. Supports `available=true`. |
| POST | `/waste` | Register waste. Multipart `images` up to five files. |
| GET | `/waste/:id` | Customer owner or admin |
| PUT, DELETE | `/waste/:id` | Customer update or delete when eligible. PUT accepts `keptImages` as a JSON array of image IDs. |
| GET | `/customer/dashboard`, `/customer/impact` | Customer totals, recent activity and impact |
| GET | `/pickups/my-pickups` | Customer’s pickup list |
| POST | `/pickups` | Register one pickup for one or more available waste IDs |
| GET | `/pickups/:id`, `/pickups/:id/qr-code` | Customer owner, assigned operator or admin. QR returns a PNG data URL. |
| GET | `/pickups/scan/:trackingId` | Assigned collector or recycler lookup |
| PUT | `/pickups/:id/reschedule`, `/pickups/:id/cancel` | Customer adjusts a pickup that has not started |

Pickup creation accepts `wasteIds`, `customerName`, `contactNumber`, `pickupAddress`, `preferredDate`, `preferredTime`, and optional `remarks`. Times are `9:00 AM – 12:00 PM`, `12:00 PM – 3:00 PM` or `3:00 PM – 6:00 PM`.

## Collector and recycler

| Method | Path | Operation |
| --- | --- | --- |
| GET | `/collector/dashboard`, `/collector/pickups`, `/collector/pickups/:id` | Approved collector’s assigned work |
| PUT | `/collector/pickups/:id/status` | Confirm `Scheduled` or mark `Out for Pickup` |
| PUT | `/collector/pickups/:id/verify` | Per-item weight, quantity, condition, acceptance, reason and optional proof |
| PUT | `/collector/pickups/:id/collect`, `/collector/pickups/:id/deliver` | Record collection or delivery |
| POST | `/collector/pickups/:id/report-issue` | Failed attempt reason and optional remarks |
| GET | `/centres`, `/centres/:id` | Public centre information |
| GET | `/centres/my-centre` | Recycler centre application |
| POST | `/centres` | Recycler submits centre and private verification documents |
| PUT | `/centres/:id` | Owner or admin edits centre information |
| GET | `/centres/:id/documents/:documentId` | Owner or admin requests a signed download link |
| GET | `/recycler/dashboard`, `/recycler/incoming`, `/recycler/records`, `/recycler/records/:id`, `/recycler/reports` | Approved recycler’s centre-scoped views |
| POST | `/recycler/receive` | Pickup ID, accepted items with received weights, discrepancies and optional proof |
| PUT | `/recycler/records/:id/start`, `/recycler/records/:id/progress` | Start or update work |
| PUT | `/recycler/records/:id/complete` | Record verified outcome and credit points where applicable. Provide `recycledQuantity` for partial recycling. |

For file uploads use multipart form data. Use `proof` for collection, receipt and recycling proof files. When collector verification includes files, serialize `items` as JSON and include a zero-based `proofIndex` in each item with an uploaded proof. The `documents` field accepts up to five verification files. JPEG, PNG and WebP uploads are limited to 5 MB each. Centre documents also accept PDFs.

## Rewards and community

| Method | Path | Access or result |
| --- | --- | --- |
| GET | `/rewards`, `/rewards/:id` | Public demo reward catalogue |
| POST | `/rewards/:id/redeem` | Customer exchanges points for a demo voucher |
| GET | `/redemptions/my-redemptions` | Customer’s voucher history |
| GET | `/wallet`, `/wallet/transactions`, `/wallet/transactions/:id` | Customer’s wallet and ledger |
| GET | `/notifications` | Recipient’s page of notifications, with unread count |
| PUT | `/notifications/read-all`, `/notifications/:id/read` | Mark recipients’ messages as read |
| DELETE | `/notifications/:id` | Delete a recipient’s notification |
| GET | `/certificates`, `/certificates/:id` | Customer’s acknowledgement list and printable details |
| POST | `/support` | Customer opens ticket. Optional multipart `attachments` (up to three images). |
| GET | `/support/my-tickets` | Customer’s tickets |
| GET | `/support/:id`, `/support/:id/attachments/:attachmentId` | Ticket or attachment link for customer owner or admin |
| POST | `/support/:id/reply` | Add a stored reply |
| POST | `/feedback` | Customer rates a completed pickup once |
| GET | `/feedback/my-feedback` | Customer’s submitted feedback |

## Administration

All paths in this table require an administrator account.

| Method | Path | Operation |
| --- | --- | --- |
| GET | `/admin/dashboard`, `/admin/reports` | Platform statistics and impact |
| GET | `/admin/users`, `/admin/users/:id` | Search accounts and view related activity |
| PUT | `/admin/users/:id/status`, `/admin/users/:id/approval` | Account activation or operator approval |
| GET | `/admin/centres`, `/admin/categories`, `/admin/waste` | Inspect centre, category and waste data |
| PUT | `/admin/centres/:id/approval` | Approve, reject, activate or deactivate a centre |
| GET | `/admin/pickups` | Review and filter pickup requests, including `failed=true` |
| PUT | `/admin/pickups/:id/approve`, `/admin/pickups/:id/reject` | Approve or reject a pickup |
| PUT | `/admin/pickups/:id/assign`, `/admin/pickups/:id/reschedule` | Assign collector and centre or save a new schedule |
| GET | `/admin/recycling`, `/admin/recycling/:id` | Inspect recycling records |
| GET, POST | `/admin/rewards` | Review and create rewards |
| PUT, DELETE | `/admin/rewards/:id` | Update or deactivate a reward |
| GET | `/admin/transactions`, `/admin/redemptions` | Review ledger and redemptions |
| POST | `/admin/wallet-adjustment` | Adjust a balance with customer ID, direction, points and reason |
| GET | `/admin/support`, `/admin/feedback` | Inspect tickets and feedback |
| PUT | `/admin/support/:id/status` | Change ticket status |
| GET, PUT | `/admin/settings` | Platform support email and four ascending badge milestones |
