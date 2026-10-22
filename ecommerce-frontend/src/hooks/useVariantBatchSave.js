import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { confirmToast } from "../utils/notify";
import { formatVariantText as format } from "../utils/variantText";
import { buildVariantBatchPayload, isVariantBatchSuccess, isVariantProductSnapshot, mapVariantBatchErrors, reconcileVariantDrafts } from "../utils/productVariantBatch";

export default function useVariantBatchSave({ t, product, drafts, setDrafts, invalid, onReloadVariants, onSaved, onBusyChange }) {
  const copy = t.variantGenerator;
  const [phase, setPhase] = useState("idle");
  const [feedback, setFeedback] = useState(null);
  const [rowErrors, setRowErrors] = useState({});
  const [needsReload, setNeedsReload] = useState(false);
  const [conversionBlock, setConversionBlock] = useState(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    onBusyChange?.(phase !== "idle" || needsReload);
    return () => onBusyChange?.(false);
  }, [phase, needsReload, onBusyChange]);

  const hasRowErrors = drafts.some(draft => Object.keys(rowErrors[draft.client_key] || {}).length > 0);
  const disabled = invalid || !drafts.length || needsReload || conversionBlock || hasRowErrors || phase !== "idle";
  const clearFieldError = (key, field) => setRowErrors(current => {
    const next = { ...current[key] };
    delete next[field];
    return { ...current, [key]: next };
  });
  const resetErrors = () => { setRowErrors({}); setFeedback(null); };
  const uncertain = () => {
    setNeedsReload(true);
    setFeedback({ key: "uncertain" });
  };
  const handleFailure = (error, submitted) => {
    const status = error.response?.status;
    const data = error.response?.data;
    const code = data?.error_code;
    if (status === 422 && code === "variant_batch_invalid") {
      setRowErrors(mapVariantBatchErrors(data.errors, submitted, status));
      setFeedback({ key: "invalidDrafts" });
    } else if (status === 409 && code === "variant_batch_conflict") {
      const errors = mapVariantBatchErrors(data.errors, submitted, status);
      setRowErrors(errors);
      const fields = Object.values(errors).flatMap(row => Object.keys(row));
      const onlySku = fields.length > 0 && fields.every(field => field === "variant_sku");
      setNeedsReload(!onlySku);
      setFeedback({ key: onlySku ? "skuConflict" : "conflict" });
    } else if (status === 409 && ["variant_stock_conversion_required", "variant_compatibility_conversion_required"].includes(code)) {
      const key = code === "variant_stock_conversion_required" ? "stockWarning" : "compatibilityWarning";
      setConversionBlock(key);
      setNeedsReload(true);
      setFeedback({ key });
    } else if (status === 500 && code === "variant_batch_failed") {
      setFeedback({ key: "saveFailed" });
      toast.error(copy.saveFailed);
    } else if (status === 401 || status === 403) {
      // The shared Axios interceptor retains responsibility for invalid sessions.
      const key = status === 401 ? "unauthorized" : "forbidden";
      setFeedback({ key });
      toast.error(copy[key]);
    } else {
      // Unknown errors (including gateway/proxy failures) cannot prove rollback.
      uncertain();
    }
  };
  const reload = async () => {
    if (inFlight.current || !onReloadVariants) return;
    inFlight.current = true;
    setPhase("reloading");
    try {
      const refreshed = await onReloadVariants();
      if (!mounted.current) return;
      if (!isVariantProductSnapshot(refreshed, product.id)) throw new Error("Invalid product refresh");
      const result = reconcileVariantDrafts(drafts, refreshed.variants);
      setDrafts(result.drafts);
      setRowErrors({});
      setConversionBlock(null);
      setNeedsReload(false);
      setFeedback({ key: "reconciled", values: { found: result.found, remaining: result.drafts.length } });
      if (!result.drafts.length) onSaved();
    } catch {
      if (mounted.current) {
        setNeedsReload(true);
        setFeedback({ key: "reloadFailed" });
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setPhase("idle");
    }
  };
  const save = async () => {
    if (inFlight.current || disabled || !onReloadVariants) return;
    inFlight.current = true;
    setPhase("confirming");
    const payload = buildVariantBatchPayload(drafts);
    const count = payload.variants.length;
    const stock = payload.variants.reduce((sum, row) => sum + Number(row.stock_quantity ?? 0), 0);
    try {
      const confirmed = await confirmToast(format(copy.saveConfirmBody, { count, stock }), {
        title: format(copy.saveConfirmTitle, { count }), confirmText: copy.saveConfirm, cancelText: t.cancel,
      });
      if (!confirmed || !mounted.current) return;
      setPhase("saving");
      setFeedback(null);
      setRowErrors({});
      let response;
      try {
        // Deliberately one POST. Neither failures nor reconciliation retry this request.
        response = await axios.post(`/products/${product.id}/variants/batch`, payload);
      } catch (error) {
        if (mounted.current) handleFailure(error, payload.variants);
        return;
      }
      if (!mounted.current) return;
      if (!isVariantBatchSuccess(response, payload.variants)) {
        uncertain();
        return;
      }
      setDrafts([]);
      setRowErrors({});
      onSaved();
      toast.success(format(copy.createdSuccess, { count }));
      // Do not generate against stale saved rows or calculate aggregate stock locally.
      setNeedsReload(true);
      setPhase("reloading");
      try {
        const refreshed = await onReloadVariants();
        if (!isVariantProductSnapshot(refreshed, product.id)) throw new Error("Invalid product refresh");
        if (mounted.current) setNeedsReload(false);
      } catch {
        if (mounted.current) setFeedback({ key: "refreshRequired" });
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setPhase("idle");
    }
  };

  return {
    save, reload, rowErrors, clearFieldError, resetErrors, disabled,
    phase, feedback, needsReload,
    locked: phase !== "idle" || needsReload,
    isLocked: () => inFlight.current || needsReload,
  };
}
