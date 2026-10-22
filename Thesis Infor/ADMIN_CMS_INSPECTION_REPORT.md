# Admin CMS Inspection Report

## Purpose

This report documents the current Admin frontend implementation for the Blue Boy Shop / ecommerce-mini thesis project and evaluates whether the Admin area can safely be redesigned into a CMS-style Admin Panel.

This is an inspection and planning document only. It does not require backend, database, API, or authentication changes for the initial Admin layout improvement.

## Current Structure

The frontend Admin area is implemented inside the same React application as the customer ecommerce pages.

The main router is:

- `ecommerce-frontend/src/App.jsx`

All routes currently render under the same global layout:

- `ecommerce-frontend/src/components/Navbar.jsx`
- `ecommerce-frontend/src/components/Footer.jsx`

This means Admin pages currently share the same visual navigation system as customer-facing pages. As a result, the Admin experience feels more like a normal ecommerce website than a business management panel.

### Current Admin Routes

| Route | Component | Access |
| --- | --- | --- |
| `/dashboard` | `Dashboard` | Admin only |
| `/admin/products` | `ProductAdmin mode="admin"` | Admin only |
| `/admin/products/restore` | `RestoreProduct` | Admin only |
| `/admin/users` | `AdminUsers` | Admin only |
| `/admin/activity-logs` | `ActivityLogs` | Admin only |
| `/orders` | `OrderHistory` | Logged-in users; admin/staff get management controls |
| `/orders/:id` | `Invoice` | Logged-in users |

### Current Customer Routes

| Route | Component | Purpose |
| --- | --- | --- |
| `/home` | `ProductAdmin mode="shop"` | Customer homepage/shop listing |
| `/category/:id` | `CategoryProducts` | Products by category |
| `/product/:id` | `ProductDetail` | Product detail page |
| `/cart` | `Cart` | Cart page |
| `/checkout` | `Checkout` | Checkout page |
| `/order-success` | `OrderSuccess` | Post-order success/payment guidance |
| `/orders` | `OrderHistory` | Customer order history, also reused for admin/staff |
| `/orders/:id` | `Invoice` | Invoice/receipt page |

### Authentication Wrapper

Admin route protection is handled by:

- `ecommerce-frontend/src/components/ProtectedRoute.jsx`

The implementation checks:

- `localStorage.getItem("token")`
- `localStorage.getItem("user")`
- `user.role === "admin"` when `adminOnly={true}`

If no token exists, the user is redirected to `/login`.

If an admin-only page is requested by a non-admin user, the user is redirected to `/home`.

## Current Admin Navigation

The Admin navigation is generated inside:

- `ecommerce-frontend/src/components/Navbar.jsx`

For an admin user, the current primary links are:

| Link | Route |
| --- | --- |
| Dashboard | `/dashboard` |
| Home | `/home` |
| Cart | `/cart` |
| Orders | `/orders` |
| Admin | `/admin/products` |
| Logs | `/admin/activity-logs` |

This confirms the main user experience issue: the Admin navigation still includes customer-oriented items such as Home and Cart, and does not present a shop-owner/staff management workflow.

## CMS Features Already Available

The project already has several Admin/CMS features implemented, but they are not organized into a dedicated CMS-style interface.

### Dashboard

File:

- `ecommerce-frontend/src/pages/Dashboard.jsx`

Implemented dashboard functionality includes:

- Revenue summary
- Total order count
- Product count
- Total stock count
- Low-stock count
- In-stock/out-of-stock counts
- Pending/completed/cancelled order counts
- Average order value
- Monthly revenue/order comparison
- Chart.js charts through `react-chartjs-2`
- Recent order/customer-derived information
- Top selling product calculation from completed orders
- Low-stock product list logic
- Dark/light dashboard theme stored in `localStorage`

Backend/API used:

- `GET /orders`
- `GET /products`

### Product Management

File:

- `ecommerce-frontend/src/ProductAdmin.jsx`

Admin product functionality includes:

