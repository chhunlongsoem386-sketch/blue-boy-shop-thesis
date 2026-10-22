// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import AbaPayment from "./AbaPayment";

const navigate = vi.fn();
let routeState;

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    isCancel: vi.fn(() => false),
  },
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");

  return {
    ...actual,
    useLocation: () => ({ state: routeState }),
    useNavigate: () => navigate,
    useParams: () => ({ merchantTranId: "BBS-TEST-0001" }),
  };
});

const transaction = (status, overrides = {}) => ({
  id: 10,
  order_id: 119,
  merchant_tran_id: "BBS-TEST-0001",
  amount: "26.00",
  currency: "USD",
  payment_method: "ABA",
  provider: "aba_payway",
  status,
  order: {
    id: 119,
    status: status === "approved" ? "completed" : "pending",
    total_amount: "26.00",
    payment_method: "ABA",
  },
  ...overrides,
});

const response = (status, overrides) => ({
  data: { payment_transaction: transaction(status, overrides) },
});

const renderPage = (lang = "EN") => render(
  <MemoryRouter>
    <AbaPayment lang={lang} />
  </MemoryRouter>
);

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

const advance = async (milliseconds) => {
  await act(async () => {
    vi.advanceTimersByTime(milliseconds);
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("AbaPayment status polling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-29T05:00:00Z"));
    vi.clearAllMocks();
    routeState = {
      paymentTransaction: transaction("pending"),
      paymentGateway: {
        qr_image: "data:image/png;base64,FAKE",
        abapay_deeplink: "abamobile://payway/test",
        amount: "26.00",
        currency: "USD",
      },
    };
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: undefined,
    });
  });

  afterEach(() => {
    cleanup();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("polls pending payment, shows success indefinitely, and redirects on interaction", async () => {
    axios.get
      .mockResolvedValueOnce(response("pending"))
      .mockResolvedValueOnce(response("approved", {
        order_id: 321,
        order: { id: 999, status: "completed" },
      }));

    renderPage();
    await flush();
    expect(axios.get).toHaveBeenCalledTimes(1);

    await advance(4000);
    expect(screen.getByText("Payment Successful")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();

    await advance(30000);
    expect(navigate).not.toHaveBeenCalled();
    expect(axios.get).toHaveBeenCalledTimes(2);

    const overlay = screen.getByRole("button", { name: /Payment Successful/i });
    fireEvent.click(overlay);
    fireEvent.click(overlay);

    expect(navigate).toHaveBeenCalledWith("/orders/321/detail", { replace: true });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("polls processing payment until it becomes approved", async () => {
    routeState.paymentTransaction = transaction("processing");
    axios.get
      .mockResolvedValueOnce(response("processing"))
      .mockResolvedValueOnce(response("approved"));

    renderPage();
    await flush();
    await advance(4000);

    expect(screen.getByText("Payment Successful")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: /Payment Successful/i }));
    expect(navigate).toHaveBeenCalledWith("/orders/119/detail", { replace: true });
  });

  it("keeps polling while payment remains pending", async () => {
    axios.get.mockResolvedValue(response("pending"));

    renderPage();
    await flush();
    await advance(4000);
    await advance(4000);

    expect(axios.get).toHaveBeenCalledTimes(3);
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Payment Successful/i })).not.toBeInTheDocument();
  });

  it("uses the server expiry endpoint once when the displayed countdown reaches zero", async () => {
    const expiresAt = "2026-09-29T05:00:02.000Z";
    routeState.paymentTransaction = transaction("pending", { expires_at: expiresAt });
    axios.get.mockResolvedValue(response("pending", { expires_at: expiresAt }));
    axios.post.mockResolvedValue({
      data: {
        outcome: "expired",
        payment_transaction: transaction("expired", {
          expires_at: expiresAt,
          closed_at: "2026-09-29T05:00:02.000Z",
          can_retry: true,
        }),
        payment_gateway: null,
      },
    });

    renderPage();
    await flush();
    expect(screen.getByRole("timer")).toHaveTextContent("QR expires in 00:02");

    await advance(2000);
    await flush();

    expect(axios.post).toHaveBeenCalledWith("/payment-gateway/payway/BBS-TEST-0001/expire");
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Payment QR Expired")).toBeInTheDocument();
    expect(screen.queryByAltText("ABA KHQR payment QR code")).not.toBeInTheDocument();

    await advance(10000);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it("creates a new real payment attempt from the expired state", async () => {
    routeState.paymentTransaction = transaction("expired", { can_retry: true, closed_at: "2026-09-29T05:00:00.000Z" });
    routeState.paymentGateway = null;
    axios.get.mockResolvedValue(response("expired", { can_retry: true, closed_at: "2026-09-29T05:00:00.000Z" }));
    const retryTransaction = transaction("pending", {
      id: 11,
      merchant_tran_id: "BBS-TEST-0002",
      expires_at: "2026-09-29T05:06:00.000Z",
    });
    const retryGateway = {
      qr_image: "data:image/png;base64,NEWQR",
      abapay_deeplink: "abamobile://payway/new",
      amount: "26.00",
      currency: "USD",
    };
    axios.post.mockResolvedValue({ data: { outcome: "retry_created", payment_transaction: retryTransaction, payment_gateway: retryGateway } });

    renderPage();
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Pay Again" }));
    await flush();

    expect(axios.post).toHaveBeenCalledWith("/payment-gateway/payway/BBS-TEST-0001/retry");
    expect(navigate).toHaveBeenCalledWith("/aba-payment/BBS-TEST-0002", {
      replace: true,
      state: { paymentTransaction: retryTransaction, paymentGateway: retryGateway },
    });
  });

  it("offers the existing payment retry for a committed order whose QR setup failed", async () => {
    routeState.paymentTransaction = transaction("failed", { can_retry: true });
    routeState.paymentGateway = null;
    routeState.paywayQrInitializationFailed = true;
    axios.get.mockResolvedValue(response("failed", { can_retry: true }));
    const retryTransaction = transaction("pending", {
      id: 11,
      merchant_tran_id: "BBS-TEST-0002",
      expires_at: "2026-09-29T05:06:00.000Z",
    });
    const retryGateway = { qr_image: "data:image/png;base64,NEWQR", amount: "26.00", currency: "USD" };
    axios.post.mockResolvedValue({ data: { outcome: "retry_created", payment_transaction: retryTransaction, payment_gateway: retryGateway } });

    renderPage();
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("Your order was created, but the ABA payment QR could not be initialized.");
    fireEvent.click(screen.getByRole("button", { name: "Pay Again" }));
    await flush();

    expect(axios.post).toHaveBeenCalledWith("/payment-gateway/payway/BBS-TEST-0001/retry");
    expect(navigate).toHaveBeenCalledWith("/aba-payment/BBS-TEST-0002", {
      replace: true,
      state: { paymentTransaction: retryTransaction, paymentGateway: retryGateway },
    });
  });

  it("shares the exact PNG bytes with the sanitized merchant transaction ID", async () => {
    const BrowserFile = File;
    let fileParts;
    vi.stubGlobal("File", class extends BrowserFile {
      constructor(parts, filename, options) {
        fileParts = parts;
        super(parts, filename, options);
      }
    });
    const canShare = vi.fn(() => true);
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "canShare", { configurable: true, value: canShare });
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    routeState.paymentTransaction = transaction("pending", {
      merchant_tran_id: "BBS TEST/0001",
    });
    axios.get.mockResolvedValue(response("pending", {
      merchant_tran_id: "BBS TEST/0001",
    }));

    renderPage();
    await flush();

    const action = screen.getByRole("link", { name: "Save / Share QR" });
    expect(action).toHaveAttribute("href", "data:image/png;base64,FAKE");
    expect(screen.getByAltText("ABA KHQR payment QR code")).toHaveAttribute(
      "src",
      "data:image/png;base64,FAKE"
    );

    fireEvent.click(action);
    await flush();

    const sharedFile = canShare.mock.calls[0][0].files[0];
    expect(canShare).toHaveBeenCalledWith({ files: [sharedFile] });
    expect(sharedFile).toBeInstanceOf(File);
    expect(sharedFile.type).toBe("image/png");
    expect(sharedFile.name).toBe("BBS-ABA-QR-BBS-TEST-0001.png");
    expect(Array.from(fileParts[0])).toEqual(
      Array.from(Uint8Array.from(window.atob("FAKE"), (character) => character.charCodeAt(0)))
    );
    expect(share).toHaveBeenCalledWith({ files: [sharedFile] });
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it("keeps the native download fallback when file sharing is unsupported", async () => {
    const canShare = vi.fn(() => false);
    Object.defineProperty(navigator, "canShare", { configurable: true, value: canShare });
    axios.get.mockResolvedValue(response("pending"));

    renderPage();
    await flush();

    const action = screen.getByRole("link", { name: "Save / Share QR" });
    expect(action).toHaveAttribute("href", "data:image/png;base64,FAKE");
    expect(action).toHaveAttribute("download", "BBS-ABA-QR-BBS-TEST-0001.png");

    action.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(action);
    expect(canShare).toHaveBeenCalledOnce();
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the customer cancels the share sheet", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("Cancelled", "AbortError"));
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    axios.get.mockResolvedValue(response("pending"));

    renderPage();
    await flush();
    fireEvent.click(screen.getByRole("link", { name: "Save / Share QR" }));
    await flush();

    expect(share).toHaveBeenCalledOnce();
    expect(screen.queryByText(/Sharing was unavailable/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Download QR" })).not.toBeInTheDocument();
  });

  it("exposes a safe native download after a non-cancellation share failure", async () => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error("Share failed")),
    });
    axios.get.mockResolvedValue(response("pending"));

    renderPage();
    await flush();
    fireEvent.click(screen.getByRole("link", { name: "Save / Share QR" }));
    await flush();

    expect(screen.getByText(/Sharing was unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download QR" })).toHaveAttribute(
      "href",
      "data:image/png;base64,FAKE"
    );
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it("preserves the existing ABA Mobile deeplink", async () => {
    axios.get.mockResolvedValue(response("pending"));

    renderPage();
    await flush();

    expect(screen.getByRole("link", { name: "Open ABA Mobile" })).toHaveAttribute(
      "href",
      "abamobile://payway/test"
    );
  });

  it("does not offer a download when the QR image is unavailable", async () => {
    routeState.paymentGateway = {
      abapay_deeplink: "abamobile://payway/test",
      amount: "26.00",
      currency: "USD",
    };
    axios.get.mockResolvedValue(response("pending"));

    renderPage();
    await flush();

    expect(screen.queryByRole("link", { name: "Save / Share QR" })).not.toBeInTheDocument();
    expect(screen.getByText(/QR code is only available/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open ABA Mobile" })).toBeInTheDocument();
  });

  it.each([
    ["EN", "Save / Share QR"],
    ["KH", "រក្សាទុក / ចែករំលែក QR"],
    ["CN", "保存 / 分享二维码"],
  ])("renders the localized QR action for %s", async (lang, label) => {
    axios.get.mockResolvedValue(response("pending"));

    renderPage(lang);
    await flush();

    expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
  });

  it("handles an approved initial reload response", async () => {
    routeState = undefined;
    axios.get.mockResolvedValueOnce(response("approved"));

    renderPage();
    await flush();

    expect(screen.getByText("Payment Successful")).toBeInTheDocument();
    await advance(30000);
    expect(navigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Payment Successful/i }));
    expect(navigate).toHaveBeenCalledWith("/orders/119/detail", { replace: true });
  });

  it.each(["Enter", " "])("continues from the success overlay with the %s key", async (key) => {
    axios.get.mockResolvedValueOnce(response("approved"));

    renderPage();
    await flush();

    fireEvent.keyDown(screen.getByRole("button", { name: /Payment Successful/i }), { key });

    expect(navigate).toHaveBeenCalledWith("/orders/119/detail", { replace: true });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each(["declined", "failed", "cancelled", "expired"])(
    "stops without redirecting when payment becomes %s",
    async (status) => {
      axios.get.mockResolvedValueOnce(response(status));

      renderPage();
      await flush();
      await advance(12000);

      expect(axios.get).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
      expect(screen.queryByText("Payment Successful")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Payment Successful/i })).not.toBeInTheDocument();
    }
  );

  it("preserves pending state and retries after a temporary network failure", async () => {
    axios.get
      .mockRejectedValueOnce(new Error("temporary network error"))
      .mockResolvedValueOnce(response("pending"));

    renderPage();
    await flush();

    expect(screen.getByRole("status")).toHaveTextContent("We could not refresh");
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);

    await advance(4000);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("does not redirect based only on the embedded order status", async () => {
    axios.get.mockResolvedValue(response("pending", {
      order: { id: 119, status: "completed" },
    }));

    renderPage();
    await flush();
    await advance(10000);

    expect(navigate).not.toHaveBeenCalled();
    expect(screen.queryByText("Payment Successful")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Payment Successful/i })).not.toBeInTheDocument();
  });

  it("cleans up requests, polling, and navigation after unmount", async () => {
    let requestSignal;
    axios.get.mockImplementationOnce((_url, options) => {
      requestSignal = options.signal;
      return new Promise(() => {});
    });

    const view = renderPage();
    expect(axios.get).toHaveBeenCalledTimes(1);
    view.unmount();

    expect(requestSignal.aborted).toBe(true);
    await advance(10000);
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });
});
