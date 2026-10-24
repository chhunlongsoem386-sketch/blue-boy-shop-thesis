import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import langData from "../lang";
import AuthShell from "../components/AuthShell";
import { getCartItemOptions } from "../utils/checkout";
import { roleHome } from "../utils/roleAccess";
import { playError, playSuccess } from "../utils/sounds";
import GoogleSignInButton from "../components/GoogleSignInButton";
import SymbioteButton from "../components/SymbioteButton";
import { customerRedirect } from "../utils/googleAuth";

function Login({ lang, setLang }) {
  const t = langData[lang] || langData.EN;
  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.redirectTo;

  useEffect(() => {
    const token = localStorage.getItem("token");
    const savedUser = localStorage.getItem("user");
    const user = savedUser ? JSON.parse(savedUser) : null;

    if (token && redirectTo) {
      navigate(redirectTo);
    } else if (token && user?.role === "admin") {
      navigate("/dashboard");
    } else if (token) {
      navigate("/home");
    }
  }, [navigate, redirectTo]);

  useEffect(() => {
    if (message) {
      playSuccess();
      toast.success(message);
    }
  }, [message]);

  useEffect(() => {
    if (error) {
      playError();
      toast.error(error);
    }
  }, [error]);

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const res = await axios.post("/login", form);

      const token = res.data.token;
      const user = res.data.user;

      localStorage.setItem("token", token);

      localStorage.setItem("user", JSON.stringify(user));

      axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;

      const localCart = JSON.parse(localStorage.getItem("cart")) || [];

        if (localCart.length > 0) {
        try {
            await axios.post("/cart/merge", {
                items: localCart.map(item => ({
                    id: item.product_id || item.id,
                    product_variant_id: item.product_variant_id || item.variant?.id || null,
                    quantity: item.quantity || item.qty || 1,
                    options: getCartItemOptions(item),
                }))
            });

            localStorage.removeItem("cart"); // clear local cart after merge
        } catch {
            console.error("Merge cart failed");
        }
        }

      window.dispatchEvent(new Event("userChanged"));

      setMessage(t.loginSuccessRedirecting);

      setTimeout(() => {
        const hasCart = localCart.length > 0;

        if (redirectTo) {
            navigate(redirectTo);
        } else if (hasCart && user?.role === "customer") {
            navigate("/cart"); // 🔥 go back to cart after login
        } else {
            navigate(roleHome(user?.role));
        }
        }, 500);
    } catch (err) {
      if (err.response?.data?.errors) {
        const errors = err.response.data.errors;
        const firstError = Object.values(errors)[0][0];
        setError(firstError);
      } else if (err.response?.data?.code === "account_deactivated") {
        setError(t.loginAccountDeactivated);
      } else {
        setError(err.response?.data?.message || t.loginFailed);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell t={t} lang={lang} setLang={setLang} title={t.loginWelcome.heading} subtitle={t.loginWelcome.subtitle} titleId="login-title" enableEntrance>

          {(!redirectTo || customerRedirect(redirectTo)) && (
            <GoogleSignInButton t={t} redirectTo={redirectTo} disabled={loading} />
          )}

          <form onSubmit={handleLogin} className="login-form">
            <div className="login-field">
              <label htmlFor="login-email">{t.emailAddress}</label>
              <div className="login-input-wrap">
                <i className="bi bi-envelope" aria-hidden="true"></i>
                <input
                  id="login-email"
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder={t.enterYourEmail}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="login-password">{t.password}</label>
              <div className="login-input-wrap login-password-wrap">
                <i className="bi bi-lock" aria-hidden="true"></i>
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  placeholder={t.enterYourPassword}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="login-visibility-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? t.hide : t.show}
                  title={showPassword ? t.hide : t.show}
                >
                  <i
                    className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`}
                    aria-hidden="true"
                  ></i>
                </button>
              </div>
            </div>

            <div className="login-form-row">
              <Link to="/forgot-password">{t.forgotPasswordQuestion}</Link>
            </div>

            <SymbioteButton type="submit" className="login-submit" disabled={loading} loading={loading}>
              {loading ? (
                <>
                  <span
                    className="spinner-border spinner-border-sm"
                    aria-hidden="true"
                  ></span>
                  <span>{t.loggingIn}</span>
                </>
              ) : (
                <>
                  <span>{t.loginWelcome.signIn}</span>
                  <i className="bi bi-arrow-right" aria-hidden="true"></i>
                </>
              )}
            </SymbioteButton>

            <p className="login-register">
              {t.dontHaveAccount}{" "}
              <Link to="/register">{t.createAccount}</Link>
            </p>
          </form>
    </AuthShell>
  );
}

export default Login;
