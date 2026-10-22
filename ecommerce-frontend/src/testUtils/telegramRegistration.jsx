import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { render } from "./telegramLanguage";
import TelegramMiniApp from "../pages/TelegramMiniApp";
import TelegramRegister from "../pages/TelegramRegister";
import TelegramVerifyEmail from "../pages/TelegramVerifyEmail";

export function renderRegistration(path = "/telegram-app/register") {
  function Location() {
    const location = useLocation();
    return <output data-testid="registration-location">{JSON.stringify({ path: location.pathname, state: location.state })}</output>;
  }
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/telegram-app/register" element={<TelegramRegister />} />
    <Route path="/telegram-app/register/verify" element={<TelegramVerifyEmail />} />
    <Route path="/telegram-app" element={<TelegramMiniApp />} />
    <Route path="/telegram-app/shop" element={<p>Public catalog destination</p>} />
    <Route path="/telegram-app/product/:id" element={<p>Product destination</p>} />
  </Routes><Location /></MemoryRouter>);
}
