import { useContext, useEffect, useId, useRef, useState } from "react";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import TelegramMiniAppLayoutContext from "../context/TelegramMiniAppLayoutContext";
import "./telegram-language-selector.css";

// Same flag images as the website Navbar; language codes/state stay unchanged.
const options = [
  { code: "EN", flag: "https://flagcdn.com/w20/us.png" },
  { code: "KH", flag: "https://flagcdn.com/w20/kh.png" },
  { code: "CN", flag: "https://flagcdn.com/w20/cn.png" },
];

function Flag({ option }) {
  const [failed, setFailed] = useState(false);
  // Decorative: the adjacent language code supplies the accessible name and fallback.
  return <span className="telegram-language-selector__flag" aria-hidden="true">
    {!failed && <img src={option.flag} alt="" width="20" height="14" onError={() => setFailed(true)} />}
  </span>;
}

export default function TelegramLanguageSelector({ shared = false }) {
  const { lang, setLang, t } = useTelegramLanguage();
  const insideSharedLayout = useContext(TelegramMiniAppLayoutContext);
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const items = useRef([]);
  const id = useId();
  const selected = options.find(option => option.code === lang) || options[0];
  const selectedIndex = options.indexOf(selected);
  useEffect(() => {
    if (!open) return;
    items.current[selectedIndex]?.focus();
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, selectedIndex]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const choose = code => { setLang(code); close(); };
  const keyDown = event => {
    if (event.key === "Escape") { event.preventDefault(); close(); }
    if (event.key === "Tab" && open) close();
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      const current = items.current.indexOf(document.activeElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
        : (current + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      items.current[next]?.focus();
    }
  };
  if (insideSharedLayout && !shared) return null;
  return <div className="telegram-language-selector" ref={root} onKeyDown={keyDown}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <span id={`${id}-label`}>{t.language}</span>
    <button type="button" role="combobox" ref={trigger} aria-labelledby={`${id}-label ${id}-value`}
      aria-expanded={open} aria-haspopup="listbox" aria-controls={`${id}-options`}
      onClick={() => setOpen(current => !current)}>
      <Flag key={selected.code} option={selected} /><span id={`${id}-value`}>{selected.code}</span>
    </button>
    {open && <div className="telegram-language-selector__options" role="listbox" id={`${id}-options`} aria-labelledby={`${id}-label`}>
      {options.map((option, index) => <button type="button" role="option" key={option.code}
        ref={element => { items.current[index] = element; }} tabIndex={-1}
        aria-selected={option.code === selected.code} onClick={() => choose(option.code)}>
        <Flag option={option} />{option.code}
      </button>)}
    </div>}
  </div>;
}