- Product creation
- Product editing
- Product soft deletion
- Product restore entry point
- Product visibility toggle
- Product search
- Product filtering by category
- Product sorting
- Main image upload
- Detail image upload
- Gallery image upload
- Video upload
- Stock field during create/edit
- Add-stock action
- Low-stock filter
- Out-of-stock filter
- Active/hidden product state
- Category-aware product form behavior

Backend/API used:

- `GET /products`
- `POST /products`
- `PUT /products/{product}`
- `DELETE /products/{product}`
- `PUT /products/{id}/add-stock`
- `PUT /products/{id}/toggle-active`
- `GET /products-trash`
- `PUT /products/{id}/restore`
- `DELETE /products/{id}/force-delete`

Important note:

`ProductAdmin.jsx` is shared by both customer and admin experiences:

- `/home` renders `ProductAdmin mode="shop"`
- `/admin/products` renders `ProductAdmin mode="admin"`

This is the biggest frontend coupling risk. Any redesign of this component must avoid changing the customer homepage behavior accidentally.

### Category Management

File:

- `ecommerce-frontend/src/ProductAdmin.jsx`

Category management exists, but it is embedded inside the product admin page rather than being a standalone Admin/CMS page.

Implemented category functionality includes:

- Category list
- Category create form
- Category edit form
- Category delete action
- Category image upload
- Category description

Backend/API used:

- `GET /categories`
- `POST /categories`
- `PUT /categories/{category}`
- `DELETE /categories/{category}`

### Stock / Inventory

Files:

- `ecommerce-frontend/src/ProductAdmin.jsx`
- `ecommerce-frontend/src/pages/Dashboard.jsx`

Implemented inventory functionality includes:

- Product stock quantity
- Stock totals
- Low-stock count
- Out-of-stock count
- Low-stock filter
- Out-of-stock filter
- Low-and-out-stock attention filter
- Add-stock action per product
- Stock deduction/restoration through order status changes in backend logic

Backend/API used:

- `GET /products`
- `PUT /products/{id}/add-stock`
- `PUT /orders/{id}/status`

Partially missing:

- Dedicated inventory page
- Configurable low-stock threshold
- Persistent low-stock notifications
- Supplier-linked stock receiving
- Stock movement history

### Orders

File:

- `ecommerce-frontend/src/pages/OrderHistory.jsx`

Implemented order functionality includes:

- Order list
- Search by customer name
- Status filtering via query string
- Pending/completed/cancelled counts
- Total revenue for admin/staff view
- Admin/staff status update controls
- Admin/staff order checked/verified action
- Invoice link per order
- Customer-specific behavior for normal users

Backend/API used:

- `GET /orders`
- `PUT /orders/{id}/status`
- `PUT /orders/{id}/checked`
- `GET /orders/{id}`

Important note:

`OrderHistory.jsx` is shared by customer, staff, and admin experiences. A CMS redesign should wrap or reuse this page carefully so customer order history is not broken.

### Customers / Users / Staff

File:

- `ecommerce-frontend/src/pages/AdminUsers.jsx`

Implemented user management functionality includes:

- User list
- User statistics
- Admin count
- Staff count
- Customer count
- Search by name/email
- Filter by role
- Create user
- Edit user name/email
- Change user role
- Reset user password
- Delete user
- Protection against deleting/changing current user or last admin

Backend/API used:

- `GET /users`
- `GET /users-stats`
- `POST /users`
- `PUT /users/{id}`
- `PUT /users/{id}/role`
- `PUT /users/{id}/reset-password`
- `DELETE /users/{id}`

### Logs

File:

- `ecommerce-frontend/src/pages/ActivityLogs.jsx`

Implemented log functionality includes:

- Activity log list
- Search logs
- Filter by action
- Log statistics
- Pagination
- View active logs
- View trashed logs
- Move log to trash
- Restore log
- Display admin/target user labels
- Action label mapping for product, category, user, stock, and order actions

Backend/API used:

- `GET /activity-logs`
- `GET /activity-logs-trash`
- `DELETE /activity-logs/{activityLog}`
- `PUT /activity-logs/{id}/restore`

