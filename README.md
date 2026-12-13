# EcoBridge

EcoBridge is a MERN application for scheduling doorstep electronics collection, tracking handoffs to recyclers, and earning points from verified recycling. The public homepage reports actual platform totals. Customers, collectors, recyclers, and administrators share the same pickup records through role-based dashboards.

## Stack

| Layer | Tools |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, React Router, Axios, Lucide, React Hot Toast, Recharts |
| API | Node.js, Express, Mongoose, bcrypt, JWT, HTTP-only cookies, Multer |
| Storage | MongoDB Atlas, Cloudinary |
| Tracking | qrcode, html5-qrcode, manual tracking ID |

## Run locally

Install Node.js 22.12 or later and npm. Install the dependencies from the project root.

```bash
npm install
```

Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`. These commands use Windows PowerShell.

```powershell
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

Use `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"` to generate a local JWT secret. Paste it into `server/.env`.

| Setting | Value |
| --- | --- |
| `MONGODB_URI` | Atlas driver connection string with a dedicated database name, for example `ecobridge`. |
| `JWT_SECRET` | A private random string of at least 32 characters. |
| `CLIENT_URL` | Frontend origin for credentialed requests and public certificate QR links. Default is `http://localhost:5173`. |
| `PORT` | API port, default `5000`. |
| `HOST` | Optional API bind address. Defaults to loopback in development and all interfaces in production. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Backend credentials from a Cloudinary product environment. |
| `NODE_ENV` | Use `development` locally and `production` for HTTPS hosting. |
| `VITE_API_URL` | Defaults to `/api`. Set an explicit backend API URL if hosting the frontend separately. |

