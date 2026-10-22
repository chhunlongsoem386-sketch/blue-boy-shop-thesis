import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { confirmToast } from "../utils/notify";
import langData from "../lang";
import ActivityStockDetails from "../components/ActivityStockDetails";
import "./activity-logs-cleanup.css";

export default function ActivityLogs({ lang }) {
  const t = langData[lang] || langData.EN;
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [showTrash, setShowTrash] = useState(false);
  const trashInFlight = useRef(new Set());
  const [pendingTrashIds, setPendingTrashIds] = useState([]);

  const [expandedLogs, setExpandedLogs] = useState(new Set());
  const productLookups = useRef(new Map());
  // Read-only, demand-driven lookup shared by desktop/mobile details and events.
  const loadStockProduct = useCallback((id) => {
    if (!productLookups.current.has(id)) {
      productLookups.current.set(id, axios.get(`/admin/products/${id}`)
        .then(({ data }) => String(data?.id) === String(id) ? data : null)
        .catch(() => null));
    }
    return productLookups.current.get(id);
  }, []);

  const logsPerPage = 10;

  useEffect(() => {
    setCurrentPage(1);
  }, [search, actionFilter, showTrash]);

  useEffect(() => {
    if (message) {
      toast.success(message);
      const timer = setTimeout(() => setMessage(""), 3000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  useEffect(() => {
    if (error) {
      toast.error(error);
      const timer = setTimeout(() => setError(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const uiText = {
    trash: t.trash,
    activeLogs: t.activityLogs,
    restore: t.restore,
    deleteData: t.deleteData,
    logDeleted: t.logDeleted,
    logRestored: t.logRestored,
    deleteLogConfirm: t.deleteLogConfirm,
    restoreLogConfirm: t.restoreLogConfirm,
    failedToDeleteLog: t.failedToDeleteLog,
    failedToRestoreLog: t.failedToRestoreLog,
  };

  const fetchLogs = async (trashMode = showTrash, showSuccess = true) => {
    try {
      setError("");
      const res = await axios.get(trashMode ? "/activity-logs-trash" : "/activity-logs");
      setLogs(res.data);
      if (showSuccess) setMessage(t.activityLogsLoadedSuccessfully);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || t.failedToLoadActivityLogs);
    }
  };

  useEffect(() => {
    fetchLogs(showTrash, false);
    // Preserve fetching only when the trash view changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTrash]);

  const handleDeleteLog = async (log) => {
    if (trashInFlight.current.has(log.id)) return;
    trashInFlight.current.add(log.id);
    setPendingTrashIds([...trashInFlight.current]);
    try {
      const confirmed = await confirmToast(t.activityLogTrashMessage, {
        title: uiText.deleteLogConfirm,
        confirmText: <><i className="bi bi-trash" aria-hidden="true" /> {uiText.deleteData}</>,
        cancelText: t.cancel,
      });
      if (!confirmed) return;
      await axios.delete(`/activity-logs/${log.id}`);
      setLogs((prevLogs) => prevLogs.filter((item) => item.id !== log.id));
      toast.success(uiText.logDeleted);
    } catch {
      // Server diagnostics are not safe customer-facing confirmation content.
      toast.error(uiText.failedToDeleteLog);
    } finally {
      trashInFlight.current.delete(log.id);
      setPendingTrashIds([...trashInFlight.current]);
    }
  };

  const handleRestoreLog = async (log) => {
    if (!window.confirm(uiText.restoreLogConfirm)) return;

    try {
      setError("");
      await axios.put(`/activity-logs/${log.id}/restore`);
      setLogs((prevLogs) => prevLogs.filter((item) => item.id !== log.id));
      setMessage(uiText.logRestored);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || uiText.failedToRestoreLog);
    }
  };

  const actionMeta = {
    deactivate: { label: t.adminUserState.deactivateAudit, icon: "bi-person-slash", tone: "user" },
    reactivate: { label: t.adminUserState.reactivateAudit, icon: "bi-person-check", tone: "user" },
    create: { label: t.userCreatedAudit, icon: "bi-person-plus", tone: "user" },
    update: { label: t.userUpdatedAudit, icon: "bi-person-lines-fill", tone: "user" },
    role_change: { label: t.roleChangedAudit, icon: "bi-shield-check", tone: "user" },
    reset_password: { label: t.passwordResetAudit, icon: "bi-key", tone: "user" },
    delete: { label: t.userDeletedAudit, icon: "bi-person-x", tone: "danger" },
    create_product: { label: t.productCreatedAudit, icon: "bi-box-seam", tone: "product" },
    update_product: { label: t.productUpdatedAudit, icon: "bi-pencil-square", tone: "product" },
    delete_product: { label: t.productDeletedAudit, icon: "bi-trash", tone: "danger" },
    restore_product: { label: t.productRestoredAudit, icon: "bi-arrow-counterclockwise", tone: "product" },
    force_delete_product: { label: t.productPermanentlyDeletedAudit, icon: "bi-trash3", tone: "danger" },
    toggle_product_visibility: { label: t.productVisibilityAudit, icon: "bi-eye", tone: "product" },
    add_product_stock: { label: t.stockAddedAudit, icon: "bi-plus-square", tone: "stock" },
    adjust_product_stock: { label: t.stockDecreasedAudit, icon: "bi-dash-square", tone: "stock" },
    create_category: { label: t.categoryCreatedAudit, icon: "bi-tags", tone: "category" },
    update_category: { label: t.categoryUpdatedAudit, icon: "bi-tag", tone: "category" },
    delete_category: { label: t.categoryDeletedAudit, icon: "bi-tag-fill", tone: "danger" },
    update_order_status: { label: t.orderStatusUpdatedAudit, icon: "bi-receipt", tone: "order" },
    check_order: { label: t.paymentCheckedAudit, icon: "bi-credit-card-2-front", tone: "order" },
  };

  const getActionMeta = (action) => {
    return actionMeta[action] || {
      label: String(action || "-").replaceAll("_", " "),
      icon: "bi-clock-history",
      tone: "neutral",
    };
  };

  const getActionLabel = (action) => {
    return getActionMeta(action).label;
  };

  const getUserInitials = (user) => {
    const source = user?.name || user?.email || "";
    const parts = String(source).trim().split(/\s+/).filter(Boolean);

    if (parts.length === 0) return "?";

    return parts
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
  };

  const getUserLabel = (user, fallbackId) => {
    if (user?.email) {
      const name = user.name ? `${user.name} ` : "";
      const role = user.role ? `, ${getRoleLabel(user.role)}` : "";

      return `${name}<${user.email}> (#${user.id}${role})`;
    }

    return fallbackId ?? "-";
  };

  const getUserName = (user, fallbackId) => {
    if (user?.name) return user.name;
    if (user?.email) return user.email;
    return fallbackId ? `#${fallbackId}` : "-";
  };

  const getActorMeta = (user, fallbackId) => {
    if (user?.role) return getRoleLabel(user.role);
    return fallbackId ? `#${fallbackId}` : "-";
  };

  const getRoleLabel = (role) => {
    const labels = {
      admin: t.admin,
      staff: t.staff,
      customer: t.customer,
      user: t.customer,
    };

    return labels[role] || role;
  };

  const formatTemplate = (template, values) => {
    return Object.entries(values).reduce((text, [key, value]) => {
      return text.replaceAll(`{${key}}`, value ?? "-");
    }, template || "");
  };

  const addDetailRow = (rows, label, value) => {
    if (value === undefined || value === null || value === "") return;
    rows.push({ label, value });
  };

  const parseStockActivity = (log) => {
    const body = stripActorPrefix(log.description);
    const variantAdd = body.match(/^added\s+(\d+)\s+stock\s+to\s+variant\s+#(\d+)\s+for\s+product\s+#(\d+):\s+(.+?)\s+\((-?\d+)\s*->\s*(-?\d+)\)$/i);
    const productAdd = body.match(/^added\s+(\d+)\s+stock\s+to\s+product\s+#(\d+):\s+(.+?)\s+\((-?\d+)\s*->\s*(-?\d+)\)$/i);
    const variantDecrease = body.match(/^decreased\s+(\d+)\s+stock\s+from\s+variant\s+#(\d+)\s+for\s+product\s+#(\d+):\s+(.+?)\s+\((-?\d+)\s*->\s*(-?\d+)\)\.\s*Reason:\s*(.+)$/i);
    const productDecrease = body.match(/^decreased\s+(\d+)\s+stock\s+from\s+product\s+#(\d+):\s+(.+?)\s+\((-?\d+)\s*->\s*(-?\d+)\)\.\s*Reason:\s*(.+)$/i);

    if (variantAdd) {
      const [, quantity, variantId, productId, productName, stockBefore, stockAfter] = variantAdd;
      return {
        type: "add",
        targetType: "variant",
        quantity,
        quantityChange: `+${quantity}`,
        variantId,
        productId,
        productName,
        stockBefore,
        stockAfter,
      };
    }

    if (productAdd) {
      const [, quantity, productId, productName, stockBefore, stockAfter] = productAdd;
      return {
        type: "add",
        targetType: "product",
        quantity,
        quantityChange: `+${quantity}`,
        productId,
        productName,
        stockBefore,
        stockAfter,
      };
    }

    if (variantDecrease) {
      const [, quantity, variantId, productId, productName, stockBefore, stockAfter, reason] = variantDecrease;
      return {
        type: "decrease",
        targetType: "variant",
        quantity,
        quantityChange: `-${quantity}`,
        variantId,
        productId,
        productName,
        stockBefore,
        stockAfter,
        reason,
      };
    }

    if (productDecrease) {
      const [, quantity, productId, productName, stockBefore, stockAfter, reason] = productDecrease;
      return {
        type: "decrease",
        targetType: "product",
        quantity,
        quantityChange: `-${quantity}`,
        productId,
        productName,
        stockBefore,
        stockAfter,
        reason,
      };
    }

    return null;
  };

  const formatStockActivity = (stockActivity) => {
    if (!stockActivity) return null;

    const values = {
      quantity: stockActivity.quantity,
      productId: stockActivity.productId,
      variantId: stockActivity.variantId,
      product: stockActivity.productName,
      before: stockActivity.stockBefore,
      after: stockActivity.stockAfter,
      reason: stockActivity.reason,
    };

    if (stockActivity.type === "add" && stockActivity.targetType === "variant") {
      return formatTemplate(t.activityAddedStockToVariant, values);
    }

    if (stockActivity.type === "add") {
      return formatTemplate(t.activityAddedStockToProduct, values);
    }

    if (stockActivity.targetType === "variant") {
      return formatTemplate(t.activityDecreasedStockFromVariant, values);
    }

    return formatTemplate(t.activityDecreasedStockFromProduct, values);
  };

  const translateDescription = (description) => {
    if (!description) return "-";

    const roleChange = String(description).match(/^Changed role:\s*(.+?)\s*->\s*(.+)$/);

    if (roleChange) {
      return `${t.changedRole}: ${getRoleLabel(roleChange[1])} -> ${getRoleLabel(roleChange[2])}`;
    }

    return String(description)
      .replace("Created user:", `${t.createdUser}:`)
      .replace("Updated user:", `${t.updatedUser}:`)
      .replace("Deleted user:", `${t.deletedUser}:`)
      .replace("Password reset by admin for user:", `${t.passwordResetByAdminForUser}:`);
  };

  const stripActorPrefix = (description) => {
    return String(description || "")
      .replace(/^.+?\s<[^>]+>\s\(#\d+,\s[^)]+\)\s/, "")
      .trim();
  };

  const formatEventDescription = (description) => {
    const stockActivity = parseStockActivity({ description });

    if (stockActivity) {
      return formatStockActivity(stockActivity);
    }

    const cleaned = stripActorPrefix(description);
    const translated = translateDescription(cleaned);

    if (!translated || translated === "-") return translated;

    return translated.charAt(0).toUpperCase() + translated.slice(1);
  };

  const formatStatusValue = (status) => {
    const statusLabels = {
      pending: t.pending,
      completed: t.completed,
      cancelled: t.cancelled,
      active: t.activeStatus,
      hidden: t.hidden,
    };

    return statusLabels[status] || status;
  };

  const parseActivitySummary = (log) => {
    const description = String(log.description || "");
    const body = stripActorPrefix(description);
    const stockActivity = parseStockActivity(log);
    const fallback = {
      parsed: false,
      label: t.details,
      value: formatEventDescription(description),
    };

    if (!description) return fallback;

    if (stockActivity) {
      return {
        parsed: true,
        label: stockActivity.targetType === "variant" ? t.variant : t.product,
        value: formatStockActivity(stockActivity),
      };
    }

    if (log.action === "add_product_stock") {
      const match = body.match(/^added\s+(\d+)\s+stock\s+to\s+product\s+#(\d+):\s+(.+?)\s+\((-?\d+)\s*->\s*(-?\d+)\)$/i);

      if (!match) return fallback;

      const [, , , productName] = match;

      return {
        parsed: true,
        label: t.product,
        value: productName,
      };
    }

    if (log.action === "update_product") {
      const match = body.match(/^updated\s+product\s+#(\d+):\s+(.+?)\s+->\s+(.+?)\s+\(stock:\s*(-?\d+)\s*->\s*(-?\d+),\s*price:\s*(\$?[0-9.,]+)\s*->\s*(\$?[0-9.,]+)\)$/i);

      if (!match) return fallback;

      const [, , oldName, newName] = match;

      return {
        parsed: true,
        label: t.product,
        value: oldName === newName ? newName : `${oldName} -> ${newName}`,
      };
    }

    if (log.action === "create_product") {
      const match = body.match(/^created\s+product\s+#(\d+):\s+(.+?)\s+\(stock:\s*(-?\d+),\s*price:\s*(\$?[0-9.,]+)\)$/i);

      if (!match) return fallback;

      const [, , productName] = match;

      return {
        parsed: true,
        label: t.product,
        value: productName,
      };
    }

    if (["delete_product", "restore_product", "force_delete_product"].includes(log.action)) {
      const match = body.match(/^(?:soft\s+deleted|restored|permanently\s+deleted)\s+product\s+#(\d+):\s+(.+)$/i);

      if (!match) return fallback;

      const [, , productName] = match;

      return {
        parsed: true,
        label: t.product,
        value: productName,
      };
    }

    if (log.action === "toggle_product_visibility") {
      const match = body.match(/^changed\s+product\s+visibility\s+#(\d+):\s+(.+?)\s+\((.+?)\s*->\s*(.+?)\)$/i);

      if (!match) return fallback;

      const [, , productName] = match;

      return {
        parsed: true,
        label: t.product,
        value: productName,
      };
    }

    if (log.action === "check_order") {
      const match = body.match(/^checked\s+order\s+#(\d+)\s+\(customer:\s*(.*?),\s*phone:\s*(.*?),\s*total:\s*(\$?[0-9.,]+)\)$/i);

      if (!match) return fallback;

      const [, orderId] = match;

      return {
        parsed: true,
        label: t.order,
        value: `#${orderId}`,
      };
    }

    if (log.action === "update_order_status") {
      const match = body.match(/^changed\s+order\s+#(\d+)\s+status:\s*(.+?)\s*->\s*(.+?)\s+\(customer:\s*(.*?),\s*phone:\s*(.*?),\s*total:\s*(\$?[0-9.,]+)\)$/i);

      if (!match) return fallback;

      const [, orderId] = match;

      return {
        parsed: true,
        label: t.order,
        value: `#${orderId}`,
      };
    }

    if (["create_category", "update_category"].includes(log.action)) {
      const match = body.match(/^(?:created|updated)\s+category\s+#(\d+):\s+(.+)$/i);

      if (!match) return fallback;

      const [, , categoryValue] = match;

      return {
        parsed: true,
        label: t.category,
        value: categoryValue,
      };
    }

    if (["deactivate", "reactivate"].includes(log.action)) {
      return { parsed: true, label: t.adminUserState.filter, value: log.action === "deactivate" ? t.adminUserState.inactive : t.adminUserState.active };
    }

    if (log.action === "role_change") {
      const match = body.match(/^Changed role:\s*(.+?)\s*->\s*(.+)$/i);

      if (!match) return fallback;

      const [, oldRole, newRole] = match;

      return {
        parsed: true,
        label: t.role,
        value: `${getRoleLabel(oldRole)} -> ${getRoleLabel(newRole)}`,
      };
    }

    if (log.action === "create") {
      const match = body.match(/^Created user:\s*(.+)$/i);
      return match ? { parsed: true, label: t.user, value: match[1] } : fallback;
    }

    if (log.action === "update") {
      const match = body.match(/^Updated user:\s*(.+)$/i);
      return match ? { parsed: true, label: t.user, value: match[1] } : fallback;
    }

    if (log.action === "delete") {
      const match = body.match(/^Deleted user:\s*(.+)$/i);
      return match ? { parsed: true, label: t.user, value: match[1] } : fallback;
    }

    if (log.action === "reset_password") {
      const match = body.match(/^Password reset by admin for user:\s*(.+)$/i);
      return match ? { parsed: true, label: t.user, value: match[1] } : fallback;
    }

    return fallback;
  };

  const buildActivityDetailRows = (log) => {
    const rows = [];
    const body = stripActorPrefix(log.description);
    const actionMetaForLog = getLogAuditMeta(log);
    const stockActivity = parseStockActivity(log);
    const performer = getUserName(log.admin, log.admin_id);

    addDetailRow(rows, t.activityId, `#${log.id}`);
    addDetailRow(rows, t.action, actionMetaForLog.label);
    addDetailRow(rows, t.performedBy, performer);

    if (stockActivity) {
      addDetailRow(rows, t.quantityChange, stockActivity.quantityChange);
      addDetailRow(rows, t.activityVariantDetail.stockLevel, `${stockActivity.stockBefore} → ${stockActivity.stockAfter}`);
      addDetailRow(rows, t.reason, stockActivity.reason);
    } else if (["create_product", "update_product"].includes(log.action)) {
      const createMatch = body.match(/^created\s+product\s+#(\d+):\s+(.+?)\s+\(stock:\s*(-?\d+),\s*price:\s*(\$?[0-9.,]+)\)$/i);
      const updateMatch = body.match(/^updated\s+product\s+#(\d+):\s+(.+?)\s+->\s+(.+?)\s+\(stock:\s*(-?\d+)\s*->\s*(-?\d+),\s*price:\s*(\$?[0-9.,]+)\s*->\s*(\$?[0-9.,]+)\)$/i);

      if (createMatch) {
        const [, productId, productName, stock, price] = createMatch;
        addDetailRow(rows, t.targetType, t.product);
        addDetailRow(rows, t.productId, `#${productId}`);
        addDetailRow(rows, t.product, productName);
        addDetailRow(rows, t.stock, stock);
        addDetailRow(rows, t.price, price);
      }

      if (updateMatch) {
        const [, productId, oldName, newName, stockBefore, stockAfter, oldPrice, newPrice] = updateMatch;
        addDetailRow(rows, t.targetType, t.product);
        addDetailRow(rows, t.productId, `#${productId}`);
        addDetailRow(rows, t.product, oldName === newName ? newName : `${oldName} -> ${newName}`);
        addDetailRow(rows, t.stockBefore, stockBefore);
        addDetailRow(rows, t.stockAfter, stockAfter);
        addDetailRow(rows, t.price, `${oldPrice} -> ${newPrice}`);
      }
    } else if (["delete_product", "restore_product", "force_delete_product"].includes(log.action)) {
      const productMatch = body.match(/^(?:soft\s+deleted|restored|permanently\s+deleted)\s+product\s+#(\d+):\s+(.+)$/i);
      if (productMatch) {
        const [, productId, productName] = productMatch;
        addDetailRow(rows, t.targetType, t.product);
        addDetailRow(rows, t.productId, `#${productId}`);
        addDetailRow(rows, t.product, productName);
      }
    } else if (log.action === "toggle_product_visibility") {
      const visibilityMatch = body.match(/^changed\s+product\s+visibility\s+#(\d+):\s+(.+?)\s+\((.+?)\s*->\s*(.+?)\)$/i);
      if (visibilityMatch) {
        const [, productId, productName, oldStatus, newStatus] = visibilityMatch;
        addDetailRow(rows, t.targetType, t.product);
        addDetailRow(rows, t.productId, `#${productId}`);
        addDetailRow(rows, t.product, productName);
        addDetailRow(rows, t.status, `${formatStatusValue(oldStatus)} -> ${formatStatusValue(newStatus)}`);
      }
    } else if (["check_order", "update_order_status"].includes(log.action)) {
      const checkMatch = body.match(/^checked\s+order\s+#(\d+)\s+\(customer:\s*(.*?),\s*phone:\s*(.*?),\s*total:\s*(\$?[0-9.,]+)\)$/i);
      const statusMatch = body.match(/^changed\s+order\s+#(\d+)\s+status:\s*(.+?)\s*->\s*(.+?)\s+\(customer:\s*(.*?),\s*phone:\s*(.*?),\s*total:\s*(\$?[0-9.,]+)\)$/i);
      const match = statusMatch || checkMatch;

      if (match) {
        const orderId = match[1];
        addDetailRow(rows, t.targetType, t.order);
        addDetailRow(rows, t.order, `#${orderId}`);

        if (statusMatch) {
          addDetailRow(rows, t.status, `${formatStatusValue(match[2])} -> ${formatStatusValue(match[3])}`);
          addDetailRow(rows, t.customer, match[4]);
          addDetailRow(rows, t.phone, match[5]);
          addDetailRow(rows, t.total, match[6]);
        } else {
          addDetailRow(rows, t.customer, match[2]);
          addDetailRow(rows, t.phone, match[3]);
          addDetailRow(rows, t.total, match[4]);
        }
      }
    } else if (["create_category", "update_category", "delete_category"].includes(log.action)) {
      const categoryMatch = body.match(/^(?:created|updated|deleted)\s+category\s+#(\d+):\s+(.+)$/i);
      if (categoryMatch) {
        const [, categoryId, categoryName] = categoryMatch;
        addDetailRow(rows, t.targetType, t.category);
        addDetailRow(rows, t.id, `#${categoryId}`);
        addDetailRow(rows, t.category, categoryName);
      }
    } else if (["create", "update", "delete", "reset_password"].includes(log.action)) {
      const userMatch = body.match(/^(?:Created user|Updated user|Deleted user|Password reset by admin for user):\s*(.+)$/i);
      if (userMatch) {
        addDetailRow(rows, t.targetType, t.user);
        addDetailRow(rows, t.user, userMatch[1]);
      }
    } else if (["deactivate", "reactivate"].includes(log.action)) {
      addDetailRow(rows, t.targetType, t.user);
      addDetailRow(rows, t.user, getUserName(log.target_user, log.target_user_id));
      addDetailRow(rows, t.adminUserState.filter, log.action === "deactivate" ? t.adminUserState.inactive : t.adminUserState.active);
    } else if (log.action === "role_change") {
      const roleMatch = body.match(/^Changed role:\s*(.+?)\s*->\s*(.+)$/i);
      if (roleMatch) {
        addDetailRow(rows, t.targetType, t.user);
        addDetailRow(rows, t.role, `${getRoleLabel(roleMatch[1])} -> ${getRoleLabel(roleMatch[2])}`);
      }
    }

    addDetailRow(rows, t.dateTime, log.created_at ? new Date(log.created_at).toLocaleString() : "-");

    return rows;
  };

  const getLogAuditMeta = (log) => {
    const meta = { ...getActionMeta(log.action) };
    const body = stripActorPrefix(log.description);

    if (log.action === "update_order_status") {
      const match = body.match(/^changed\s+order\s+#\d+\s+status:\s*(.+?)\s*->\s*(.+?)\s+\(/i);
      const newStatus = match?.[2];

      if (newStatus === "completed") {
        return { ...meta, label: t.orderCompletedAudit, icon: "bi-bag-check" };
      }

      if (newStatus === "cancelled") {
        return { ...meta, label: t.orderCancelledAudit, icon: "bi-bag-x", tone: "danger" };
      }
    }

    return meta;
  };

  const renderActionBadge = (log) => {
    const meta = getLogAuditMeta(log);

    return (
      <span className={`activity-log-action-badge ${meta.tone}`}>
        <i className={`bi ${meta.icon}`} aria-hidden="true"></i>
        {meta.label}
      </span>
    );
  };

  const renderAuditSummary = (log) => {
    const summary = parseActivitySummary(log);
    const detailRows = buildActivityDetailRows(log);
    const stockActivity = parseStockActivity(log);

    return (
      <div className="activity-log-audit-summary">
        <span>{summary.label}</span>
        <strong>{summary.value}</strong>
        <details onToggle={stockActivity ? (event) => {
          const open = event.currentTarget.open;
          setExpandedLogs(current => {
            if (current.has(log.id) === open) return current;
            const next = new Set(current);
            if (open) next.add(log.id); else next.delete(log.id);
            return next;
          });
        } : undefined}>
          <summary><i className="bi bi-eye" aria-hidden="true" /> {t.viewDetails}</summary>
          {stockActivity && expandedLogs.has(log.id) && <ActivityStockDetails
            key={`${stockActivity.productId}-${stockActivity.variantId || "product"}`}
            stock={stockActivity} t={t} loadProduct={loadStockProduct}
          />}
          <dl className="activity-log-detail-list">
            {detailRows.map((row) => (
              <div className={`activity-log-detail-row ${[t.activityId, t.productId, t.variantId].includes(row.label) ? "activity-log-technical-reference" : ""}`} key={`${row.label}-${row.value}`}>
                <span>{row.label}</span>
                <strong>{row.value}</strong>
              </div>
            ))}
          </dl>
        </details>
      </div>
    );
  };

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const action = String(log.action || "");
      const description = String(log.description || "");
      const adminId = String(log.admin_id || "");
      const targetUserId = String(log.target_user_id || "");
      const adminText = getUserLabel(log.admin, log.admin_id);
      const targetUserText = getUserLabel(log.target_user, log.target_user_id);

      const matchSearch =
        action.toLowerCase().includes(search.toLowerCase()) ||
        description.toLowerCase().includes(search.toLowerCase()) ||
        adminText.toLowerCase().includes(search.toLowerCase()) ||
        targetUserText.toLowerCase().includes(search.toLowerCase()) ||
        adminId.includes(search) ||
        targetUserId.includes(search);

      const matchAction =
        actionFilter === "all" ? true : action === actionFilter;

      return matchSearch && matchAction;
    });
  }, [logs, search, actionFilter]);

  const todayLogCount = useMemo(() => {
    const today = new Date().toDateString();

    return logs.filter((log) => {
      if (!log.created_at) return false;
      return new Date(log.created_at).toDateString() === today;
    }).length;
  }, [logs]);

  const actionOptions = useMemo(() => {
    const actions = Array.from(new Set(logs.map((log) => log.action).filter(Boolean)));

    return actions.sort((a, b) => getActionLabel(a).localeCompare(getActionLabel(b)));
  }, [logs]);

  const indexOfLastLog = currentPage * logsPerPage;
  const indexOfFirstLog = indexOfLastLog - logsPerPage;
  const currentLogs = filteredLogs.slice(indexOfFirstLog, indexOfLastLog);
  const totalPages = Math.ceil(filteredLogs.length / logsPerPage);
  const pageTitle = showTrash ? `${uiText.trash} ${t.activityLogs}` : t.activityLogs;
  const hasFilters = search.trim() !== "" || actionFilter !== "all";

  const renderDate = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    // Match the Admin payment date/time formatting without changing the local timezone.
    const locale = lang === "KH" ? "km-KH" : lang === "CN" ? "zh-CN" : "en-US";
    return <time className="activity-log-date" dateTime={date.toISOString()}>
      <span>{date.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" })}</span>
      <small>{date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}</small>
    </time>;
  };

  const renderLogActionButton = (log) => (
    <button type="button" className="activity-log-maintenance-action"
      disabled={!showTrash && pendingTrashIds.includes(log.id)}
      title={showTrash ? uiText.restore : uiText.deleteData}
      aria-label={showTrash ? uiText.restore : uiText.deleteData}
      onClick={() => showTrash ? handleRestoreLog(log) : handleDeleteLog(log)}>
      <i className={`bi ${showTrash ? "bi-arrow-counterclockwise" : "bi-trash"}`} aria-hidden="true" />
      {showTrash ? uiText.restore : uiText.trash}
    </button>
  );

  return (
    <div className="activity-logs-page activity-logs-cleanup">
      <div className="activity-logs-header">
        <div className="activity-logs-title">
          <span className="activity-logs-title-icon">
            <i className="bi bi-clock-history" aria-hidden="true"></i>
          </span>
          <div>
            <h1>{pageTitle}</h1>
          </div>
        </div>
        <div className="activity-logs-actions">
          <button className="btn btn-primary" onClick={() => fetchLogs(showTrash)}>
            <i className="bi bi-arrow-clockwise me-1" aria-hidden="true" />
            {t.refreshLogs}
          </button>
          <button className="btn btn-outline-secondary" onClick={() => setShowTrash((prev) => !prev)}>
            <i className={`bi ${showTrash ? "bi-clock-history" : "bi-trash"} me-1`} aria-hidden="true" />
            {showTrash ? uiText.activeLogs : uiText.trash}
          </button>
        </div>
      </div>

      <section className="activity-log-summary-grid">
        <article className="activity-log-summary-card">
          <i className="bi bi-journal-text" aria-hidden="true"></i>
          <span>{t.totalLogs}</span>
          <strong>{logs.length}</strong>
        </article>
        <article className="activity-log-summary-card">
          <i className="bi bi-calendar-check" aria-hidden="true"></i>
          <span>{t.todaysActivity}</span>
          <strong>{todayLogCount}</strong>
        </article>
        <article className="activity-log-summary-card">
          <i className="bi bi-lightning-charge" aria-hidden="true"></i>
          <span>{t.distinctActionTypes}</span>
          <strong>{actionOptions.length}</strong>
        </article>
      </section>

      <section className="activity-log-filter-panel">
        <div className="activity-log-panel-heading">
          <h2>
            <i className="bi bi-funnel" aria-hidden="true"></i>
            {t.adminCustomersSearchFilters}
          </h2>
          <div className="activity-log-filter-meta">
            <small className="activity-log-result-count" role="status">{hasFilters ? `${filteredLogs.length} / ${logs.length}` : logs.length} {t.logs}</small>
            {hasFilters && (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => {
                  setSearch("");
                  setActionFilter("all");
                }}
              >
                <i className="bi bi-x-circle me-1" aria-hidden="true"></i>
                {t.clearFilters}
              </button>
            )}
          </div>
        </div>

        <div className="activity-log-filter-grid">
          <label>
            <span>{t.search}</span>
            <div className="activity-log-input-icon">
              <i className="bi bi-search" aria-hidden="true"></i>
              <input
                type="text"
                className="form-control"
                placeholder={t.searchActivityPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </label>

          <label>
            <span>{t.action}</span>
            <div className="activity-log-input-icon">
              <i className="bi bi-filter" aria-hidden="true"></i>
              <select
                className="form-select"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              >
                <option value="all">{t.allActions}</option>
                {actionOptions.map((action) => (
                  <option value={action} key={action}>
                    {getActionLabel(action)}
                  </option>
                ))}
              </select>
            </div>
          </label>
        </div>
      </section>

      <div className="activity-log-table-wrap d-none d-lg-block">
        <table className="table align-middle activity-log-table mb-0">
          <colgroup>
            <col className="activity-log-col-action" />
            <col className="activity-log-col-performer" />
            <col className="activity-log-col-description" />
            <col className="activity-log-col-date" />
            <col className="activity-log-col-actions" />
          </colgroup>
          <thead>
            <tr>
              <th>{t.action}</th>
              <th>{t.performedBy}</th>
              <th>{t.whatHappened}</th>
              <th>{t.date}</th>
              <th>{t.actions}</th>
            </tr>
          </thead>

          <tbody>
            {currentLogs.length > 0 ? (
              currentLogs.map((log) => (
                <tr key={log.id}>
                  <td>
                    {renderActionBadge(log)}
                  </td>
                  <td>
                    <div className="activity-log-user-card">
                      <span className="activity-log-avatar">{getUserInitials(log.admin)}</span>
                      <div>
                        <strong>{getUserName(log.admin, log.admin_id)}</strong>
                        <small>{getActorMeta(log.admin, log.admin_id)}</small>
                      </div>
                    </div>
                  </td>
                  <td className="text-start activity-log-description">{renderAuditSummary(log)}</td>
                  <td>{renderDate(log.created_at)}</td>
                  <td>{renderLogActionButton(log)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5">{t.noActivityLogsFound}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="activity-log-mobile-list d-lg-none">
        {currentLogs.length > 0 ? (
          currentLogs.map((log) => (
            <article className="activity-log-mobile-card" key={log.id}>
              <div className="activity-log-mobile-head">
                <div>{renderActionBadge(log)}</div>
              </div>

              <div className="activity-log-mobile-section-label">{t.performedBy}</div>
              <div className="activity-log-mobile-admin">
                <span className="activity-log-avatar">{getUserInitials(log.admin)}</span>
                <div>
                  <strong>{getUserName(log.admin, log.admin_id)}</strong>
                  <small>{getActorMeta(log.admin, log.admin_id)}</small>
                </div>
              </div>

              <div className="activity-log-mobile-section-label">{t.whatHappened}</div>
              {renderAuditSummary(log)}

              <div className="activity-log-mobile-footer">
                {renderDate(log.created_at)}
                {renderLogActionButton(log)}
              </div>
            </article>
          ))
        ) : (
          <div className="activity-log-empty">{t.noActivityLogsFound}</div>
        )}
      </div>

      <div className="activity-log-pagination">
        <button
          className="btn btn-outline-dark btn-sm"
          onClick={() => setCurrentPage((prev) => prev - 1)}
          disabled={currentPage === 1}
        >
          {t.previous}
        </button>

        <span>
          {t.pageOf
            .replace("{current}", currentPage)
            .replace("{total}", totalPages || 1)}
        </span>

        <button
          className="btn btn-outline-dark btn-sm"
          onClick={() => setCurrentPage((prev) => prev + 1)}
          disabled={currentPage === totalPages || totalPages === 0}
        >
          {t.next}
        </button>
      </div>
    </div>
  );
}