### Invoices / Receipts

File:

- `ecommerce-frontend/src/pages/Invoice.jsx`

Implemented invoice functionality includes:

- Invoice view for an order
- Customer/order/payment/shipping information display
- Order item display
- Invoice number formatting
- Client-side PDF generation using `html2canvas` and `jsPDF`
- Print/download style workflow

Backend/API used:

- `GET /orders/{id}`

Important note:

Invoices exist as an order detail page, but there is no dedicated Admin invoice management page.

### Payments

Files:

- `ecommerce-frontend/src/pages/Checkout.jsx`
- `ecommerce-frontend/src/pages/OrderSuccess.jsx`
- `ecommerce-frontend/src/pages/Invoice.jsx`
- `ecommerce-frontend/src/pages/OrderHistory.jsx`
- `app/Http/Controllers/Api/OrderController.php`

Implemented payment-related functionality includes:

- `payment_method` stored on orders
- Checkout payment method selection
- Order success page showing payment instructions/QR assets
- Payment method displayed on invoice
- Order checked action for admin/staff
- Order status management

Partially missing:

- Dedicated Admin payment page
- Payment proof upload
- Transaction/reference ID workflow
- Payment verification status separate from order status
- Payment callbacks/webhooks
- Payment provider API integration

## Missing Features

The following Admin/CMS features are either missing or only partially represented by existing pages:

| Desired CMS Area | Status |
| --- | --- |
| Dashboard | Exists |
| Products | Exists |
| Categories | Exists, but embedded in product admin page |
| Stock / Inventory | Partially exists |
| Orders | Exists, but uses shared customer/admin order page |
| Customers | Partially exists through user management |
| Suppliers | Missing |
| Payments | Partially exists through order payment method/status |
| Invoices | Partially exists through individual order invoice page |
| Reports | Partially exists through dashboard charts |
| Users / Staff | Exists |
| Logs | Exists |

## Backend Support Relevant To CMS

File:

- `routes/api.php`

The backend already exposes admin routes for:

- Category management
- Product management
- Product stock adjustment
- Product visibility toggle
- Product soft-delete restore
- User management
- Activity logs

Admin routes are protected by:

- `auth:sanctum`
- `admin` middleware

File:

- `app/Http/Middleware/AdminMiddleware.php`

The middleware allows only users with:

```php
$user->role === 'admin'
```

Orders are protected by `auth:sanctum`, and order management behavior is implemented inside `OrderController`.

File:

- `app/Http/Controllers/Api/OrderController.php`

Important order behavior:

- Customers see only their own orders.
- Admin and staff can see all orders.
- Admin and staff can update order status.
- Admin and staff can mark orders as checked.
- Product stock is deducted when an order moves to completed.
- Product stock is restored when a completed order moves away from completed.

## Reusable Components / Logic For CMS Layout

The following existing pieces can be reused:

- `ProtectedRoute` for route protection.
- `Dashboard` for the Admin dashboard page.
- `AdminUsers` for Users/Staff/Customers management.
- `ActivityLogs` for Logs.
- `RestoreProduct` for deleted product recovery.
- `OrderHistory` for an initial Admin orders page.
- `Invoice` for invoice viewing.
- Product/category/inventory functions inside `ProductAdmin`.
- Existing translations in `lang.js`.
- Existing Bootstrap and Bootstrap Icons styling.
- Existing Axios configuration in `main.jsx`.

## Safety / Risk Assessment

### Overall Risk

Converting the Admin area to a CMS-style layout is technically safe if the first phase is limited to frontend layout/routing only.

Risk level: medium-low.

### Main Risks

1. `ProductAdmin.jsx` is shared between customer and admin modes.
   - Customer homepage uses `ProductAdmin mode="shop"`.
   - Admin product page uses `ProductAdmin mode="admin"`.
   - Editing this component heavily could break customer browsing.

2. `OrderHistory.jsx` is shared by customers, staff, and admin.
   - Customers use it for personal order history.
   - Admin/staff use it for order management.
   - A CMS redesign must avoid removing customer behavior.

