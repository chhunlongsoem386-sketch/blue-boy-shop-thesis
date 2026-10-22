import "./admin-customers-cleanup.css";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import langData from "../lang";
import UserAvatar from "../components/UserAvatar";
import { getOrderCustomerName } from "../utils/orderDisplay";

const getStatusBadge = (status, t) => {
  const normalized = status || "pending";

  if (normalized === "completed") {
    return <span className="badge bg-success">{t.completed}</span>;
  }

  if (normalized === "cancelled") {
    return <span className="badge bg-danger">{t.cancelled}</span>;
  }

  return <span className="badge bg-warning text-dark">{t.pending}</span>;
};

const formatMessage = (template, values) =>
  Object.entries(values).reduce(
    (message, [key, value]) => message.replace(`{${key}}`, value),
    template
  );

const getCustomerInitials = (name) => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return "?";

  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
};

const customerDate = (value) => value ? (
  <span className="customer-compact-date">
    <span>{new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" })}</span>
    <small>{new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</small>
  </span>
) : "—";

function AdminCustomers({ lang }) {
  const t = langData[lang] || langData.EN;
  const [customerProfiles, setCustomerProfiles] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      setError("");

      const [customersRes, ordersRes] = await Promise.all([
        axios.get("/admin/customers"),
        axios.get("/orders"),
      ]);

      setCustomerProfiles(Array.isArray(customersRes.data) ? customersRes.data : []);
      setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : []);
    } catch (err) {
      console.error(err);
      setError(t.failedToLoadCustomerData);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  const displayValue = (value) => {
    if (value === null || value === undefined || String(value).trim() === "") {
      return "-";
    }

    return value;
  };

  const customerRows = useMemo(() => {
    return customerProfiles.map((profile) => {
      const user = profile.user || {};
      const customerOrders = orders
        .filter((order) => String(order.user_id || "") === String(profile.user_id))
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

      const totalSpent = customerOrders.reduce(
        (sum, order) => sum + Number(order.total_amount || 0),
        0
      );
      const latestOrder = customerOrders[0] || null;
      const snapshotWithEmail = customerOrders.find((order) => order.customer_email);
      const snapshotWithPhone = customerOrders.find((order) => order.customer_phone);
      const snapshotWithTelegramNumber = customerOrders.find((order) => order.telegram_number);
      const snapshotWithAddress = customerOrders.find(
        (order) =>
          order.province ||
          order.district_khan ||
          order.commune_sangkat ||
          order.village ||
          order.address_detail ||
          order.delivery_location
      );

      return {
        id: profile.id,
        profileId: profile.id,
        userId: profile.user_id,
        profile_photo_url: user.profile_photo_url,
        name: user.name || (latestOrder ? getOrderCustomerName(latestOrder, t) : t.unknownCustomer),
        email: user.email || snapshotWithEmail?.customer_email || "-",
        emailVerified: user.email_verified_at !== null && user.email_verified_at !== undefined,
        phone: profile.phone || snapshotWithPhone?.customer_phone || "-",
        telegramNumber: profile.telegram_number || snapshotWithTelegramNumber?.telegram_number || "-",
        province: profile.province || snapshotWithAddress?.province || "-",
        districtKhan: profile.district_khan || snapshotWithAddress?.district_khan || "-",
        communeSangkat: profile.commune_sangkat || snapshotWithAddress?.commune_sangkat || "-",
        village: profile.village || snapshotWithAddress?.village || "-",
        addressDetail: snapshotWithAddress?.address_detail || "-",
        deliveryLocation: snapshotWithAddress?.delivery_location || "-",
        notes: profile.notes || profile.note || "-",
        orderCount: customerOrders.length,
        totalSpent,
        latestOrder,
        orders: customerOrders,
        createdAt: profile.created_at,
      };
    });
  }, [customerProfiles, orders, t.unknownCustomer]);

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();

    return customerRows.filter((customer) => {
      const searchableText = [
        customer.name,
        customer.email,
        customer.phone,
        customer.telegramNumber,
        customer.province,
        customer.districtKhan,
        customer.communeSangkat,
        customer.village,
        customer.addressDetail,
        customer.deliveryLocation,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = query ? searchableText.includes(query) : true;
      const matchesStatus =
        statusFilter === "all"
          ? true
          : statusFilter === "has_orders"
          ? customer.orderCount > 0
          : customer.orderCount === 0;

      return matchesSearch && matchesStatus;
    });
  }, [customerRows, search, statusFilter]);

  const selectedCustomer = useMemo(() => {
    return customerRows.find((customer) => customer.id === selectedCustomerId) || null;
  }, [customerRows, selectedCustomerId]);

  const hasCustomerFilters = search.trim() !== "" || statusFilter !== "all";

  const summary = useMemo(() => {
    const customersWithOrders = customerRows.filter(
      (customer) => customer.orderCount > 0
    ).length;
    const totalCustomerOrders = customerRows.reduce(
      (sum, customer) => sum + customer.orderCount,
      0
    );
    const totalCustomerSpending = customerRows.reduce(
      (sum, customer) => sum + customer.totalSpent,
      0
    );

    return {
      totalCustomers: customerRows.length,
      customersWithOrders,
      totalCustomerOrders,
      totalCustomerSpending,
    };
  }, [customerRows]);

  const summaryCards = [
    {
      label: t.customers,
      value: summary.totalCustomers,
      icon: "bi-people",
      tone: "primary",
      onClick: () => setStatusFilter("all"),
    },
    {
      label: t.adminCustomersWithOrders,
      value: summary.customersWithOrders,
      icon: "bi-bag-check",
      tone: "success",
      onClick: () => setStatusFilter("has_orders"),
    },
    {
      label: t.orders,
      value: summary.totalCustomerOrders,
      icon: "bi-receipt",
      tone: "neutral",
    },
    {
      label: t.adminCustomersTotalSpending,
      value: `$${summary.totalCustomerSpending.toFixed(2)}`,
      icon: "bi-cash-stack",
      tone: "info",
    },
  ];

  if (loading) {
    return (
      <div className="admin-customers-page customers-cleanup">
        <section className="admin-panel admin-customers-state">
          <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
          <span>{t.loading || "Loading..."}</span>
        </section>
      </div>
    );
  }

  return (
    <div className="admin-customers-page customers-cleanup">
      <section className="admin-customers-header">
        <div>
          <h1>{t.customers}</h1>
        </div>

        <div className="admin-customers-header-actions">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={fetchCustomers}
            disabled={loading}
          >
            <i className="bi bi-arrow-clockwise me-2" aria-hidden="true"></i>
            {t.refreshData}
          </button>
        </div>
      </section>

      {error && <div className="alert alert-danger mb-0">{error}</div>}

      <section className="admin-customers-summary-grid">
        {summaryCards.map((card) => {
          const Tag = card.onClick ? "button" : "div";

          return (
            <Tag
              type={card.onClick ? "button" : undefined}
              className={`admin-customers-summary ${card.tone}`}
              key={card.label}
              onClick={card.onClick}
            >
              <i className={`bi ${card.icon}`} aria-hidden="true"></i>
              <span>{card.label}</span>
              <strong>{card.value}</strong>
            </Tag>
          );
        })}
      </section>

      <section className="admin-panel admin-customers-filter-panel">
        <div className="admin-panel-header">
          <h2>{t.adminCustomersSearchFilters}</h2>
          <span className="admin-customers-result-count">
            {formatMessage(filteredCustomers.length === customerRows.length ? t.adminCustomersCount : t.adminCustomersFilteredCount,
              { count: filteredCustomers.length, total: customerRows.length })}
          </span>
        </div>

        <div className="row g-3 align-items-end">
          <div className="col-lg-7">
            <label className="form-label" htmlFor="customers-search">{t.searchCustomers}</label>
            <input
              id="customers-search"
              className="form-control"
              type="search"
              placeholder={t.searchCustomersPlaceholder}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="col-sm-7 col-lg-3">
            <label className="form-label" htmlFor="customers-status">{t.customerStatus}</label>
            <select
              id="customers-status"
              className="form-select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">{t.allCustomerStatuses}</option>
              <option value="has_orders">{t.hasOrders}</option>
              <option value="no_orders">{t.noOrders}</option>
            </select>
          </div>

          <div className="col-sm-5 col-lg-2">
            {hasCustomerFilters && (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary admin-customers-clear-btn"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                }}
              >
                <i className="bi bi-x-circle me-1" aria-hidden="true"></i>
                {t.clearFilters}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="admin-panel admin-customers-table-panel">
        {filteredCustomers.length === 0 ? (
          <div className="admin-customers-state">
            <i className="bi bi-person-x" aria-hidden="true"></i>
            <span>{t.noCustomersFound}</span>
          </div>
        ) : (
          <>
            <div className="table-responsive admin-customers-table-wrap">
              <table className="table align-middle admin-customers-table mb-0">
                <thead>
                  <tr>
                    <th>{t.customer}</th>
                    <th>{t.contact}</th>
                    <th>{t.telegram}</th>
                    <th>{t.orders}</th>
                    <th>{t.totalSpent}</th>
                    <th>{t.lastOrder}</th>
                    <th>{t.status}</th>
                    <th>{t.action}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((customer) => (
                    <tr key={customer.id}>
                      <td>
                        <div className="admin-customer-identity">
                          <strong>{customer.name}</strong>
                        </div>
                      </td>
                      <td>
                        <div className="admin-customer-contact">
                          <span className="admin-customer-email-line">
                            <span className="admin-customer-email-text" title={customer.email}>{customer.email}</span>
                            <i
                              className={`bi ${customer.emailVerified ? "bi-patch-check-fill is-verified" : "bi-exclamation-circle is-unverified"} admin-customer-email-verification-icon`}
                              role="img"
                              aria-label={`${t.email}: ${customer.emailVerified ? t.emailVerified : t.emailNotVerified}`}
                              title={customer.emailVerified ? t.emailVerified : t.emailNotVerified}
                            />
                          </span>
                          <small>{customer.phone}</small>
                        </div>
                      </td>
                      <td>
                        <div className="admin-customer-contact">
                          <span>{displayValue(customer.telegramNumber) === "-" ? <span className="admin-customer-telegram-empty">{t.adminCustomersNotConnected}</span> : displayValue(customer.telegramNumber)}</span>
                        </div>
                      </td>
                      <td>
                        <span className="admin-customer-count">{customer.orderCount}</span>
                      </td>
                      <td>
                        <strong className="admin-customer-total">
                          ${customer.totalSpent.toFixed(2)}
                        </strong>
                      </td>
                      <td>
                        {customerDate(customer.latestOrder?.created_at)}
                      </td>
                      <td>
                        {customer.orderCount > 0 ? (
                          <span className="badge bg-success">{t.hasOrders}</span>
                        ) : (
                          <span className="badge bg-secondary">{t.noOrders}</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => setSelectedCustomerId(customer.id)}
                        >
                          <i className="bi bi-eye me-1" aria-hidden="true"></i>
                          {t.details}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="admin-customers-mobile-list">
              {filteredCustomers.map((customer) => (
                <article className="admin-customer-mobile-card" key={customer.id}>
                  <div className="admin-customer-mobile-head">
                    <div className="admin-customer-identity">
                      <strong>{customer.name}</strong>
                    </div>
                    {customer.orderCount > 0 ? (
                      <span className="badge bg-success">{t.hasOrders}</span>
                    ) : (
                      <span className="badge bg-secondary">{t.noOrders}</span>
                    )}
                  </div>

                  <div className="admin-customer-mobile-contact">
                    <span className="admin-customer-email-line">
                      <i className="bi bi-envelope me-1" aria-hidden="true"></i>
                      <span className="admin-customer-email-text" title={customer.email}>{customer.email}</span>
                      <i
                        className={`bi ${customer.emailVerified ? "bi-patch-check-fill is-verified" : "bi-exclamation-circle is-unverified"} admin-customer-email-verification-icon`}
                        role="img"
                        aria-label={`${t.email}: ${customer.emailVerified ? t.emailVerified : t.emailNotVerified}`}
                        title={customer.emailVerified ? t.emailVerified : t.emailNotVerified}
                      />
                    </span>
                    <span>
                      <i className="bi bi-telephone me-1" aria-hidden="true"></i>
                      {customer.phone}
                    </span>
                    <span>
                      <i className="bi bi-telegram me-1" aria-hidden="true"></i>
                      {displayValue(customer.telegramNumber) === "-" ? <span className="admin-customer-telegram-empty">{t.adminCustomersNotConnected}</span> : displayValue(customer.telegramNumber)}
                    </span>
                  </div>

                  <div className="admin-customer-mobile-metrics">
                    <div>
                      <span>{t.orders}</span>
                      <strong>{customer.orderCount}</strong>
                    </div>
                    <div>
                      <span>{t.totalSpent}</span>
                      <strong>${customer.totalSpent.toFixed(2)}</strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary admin-customer-mobile-detail"
                    onClick={() => setSelectedCustomerId(customer.id)}
                  >
                    <i className="bi bi-eye me-1" aria-hidden="true"></i>
                    {t.details}
                  </button>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {selectedCustomer && (
        <div className="admin-customers-modal-backdrop" role="presentation">
          <section
            className="admin-customers-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-detail-title"
          >
            <div className="admin-customers-modal-header">
              <div className="admin-customers-profile-header">
                <UserAvatar
                  user={selectedCustomer}
                  className="admin-customer-avatar"
                  fallback={getCustomerInitials(selectedCustomer.name)}
                />
                <div className="admin-customers-profile-copy">
                  <h2 id="customer-detail-title">{selectedCustomer.name}</h2>
                  <div className="admin-customer-email-detail">
                    <p title={selectedCustomer.email}>{selectedCustomer.email}</p>
                  </div>
                  <div className="admin-customer-detail-badges">
                    <span className={selectedCustomer.emailVerified ? "is-verified" : "is-unverified"}>
                      <i className={`bi ${selectedCustomer.emailVerified ? "bi-patch-check-fill" : "bi-exclamation-circle"}`} aria-hidden="true" />
                      {selectedCustomer.emailVerified ? t.emailVerified : t.emailNotVerified}
                    </span>
                    {selectedCustomer.orderCount > 0 ? (
                      <span className="badge bg-success">{t.hasOrders}</span>
                    ) : (
                      <span className="badge bg-secondary">{t.noOrders}</span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn-close"
                onClick={() => setSelectedCustomerId(null)}
                aria-label={t.closeCustomerDetail}
              />
            </div>

            <div className="admin-customers-modal-sections">
              <div className="admin-customers-modal-column">
                <section className="admin-customers-detail-section">
                  <h3>
                    <i className="bi bi-person-lines-fill" aria-hidden="true"></i>
                    {t.contactInformation}
                  </h3>
                  <div className="admin-customers-field-list">
                    <div>
                      <i className="bi bi-telephone" aria-hidden="true"></i>
                      <span>{t.phone}</span>
                      <strong>{displayValue(selectedCustomer.phone)}</strong>
                    </div>
                    <div>
                      <i className="bi bi-telegram" aria-hidden="true"></i>
                      <span>{t.telegramNumber}</span>
                      <strong>{displayValue(selectedCustomer.telegramNumber) === "-" ? <span className="admin-customer-telegram-empty">{t.adminCustomersNotConnected}</span> : displayValue(selectedCustomer.telegramNumber)}</strong>
                    </div>
                  </div>
                </section>

                <section className="admin-customers-detail-section">
                  <h3>
                    <i className="bi bi-geo-alt" aria-hidden="true"></i>
                    {t.addressInformation}
                  </h3>
                  <div className="admin-customers-field-list">
                    <div>
                      <i className="bi bi-map" aria-hidden="true"></i>
                      <span>{t.province}</span>
                      <strong>{displayValue(selectedCustomer.province)}</strong>
                    </div>
                    <div>
                      <i className="bi bi-signpost" aria-hidden="true"></i>
                      <span>{t.districtKhan}</span>
                      <strong>{displayValue(selectedCustomer.districtKhan)}</strong>
                    </div>
                    <div>
                      <i className="bi bi-pin-map" aria-hidden="true"></i>
                      <span>{t.communeSangkat}</span>
                      <strong>{displayValue(selectedCustomer.communeSangkat)}</strong>
                    </div>
                    <div>
                      <i className="bi bi-geo" aria-hidden="true"></i>
                      <span>{t.village}</span>
                      <strong>{displayValue(selectedCustomer.village)}</strong>
                    </div>
                    <div>
                      <i className="bi bi-house" aria-hidden="true"></i>
                      <span>{t.addressDetail}</span>
                      <strong>{displayValue(selectedCustomer.addressDetail)}</strong>
                    </div>
                    <div>
                      <i className="bi bi-truck" aria-hidden="true"></i>
                      <span>{t.deliveryLocation}</span>
                      <strong>{displayValue(selectedCustomer.deliveryLocation)}</strong>
                    </div>
                  </div>
                </section>
              </div>

              <div className="admin-customers-modal-column">
                <section className="admin-customers-detail-section">
                  <h3>
                    <i className="bi bi-receipt" aria-hidden="true"></i>
                    {t.orderSummary}
                  </h3>
                  <div className="admin-customers-summary-strip">
                    <div>
                      <i className="bi bi-receipt-cutoff" aria-hidden="true"></i>
                      <span>{t.orders}</span>
                      <strong>{selectedCustomer.orderCount}</strong>
                    </div>
                    <div>
                      <i className="bi bi-cash-stack" aria-hidden="true"></i>
                      <span>{t.totalSpent}</span>
                      <strong>${selectedCustomer.totalSpent.toFixed(2)}</strong>
                    </div>
                    <div>
                      <i className="bi bi-calendar3" aria-hidden="true"></i>
                      <span>{t.lastOrder}</span>
                      <strong>
                        {customerDate(selectedCustomer.latestOrder?.created_at)}
                      </strong>
                    </div>
                  </div>
                </section>

                <section className="admin-customers-recent">
                  <div className="admin-customers-recent-header">
                    <h3>
                      <i className="bi bi-receipt" aria-hidden="true"></i>
                      {t.recentOrders}
                    </h3>
                    <Link className="btn btn-sm btn-outline-primary" to="/admin/orders">
                      {t.viewOrders}
                    </Link>
                  </div>

                  {selectedCustomer.orders.length === 0 ? (
                    <div className="admin-customers-state compact">
                      {t.noOrdersYet}
                    </div>
                  ) : (
                    <>
                      <div className="table-responsive admin-customers-orders-table-wrap">
                        <table className="table align-middle admin-customers-orders-table mb-0">
                          <thead>
                            <tr>
                              <th>{t.order}</th>
                              <th>{t.date}</th>
                              <th>{t.status}</th>
                              <th>{t.total}</th>
                              <th>{t.action}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedCustomer.orders.slice(0, 8).map((order) => (
                              <tr key={order.id}>
                                <td>#{order.id}</td>
                                <td>
                                  {customerDate(order.created_at)}
                                </td>
                                <td>{getStatusBadge(order.status, t)}</td>
                                <td>${Number(order.total_amount || 0).toFixed(2)}</td>
                                <td>
                                  <Link
                                    className="btn btn-sm btn-outline-primary"
                                  to={`/admin/orders/${order.id}`}
                                >
                                  <i className="bi bi-eye me-1" aria-hidden="true"></i>
                                  {t.view}
                                </Link>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="admin-customers-orders-mobile-list">
                        {selectedCustomer.orders.slice(0, 8).map((order) => (
                          <article className="admin-customers-order-card" key={order.id}>
                            <div>
                              <strong>#{order.id}</strong>
                              {getStatusBadge(order.status, t)}
                            </div>
                            <span>
                              {customerDate(order.created_at)}
                            </span>
                            <div>
                              <span>{t.total}</span>
                              <strong>${Number(order.total_amount || 0).toFixed(2)}</strong>
                            </div>
                            <Link
                              className="btn btn-sm btn-outline-primary"
                            to={`/admin/orders/${order.id}`}
                          >
                            <i className="bi bi-eye me-1" aria-hidden="true"></i>
                            {t.view}
                          </Link>
                          </article>
                        ))}
                      </div>
                    </>
                  )}
                </section>

                <section className="admin-customers-detail-section">
                  <h3>
                    <i className="bi bi-file-text" aria-hidden="true"></i>
                    {t.notes}
                  </h3>
                  <p className="admin-customers-notes">{displayValue(selectedCustomer.notes)}</p>
                </section>
              </div>
            </div>

            <details className="admin-customers-system-references">
              <summary>{t.adminCustomersSystemReferences}</summary>
              <p>{t.userId} #{selectedCustomer.userId} {t.separator} {t.customerProfileId} #{selectedCustomer.profileId}</p>
            </details>

            <div className="admin-customers-modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedCustomerId(null)}
              >
                {t.close}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default AdminCustomers;
