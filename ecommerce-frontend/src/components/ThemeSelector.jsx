import { useTheme } from "../context/useTheme.js";

export default function ThemeSelector({ t }) {
  const { themePreference, setThemePreference } = useTheme();
  const options = [
    { value: "light", label: t.lightMode, icon: "bi-sun" },
    { value: "dark", label: t.darkMode, icon: "bi-moon" },
    { value: "system", label: t.systemTheme, icon: "bi-display" },
  ];
  const selected = options.find((option) => option.value === themePreference);
  return (
    <label className="theme-selector" title={`${t.themeLabel}: ${selected.label}`}>
      <i className={`bi ${selected.icon}`} aria-hidden="true" />
      <select aria-label={t.themeLabel} value={themePreference} onChange={(event) => setThemePreference(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
