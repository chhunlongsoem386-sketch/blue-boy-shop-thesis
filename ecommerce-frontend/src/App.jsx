import TelegramAddAccountLayout from "./components/TelegramAddAccountLayout";
import TelegramSessionTransitionGate from "./components/TelegramSessionTransitionGate";
import { safeLocalStorageGet } from "./utils/safeStorage.js";
import TelegramStartupErrorBoundary from "./components/TelegramStartupErrorBoundary";
import TelegramActivationLayout from "./components/TelegramActivationLayout";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense, useState } from "react";
import langData from "./lang";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminLayout from "./layouts/AdminLayout";


import { ROLE_ACCESS } from "./utils/roleAccess";
import TelegramEntryRoute from "./pages/TelegramEntryRoute";

const TelegramAccounts = lazy(() => import("./pages/TelegramAccounts"));
const TelegramManageAccounts = lazy(() => import("./pages/TelegramManageAccounts"));
const TelegramAddAccount = lazy(() => import("./pages/TelegramAddAccount"));
const TelegramSwitchAccount = lazy(() => import("./pages/TelegramSwitchAccount"));
const MyProfile = lazy(() => import("./pages/MyProfile"));
const Login = lazy(() => import("./pages/Login"));
const GoogleComplete = lazy(() => import("./pages/GoogleComplete"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Cart = lazy(() => import("./pages/Cart"));
const Wishlist = lazy(() => import("./pages/Wishlist"));
const OrderHistory = lazy(() => import("./pages/OrderHistory"));
const Invoice = lazy(() => import("./pages/Invoice"));
const OrderSuccess = lazy(() => import("./pages/OrderSuccess"));
const CategoryProducts = lazy(() => import("./pages/CategoryProducts"));
const RestoreProduct = lazy(() => import("./pages/RestoreProduct"));
const ProductAdmin = lazy(() => import("./ProductAdmin"));
const ProductVariantsAdmin = lazy(() => import("./pages/ProductVariantsAdmin"));
const ProductDetail = lazy(() => import("./ProductDetail"));
const AdminUsers = lazy(() => import("./pages/AdminUsers"));
const ActivityLogs = lazy(() => import("./pages/ActivityLogs"));
const AdminInventory = lazy(() => import("./pages/AdminInventory"));
const AdminStockHistory = lazy(() => import("./pages/AdminStockHistory"));
const AdminCustomers = lazy(() => import("./pages/AdminCustomers"));
const AdminInvoices = lazy(() => import("./pages/AdminInvoices"));
const AdminCategories = lazy(() => import("./pages/AdminCategories"));
const AdminReports = lazy(() => import("./pages/AdminReports"));
const AdminPayments = lazy(() => import("./pages/AdminPayments"));
const AdminOrderDetail = lazy(() => import("./pages/AdminOrderDetail"));
const AdminWalkInSale = lazy(() => import("./pages/AdminWalkInSale"));
const CustomerOrderDetail = lazy(() => import("./pages/CustomerOrderDetail"));
const Register = lazy(() => import("./pages/Register"));
const Checkout = lazy(() => import("./pages/Checkout"));
const PaymentSimulator = lazy(() => import("./pages/PaymentSimulator"));
const AbaPayment = lazy(() => import("./pages/AbaPayment"));
const WorkspaceProfile = lazy(() => import("./pages/StaffProfile"));
const TelegramRegister = lazy(() => import("./pages/TelegramRegister"));
const TelegramVerifyEmail = lazy(() => import("./pages/TelegramVerifyEmail"));
const TelegramShop = lazy(() => import("./pages/TelegramShop"));
const TelegramCart = lazy(() => import("./pages/TelegramCart"));
const TelegramOrders = lazy(() => import("./pages/TelegramOrders"));
const TelegramOrderDetail = lazy(() => import("./pages/TelegramOrderDetail"));
const TelegramAddressCreate = lazy(() => import("./pages/TelegramAddressCreate"));
const TelegramAddressEdit = lazy(() => import("./pages/TelegramAddressEdit"));
const TelegramCheckout = lazy(() => import("./pages/TelegramCheckout"));
const TelegramCheckoutShippingAddress = lazy(() => import("./pages/TelegramCheckoutShippingAddress"));
const TelegramAbaPayment = lazy(() => import("./pages/TelegramAbaPayment"));
const TelegramProductDetail = lazy(() => import("./pages/TelegramProductDetail"));
const CheckoutShippingAddress = lazy(() => import("./pages/CheckoutShippingAddress").then(module => ({ default: module.CheckoutShippingAddress })));
const CheckoutShippingAddressEditor = lazy(() => import("./pages/CheckoutShippingAddress").then(module => ({ default: module.CheckoutShippingAddressEditor })));

const withAdminLayout = (children, lang, setLang, roles = ROLE_ACCESS.admin) => (
  <ProtectedRoute roles={roles}>
    <AdminLayout lang={lang} setLang={setLang}>
      {children}
    </AdminLayout>
  </ProtectedRoute>
);

function App() {
    const [lang, setLang] = useState(safeLocalStorageGet("lang") || "KH");
  return (
    <Router>
      <Suspense fallback={<p role="status" className="p-3 text-center">{(langData[lang] || langData.EN).loading}</p>}>
      <Routes>
        <Route element={<TelegramStartupErrorBoundary errorCode="BBS-ACTIVATION"><TelegramActivationLayout lang={lang} setLang={setLang} /></TelegramStartupErrorBoundary>}>
        <Route element={<TelegramSessionTransitionGate />}>
        <Route path="/telegram-app/accounts/add" element={<TelegramAddAccountLayout />}>
          <Route index element={<TelegramAddAccount key="hub" />} />
          <Route path="existing" element={<TelegramAddAccount key="existing" existing />} />
          <Route path="register" element={<TelegramRegister addAccount />} />
          <Route path="register/verify" element={<TelegramVerifyEmail addAccount />} />
        </Route>
        <Route path="/telegram-app/accounts" element={<TelegramAccounts />} />
        <Route path="/telegram-app/accounts/manage" element={<TelegramManageAccounts />} />
        <Route path="/telegram-app/profile" element={<MyProfile lang={lang} setLang={setLang} telegramMode />} />
        <Route path="/telegram-app/profile/addresses" element={<CheckoutShippingAddress lang={lang} mode="telegram-profile" />} />
        <Route path="/telegram-app/profile/addresses/new" element={<CheckoutShippingAddressEditor lang={lang} mode="telegram-profile" />} />
        <Route path="/telegram-app/profile/addresses/:id/edit" element={<CheckoutShippingAddressEditor lang={lang} mode="telegram-profile" />} />
        <Route path="/telegram-app/switch-account" element={<TelegramSwitchAccount />} />
        <Route path="/telegram-app" element={<TelegramStartupErrorBoundary errorCode="BBS-ENTRY"><TelegramEntryRoute /></TelegramStartupErrorBoundary>} />
        <Route path="/telegram-app/register" element={<TelegramRegister />} />
        <Route path="/telegram-app/register/verify" element={<TelegramVerifyEmail />} />
        <Route path="/telegram-app/shop" element={<TelegramShop />} />
        <Route path="/telegram-app/cart" element={<TelegramCart />} />
        <Route path="/telegram-app/orders" element={<TelegramOrders />} />
        <Route path="/telegram-app/orders/:id" element={<TelegramOrderDetail />} />
        <Route path="/telegram-app/addresses/new" element={<TelegramAddressCreate />} />
        <Route path="/telegram-app/addresses/:id/edit" element={<TelegramAddressEdit />} />
        <Route path="/telegram-app/checkout" element={<TelegramCheckout />} />
        <Route path="/telegram-app/checkout/shipping-address" element={<TelegramCheckoutShippingAddress />} />
        <Route path="/telegram-app/payment/:merchantTranId" element={<TelegramAbaPayment />} />
        <Route path="/telegram-app/product/:id" element={<TelegramProductDetail />} />
        </Route>
        </Route>
        <Route
          path="/dashboard"
          element={withAdminLayout(<Dashboard lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/products"
          element={withAdminLayout(<ProductAdmin mode="admin" lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/products/new"
          element={withAdminLayout(<ProductAdmin key="product-new" mode="admin" formPage lang={lang} />, lang, setLang)}
        />
        <Route
          path="/admin/products/:id/edit"
          element={withAdminLayout(<ProductAdmin key="product-edit" mode="admin" formPage lang={lang} />, lang, setLang)}
        />
        <Route
          path="/admin/products/:id/variants"
          element={withAdminLayout(<ProductVariantsAdmin lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/categories"
          element={withAdminLayout(<AdminCategories lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/products/restore"
          element={withAdminLayout(<RestoreProduct lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/users"
          element={withAdminLayout(<AdminUsers lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/customers"
          element={withAdminLayout(<AdminCustomers lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/activity-logs"
          element={withAdminLayout(<ActivityLogs lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/inventory"
          element={withAdminLayout(<AdminInventory lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/stock-history"
          element={withAdminLayout(<AdminStockHistory lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/orders"
          element={withAdminLayout(<OrderHistory lang={lang} mode="admin" />, lang, setLang, ROLE_ACCESS.operations)}
        />

        <Route
          path="/admin/orders/walk-in"
          element={withAdminLayout(<AdminWalkInSale lang={lang} />, lang, setLang, ROLE_ACCESS.operations)}
        />

        <Route
          path="/admin/invoices"
          element={withAdminLayout(<AdminInvoices lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/orders/:id"
          element={withAdminLayout(<Invoice lang={lang} mode="admin" />, lang, setLang, ROLE_ACCESS.operations)}
        />

        <Route
          path="/admin/orders/:id/detail"
          element={withAdminLayout(<AdminOrderDetail lang={lang} />, lang, setLang, ROLE_ACCESS.operations)}
        />

        <Route
          path="/admin/payments"
          element={withAdminLayout(<AdminPayments lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/reports"
          element={withAdminLayout(<AdminReports lang={lang} />, lang, setLang)}
        />

        <Route
          path="/admin/profile"
          element={withAdminLayout(<WorkspaceProfile lang={lang} setLang={setLang} />, lang, setLang, ROLE_ACCESS.operations)}
        />

        <Route
          path="/staff/profile"
          element={withAdminLayout(<WorkspaceProfile lang={lang} setLang={setLang} />, lang, setLang, ROLE_ACCESS.staff)}
        />

        <Route
          path="/*"
          element={
            <>
              <Navbar lang={lang} setLang={setLang} />

              <Routes>
                <Route path="/" element={<Navigate to="/home" replace />} />

                <Route path="/auth/google/complete" element={<GoogleComplete lang={lang} setLang={setLang} />} />
                <Route path="/login" element={<Login lang={lang} setLang={setLang} />} />
                <Route path="/register" element={<Register lang={lang} setLang={setLang} />} />
                <Route path="/verify-email" element={<VerifyEmail lang={lang} setLang={setLang} />} />
                <Route path="/forgot-password" element={<ForgotPassword lang={lang} setLang={setLang} />} />
                <Route path="/reset-password" element={<ResetPassword lang={lang} setLang={setLang} />} />

                {/* <Route
                  path="/home"
                  element={
                    <ProtectedRoute>
                      <ProductAdmin mode="shop" />
                    </ProtectedRoute>
                  }
                /> */}

                <Route path="/home" element={<ProductAdmin mode="shop" lang={lang} />} />
                <Route path="/category/:id" element={<CategoryProducts lang={lang} />} />

                {/* <Route
                  path="/cart"
                  element={
                    <ProtectedRoute>
                      <Cart />
                    </ProtectedRoute>
                  }
                /> */}

                <Route path="/cart" element={<Cart lang={lang} />} />

                <Route
                  path="/product/:id"
                  element={<ProductDetail lang={lang} />}
                />

                <Route
                    path="/my-profile"
                    element={<ProtectedRoute roles={ROLE_ACCESS.customer}><MyProfile lang={lang} setLang={setLang} /></ProtectedRoute>}
                />
                <Route path="/wishlist" element={<ProtectedRoute roles={ROLE_ACCESS.customer}><Wishlist lang={lang} /></ProtectedRoute>} />
                <Route path="/my-profile/addresses" element={<ProtectedRoute roles={ROLE_ACCESS.customer}><CheckoutShippingAddress lang={lang} mode="profile" /></ProtectedRoute>} />
                <Route path="/my-profile/addresses/new" element={<ProtectedRoute roles={ROLE_ACCESS.customer}><CheckoutShippingAddressEditor lang={lang} mode="profile" /></ProtectedRoute>} />
                <Route path="/my-profile/addresses/:id/edit" element={<ProtectedRoute roles={ROLE_ACCESS.customer}><CheckoutShippingAddressEditor lang={lang} mode="profile" /></ProtectedRoute>} />
                <Route path="/checkout/shipping-address" element={<ProtectedRoute roles={ROLE_ACCESS.customer}><CheckoutShippingAddress lang={lang} /></ProtectedRoute>} />
                <Route path="/checkout/shipping-address/new" element={<ProtectedRoute roles={ROLE_ACCESS.customer}><CheckoutShippingAddressEditor lang={lang} /></ProtectedRoute>} />
                <Route path="/checkout/shipping-address/:id/edit" element={<ProtectedRoute roles={ROLE_ACCESS.customer}><CheckoutShippingAddressEditor lang={lang} /></ProtectedRoute>} />
                <Route
                    path="/checkout"
                    element={
                        <ProtectedRoute roles={ROLE_ACCESS.customer}>
                        <Checkout lang={lang} />
                        </ProtectedRoute>
                    }
                />

                <Route
                  path="/payment-simulator/:merchantTranId"
                  element={
                    <ProtectedRoute roles={ROLE_ACCESS.customer}>
                      <PaymentSimulator lang={lang} />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/aba-payment/:merchantTranId"
                  element={
                    <ProtectedRoute roles={ROLE_ACCESS.customer}>
                      <AbaPayment lang={lang} />
                    </ProtectedRoute>
                  }
                />

                <Route
                    path="/orders"
                    element={<ProtectedRoute roles={ROLE_ACCESS.customer}><OrderHistory lang={lang} /></ProtectedRoute>}
                />

                <Route
                  path="/orders/:id/detail"
                  element={
                    <ProtectedRoute roles={ROLE_ACCESS.customer}>
                      <CustomerOrderDetail lang={lang} />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/orders/:id"
                  element={
                    <ProtectedRoute roles={ROLE_ACCESS.customer}>
                      <Invoice lang={lang} />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/order-success"
                  element={
                    <ProtectedRoute roles={ROLE_ACCESS.customer}>
                      <OrderSuccess lang={lang} />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>

              <Footer lang={lang} />
            </>
          }
        />
      </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
