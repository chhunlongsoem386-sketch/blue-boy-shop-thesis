// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import AuthShell from "./AuthShell";
import { ThemeProvider } from "../context/ThemeContext";
import langData from "../lang";

function PersistedAuthShell() {
  const [lang, setLang] = useState(() => localStorage.getItem("lang") || "EN");
  return <ThemeProvider><AuthShell t={langData[lang]} lang={lang} setLang={setLang} title="Test" titleId="auth-title">
    <p>Auth content</p>
  </AuthShell></ThemeProvider>;
}

afterEach(() => { cleanup(); localStorage.clear(); });

it.each([
  ["EN", "/flags/us.svg", "English"],
  ["KH", "/flags/kh.svg", "Khmer"],
  ["CN", "/flags/cn.svg", "Chinese"],
])("renders the %s selector with a local flag asset and one language code", (language, flag, accessibleOption) => {
  localStorage.setItem("lang", language);
  const { container } = render(<PersistedAuthShell />);
  const select = screen.getByRole("combobox", { name: langData[language].language });
  expect(select).toHaveValue(language);
  expect(screen.getByRole("option", { name: accessibleOption })).toBeInTheDocument();
  expect(container.querySelector(".login-language-flag")).toHaveAttribute("src", flag);
  expect(select).toHaveTextContent(language);
  expect(select).not.toHaveTextContent(new RegExp(`${language}\\s+${language}`));
  expect([...select.options].filter(option => option.textContent === language)).toHaveLength(1);
  expect(container.querySelector(".login-language-flag").alt).toBe("");
});

it("switches languages and restores the persisted choice on the next auth mount", () => {
  localStorage.setItem("lang", "EN");
  const view = render(<PersistedAuthShell />);
  fireEvent.change(screen.getByRole("combobox", { name: langData.EN.language }), { target: { value: "KH" } });
  expect(localStorage.getItem("lang")).toBe("KH");
  expect(screen.getByRole("combobox", { name: langData.KH.language })).toHaveValue("KH");
  expect(view.container.querySelector(".login-language-flag")).toHaveAttribute("src", "/flags/kh.svg");

  view.unmount();
  render(<PersistedAuthShell />);
  expect(screen.getByRole("combobox", { name: langData.KH.language })).toHaveValue("KH");
  expect(document.querySelector(".login-language-flag")).toHaveAttribute("src", "/flags/kh.svg");
});