3. Global layout is currently shared.
   - `Navbar` and `Footer` wrap all routes in `App.jsx`.
   - Admin pages currently inherit customer navigation.
   - The cleanest change is to add a separate Admin layout and route admin pages through it.

4. Staff role behavior is mixed.
   - Backend allows staff to manage orders.
   - Frontend admin pages are mostly admin-only.
   - Staff-specific CMS access needs a deliberate authorization decision.

### Low-Risk Changes

- Add a new Admin layout component.
- Add a sidebar component.
- Wrap existing Admin pages with the new layout.
- Hide customer Navbar/Footer only on Admin routes.
- Link existing pages from the sidebar without changing business logic.

### Higher-Risk Changes

- Splitting `ProductAdmin.jsx` immediately.
- Rewriting product/category forms.
- Changing order status logic.
- Changing `ProtectedRoute` authorization rules.
- Adding supplier/payment/report backend functionality before documenting requirements.

## Recommended CMS Sidebar

Recommended sidebar based on Blue Boy Shop requirements and existing implementation:

| Sidebar Item | Route Recommendation | Implementation Status |
| --- | --- | --- |
| Dashboard | `/dashboard` | Exists |
| Products | `/admin/products` | Exists |
| Categories | `/admin/categories` later; initially section inside products | Embedded/partial |
| Stock / Inventory | `/admin/inventory` later; initially product stock filters | Partial |
| Orders | `/admin/orders` later; initially `/orders` | Exists/shared |
| Customers | `/admin/customers` later; initially `/admin/users` filtered | Partial |
| Suppliers | `/admin/suppliers` later | Missing |
| Payments | `/admin/payments` later | Partial/missing |
| Invoices | `/admin/invoices` later; initially order invoice links | Partial |
| Reports | `/admin/reports` later; initially dashboard charts | Partial |
| Users / Staff | `/admin/users` | Exists |
| Logs | `/admin/activity-logs` | Exists |

## Recommended Implementation Approach

### Phase 1: Layout-Only Admin CMS Shell

Create a frontend-only Admin layout without changing backend behavior:

- `ecommerce-frontend/src/layouts/AdminLayout.jsx`
- `ecommerce-frontend/src/components/admin/AdminSidebar.jsx`
- `ecommerce-frontend/src/components/admin/AdminTopbar.jsx`

Then wrap existing Admin pages in this layout:

- `/dashboard`
- `/admin/products`
- `/admin/products/restore`
- `/admin/users`
- `/admin/activity-logs`

Do not split `ProductAdmin.jsx` yet.

Do not change backend routes.

Do not change database tables.

Do not change authentication behavior.

### Phase 2: Route Organization

Once the shell is stable, add admin-specific route aliases while preserving existing routes:

- `/admin/dashboard`
- `/admin/orders`
- `/admin/invoices`
- `/admin/customers`
- `/admin/inventory`

The original routes can remain temporarily to avoid breaking links.

### Phase 3: Extract Admin Modules Carefully

After layout stabilization, split large shared components only where useful:

- Extract category management from `ProductAdmin.jsx` into a dedicated Admin category page.
- Extract inventory/stock controls into a dedicated Admin inventory page.
- Keep the customer homepage behavior unchanged.

### Phase 4: Add Missing Thesis Features

After the CMS shell is working:

- Supplier management
- Dedicated payment verification
- Dedicated invoice list
- Reports/export
- Low-stock notifications
- Stock movement/history

These likely require backend/database/API changes and should be planned as separate phases.

## Conclusion

The current Admin area already contains many of the business-management functions required by the thesis, but the user experience is still arranged like a customer ecommerce website.

A CMS-style Admin Panel is appropriate for this project and aligns with the shop owner's interview requirements:

- Easier product and stock management
- Low-stock visibility
- Order management
- Customer/user/staff management
- Payment/invoice/report workflows
- Shop-owner-focused interface instead of customer shopping navigation

The safest next step is a frontend-only Admin layout/sidebar refactor that reuses existing working pages and keeps customer-facing ecommerce routes untouched.