In Atlas, create a cluster and database user, give the account read/write access to the EcoBridge database, and allow the development machine's IP in Network Access. Use Atlas's Connect → Drivers panel to copy the URI. URL-encode special characters in a URI password. Reward, pickup, registration, and receipt transactions also work against a local MongoDB replica set. See [Mongoose replica set connections](https://mongoosejs.com/docs/connections.html#replica_set_connections) and [MongoDB Atlas setup](https://www.mongodb.com/docs/atlas/getting-started/).

In Cloudinary, copy the product environment’s credentials into `server/.env`. EcoBridge creates subfolders for each upload type. Private centre and support files use authenticated delivery. Their authorized viewers receive a five-minute signed download link. Enable PDF delivery for the product environment if you plan to accept PDF documents. See [Cloudinary API keys](https://cloudinary.com/documentation/developer_onboarding_faq_find_credentials) and [authenticated delivery](https://cloudinary.com/documentation/control_access_to_media#authenticated_media_assets).

```bash
npm run dev
```

Open [EcoBridge locally](http://localhost:5173). The API health endpoint is [localhost:5000/api/health](http://localhost:5000/api/health). A server with an empty `MONGODB_URI` can serve the frontend and health endpoint. Database-dependent requests return a service-unavailable message. File upload endpoints need Cloudinary credentials even when local MongoDB is configured.

Use these commands to build and serve both parts of the application on one host.

```bash
npm run build
npm start
```

Set `CLIENT_URL` to the origin serving the build. Express serves `client/dist` and the API. When using production mode, serve the configured origin over HTTPS so browsers send the secure cookie. Use the same site for frontend and backend when possible because browser policies can block cookies in cross-site deployments. Vite proxies `/api` to port 5000 in development and preview. Adjust `client/vite.config.js` or the frontend API URL if using another API port.

For the separate Vercel frontend project, set its root directory to `client`. The build command in `client/vercel.json` uses the frontend's own `/api` URL, and the rewrite forwards those requests to the EcoBridge backend. This lets the browser use the session cookie on the frontend domain. Set the backend's `CLIENT_URL` to that frontend's public HTTPS origin. If you change the backend domain, update the rewrite destination.

## Demo database

Run the seed explicitly against an empty development database after configuring `server/.env`.

```bash
npm run seed
```

The script creates a fictional platform with 11 users, 2 recycling centres, 12 categories, 20 waste registrations, 15 pickups, 8 rewards and related recycling records, wallets, transactions, a voucher, acknowledgements, notifications and support tickets. It refuses to populate a database that already contains EcoBridge data. All demo passwords are hashed with bcrypt.

| Role | Demo email | Password |
| --- | --- | --- |
| Administrator | `admin@ecobridge.example` | `EcoBridgeDemo!24` |
| Customer | `aarav@ecobridge.example` | `EcoBridgeDemo!24` |
| Collector | `rohan@ecobridge.example` | `EcoBridgeDemo!24` |
| Recycler | `mehul@ecobridge.example` | `EcoBridgeDemo!24` |

For a database that will use real accounts, set `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_MOBILE` and a private `ADMIN_PASSWORD` in the server environment and run `npm run seed:admin` once. Remove those variables from the environment after creating the account. Create waste categories before registering waste, then approve collectors and recycler centre applications as they arrive.

## Role workflow

| Role | Typical workflow |
| --- | --- |
| Customer | Register waste with up to five images. Select available items and request a pickup. View the timeline, QR code and collector details. Review points, redeem rewards, or print an acknowledgement after eligible recycling. |
| Administrator | Approve collector and recycler accounts and their centre listings. Review a pickup, approve it and assign an eligible collector and centre. Reschedule a failed pickup and inspect rewards, wallets, feedback, reports and support. |
| Collector | Confirm the schedule, start the pickup, and open it using a QR code or tracking ID. Verify each item, record collection and deliver it to the assigned centre. |
| Recycler | Submit centre details for review. Open a delivery, confirm receipt with per-item weights, then start and complete individual recycling records. Add proof and explain weight discrepancies when they occur. |

## Project structure

```text
client/
  public/           Homepage and catalogue images
  src/
    components/     Shared forms, dashboard layout, tables and timeline
    context/        Signed-in user, session loading and notification count
    pages/          Public and role-specific screens
    api.js          Credentialed Axios client
server/
  config/           MongoDB and Cloudinary configuration
  controllers/      REST operations and business rules
  middleware/       Session, role and upload checks
  models/           Mongoose schemas and indexes
  routes/           Express routes
  seed/             Explicit demo and administrator scripts
  test/             HTTP integration scenarios
  utils/            Validation, pickup history, notification and points helpers
docs/               API reference and Postman collection
shared/             Initial category descriptions and demo rates
```

## Database relationships and business logic

| Collection | Relationships and purpose |
| --- | --- |
| User | One account schema for all four roles. Customers own waste, pickups, one wallet and support tickets. A recycler can own one centre. |
| WasteCategory | One category can describe many waste registrations and be accepted by multiple centres. Stores the editable points-per-kilogram rate. |
| Waste | References a customer, category, and current pickup. Stores the requested details, collector’s verification and final recycled result. |
| Pickup | References the customer, collector, centre and one or more waste registrations. Embeds the status timeline. |
| RecyclingCentre | References the recycler account and accepted categories. Private verification documents are available to the owner and administrators. |
| RecyclingRecord | References a pickup, waste item, recycler and centre. A unique pickup-and-waste pair prevents duplicate receipts. |
| Wallet, Transaction | A unique wallet belongs to each customer. Ledger entries record each credit or debit, with a unique reference and any applicable rate. |
| Reward, Redemption | A reward has a point cost and stock. Each redemption records the customer, reward, cost, expiry and unique demo voucher. |
| Notification, SupportTicket | Notifications belong to recipients. A ticket can reference a customer and pickup and embeds support replies. |
| Feedback, Certificate | Each completed pickup allows one feedback entry. A pickup with positive verified recycled weight can have one acknowledgement. |
| PlatformSettings | Stores the support address and the four configurable weight milestones. Badges are calculated on request. |

The pickup reservation and waste flags are committed together. A cancellation or rejection releases the items for a future pickup and keeps the original pickup history. A failed attempt retains its reason in history when rescheduled. Collector and recycler scans use the authenticated account’s assignments to authorize access.

Rewards apply `Math.round(recycledWeight * pointsPerKg)` to each completed recycling record, then add those rounded points across the pickup. For example, 5 kg of laptops at 80 points per kg earns 400 points. Every positive credit stores the rate and a unique record-based reference in the same database transaction as the wallet and recycling update. The final item closes the pickup and makes its acknowledgement available. A reward redemption updates wallet balance and stock and records the voucher atomically. Administrators must record a reason for manual adjustments.

The impact screens use recorded weights and quantities. Badge thresholds use verified recycled weights. Printing a certificate uses the browser’s Print or Save as PDF option. The certificate describes an EcoBridge recycling acknowledgement. Public verification omits the customer’s identity.

## API and verification

- [REST API documentation](docs/API.md)
- [Postman collection](docs/EcoBridge.postman_collection.json)
- `npm run build` compiles the production frontend.
- `npm test` runs the HTTP integration suite when `ECOBRIDGE_TEST_URI` points at an authorized MongoDB replica set. The suite creates and removes a temporary database and uses stubbed Cloudinary network calls. For Windows PowerShell, set `$env:ECOBRIDGE_TEST_URI = 'mongodb://127.0.0.1:27017/?replicaSet=rs0'` before running it.
- Postman’s **Auth smoke** folder tests registration, the session cookie, role denial and logout. Run it against a development database. It creates a test account.
- To verify real Cloudinary delivery, attach an image to a waste registration and a PDF or image to a centre application. Review the centre document as an administrator and check that the app issues a signed link.
- Scan a pickup QR in Chrome or Edge over HTTPS or localhost, or use the file picker or manual tracking ID. Confirm that a collector or recycler sees only their own assignments.

## Artwork

The built-in image generation tool created the [homepage workshop photo](client/public/images/recycling-workshop.webp) and the [12 waste category photos](client/public/images/categories).

**Homepage prompt**

> Use case: photorealistic-natural. Create a landscape 3:2 website hero photograph for an Indian electronic waste recycling organization. Documentary editorial photograph of a young Indian recycling technician with dark hair, clear safety glasses and protective gloves, wearing a dark forest green work jacket, carefully examining an old circuit board at a workbench in a clean realistic electronics repair and recycling workshop. Middle distance framing from the waist up, technician center-right, clearly discernible stacked computer equipment and components in foreground and soft focus shelves, warm natural side light and earthy moss-green tonal grading, authentic cinematic detail. No text, labels, logos or watermarks.

**Category prompt**

> Use case: product-mockup. Produce a single landscape 4:3 photo contact sheet for an electronic waste recycling website with exactly FOUR strictly equal columns and THREE strictly equal rows, 12 photographs, no margin, no gutter, each cell with clean hard rectangular edges and no overlapping items. Each is a centered realistic studio photo of old electronics, all objects fully within the center 65% of their cell against a soft solid pale sage or warm gray backdrop. Read order left to right. Row 1: old smartphones; an open used laptop; a black desktop computer tower and monitor; a digital tablet. Row 2: a group of AA and rechargeable batteries; a coil of USB charging cables and an adapter; an older flat panel television; a desktop printer. Row 3: a computer mouse and headphones; a small toaster and blender; a green circuit board and computer RAM; assorted small remotes and old digital gadgets. Modern editorial product photography in muted natural colors, consistent soft side lighting and camera perspective. Do not add text, letters, brand logos, graphic ornaments or divider lines.
