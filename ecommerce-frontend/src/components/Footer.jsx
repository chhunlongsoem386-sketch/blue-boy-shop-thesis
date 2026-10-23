import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

const hiddenPaths = ["/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/auth/google/complete"];

const shopName = "Blue Boy";
const shopNameKh = "ប្លូ ប៊យ";

const footerText = {
  EN: {
    aboutTitle: "About",
    about:
      "Sells men's shoes, men's accessories, and men's clothing in many modern styles at reasonable prices.",
    mainBranch: "សាខាចម្បង",
    branch271: "សាខា 271",
    depot: "Location",
    mainAddress: "Phnom Penh, Cambodia, near St. 245",
    branch271Address: "St. 271, Phnom Penh, near Royal area",
    depotAddress: "Market Depot, Phnom Penh, near St. 215",
    connect: "Connect with Us",
    messenger: "Chat On Messenger",
    telegram: "Chat On Telegram",
    channel: "Join Telegram Channel",
    followTiktok: "Follow TikTok",
    copyright: `Copyright © 2026 ${shopName}. All rights reserved.`,
  },
  KH: {
    aboutTitle: "អំពីយើង",
    about:
      "មានលក់ស្បែកជើងបុរស សម្ភារៈប្រើប្រាស់បុរស និងសម្លៀកបំពាក់បុរស ជាច្រើនម៉ូត ទាន់សម័យ និងតម្លៃសមរម្យ។",
    mainBranch: "សាខាចម្បង",
    branch271: "សាខា 271",
    depot: "ទីតាំង",
    mainAddress: "ភ្នំពេញ កម្ពុជា ជិតផ្លូវ 245",
    branch271Address: "ផ្លូវ 271 ភ្នំពេញ ជិតតំបន់ Royal",
    depotAddress: "ផ្សារដេប៉ូ ភ្នំពេញ ជិតផ្លូវ 215",
    connect: "ភ្ជាប់ទំនាក់ទំនងជាមួយយើង",
    messenger: "ជជែកតាម Messenger",
    telegram: "ជជែកតាម Telegram",
    channel: "ចូលរួមឆានែល Telegram",
    followTiktok: "តាមដាន TikTok",
    copyright: `រក្សាសិទ្ធិ © 2026 ${shopNameKh}។`,
  },
  CN: {
    aboutTitle: "关于我们",
    about:
      "销售男士鞋、男士用品和男士服装，款式多样、时尚新颖、价格合理。",
    mainBranch: "សាខាចម្បង",
    branch271: "សាខា 271",
    depot: "位置",
    mainAddress: "金边，靠近 245 街",
    branch271Address: "金边 271 街，靠近 Royal 区域",
    depotAddress: "金边 Depot 市场，靠近 215 街",
    connect: "联系我们",
    messenger: "Messenger 聊天",
    telegram: "Telegram 聊天",
    channel: "加入 Telegram 频道",
    followTiktok: "关注 TikTok",
    copyright: `版权所有 © 2026 ${shopName}。`,
  },
};

function FooterGroup({ compact, title, children, className }) {
  return compact ? <details className={className}><summary>{title}<i className="bi bi-chevron-down" aria-hidden="true" /></summary>{children}</details> : <div className={className}><h3>{title}</h3>{children}</div>;
}

function Footer({ lang }) {
  const location = useLocation();
  const [mobile, setMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767.98px)');
    const update = () => setMobile(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const compact = location.pathname === '/home' && mobile;
  const tx = footerText[lang] || footerText.EN;
  const brandName = lang === "KH" ? "ប្លូ ប៊យ" : "Blue Boy";
  const footerCopyright =
    lang === "KH"
      ? `រក្សាសិទ្ធិ © 2026 ${brandName}។`
      : `Copyright © 2026 ${brandName}. All rights reserved.`;
  const isInvoicePage = /^\/orders\/\d+$/.test(location.pathname);

  if (hiddenPaths.includes(location.pathname) || isInvoicePage) {
    return null;
  }

  return (
    <footer className={`site-footer no-print${location.pathname === "/home" ? " home-compact-footer" : ""}`}>
      <div className="site-footer-inner">
        <section className="site-footer-brand">
          <Link to="/home" className="site-footer-logo">
            <img src="/images/profile.jpg" alt={brandName} />
            <span>{brandName}</span>
          </Link>
          {compact ? <details className="home-footer-about"><summary>{tx.aboutTitle}<i className="bi bi-chevron-down" aria-hidden="true" /></summary><p>{tx.about}</p></details> : <p>{tx.about}</p>}
        </section>

        <div className="footer-divider"></div>

        <section className="site-footer-grid">
          <FooterGroup compact={compact} title={tx.depot} className="footer-contact-card">
            {compact && <p className="home-footer-contact"><a href="mailto:minishop@gmail.com">minishop@gmail.com</a><br /><a href="tel:087927386">087-927-386</a></p>}
            <p className="footer-line footer-highlight">
              <i className="bi bi-geo-alt-fill" aria-hidden="true"></i>
              <span>{tx.depotAddress}</span>
            </p>
            <p className="footer-line">
              <i className="bi bi-telephone-fill" aria-hidden="true"></i>
              <span>
                Cellcard: 092 802 272
                <br />
                Smart: 093 912 991
              </span>
            </p>
            <a href="https://facebook.com" target="_blank" rel="noreferrer" className="footer-social">
              <i className="bi bi-facebook" aria-hidden="true"></i>
              fb.com/minishopdepot
            </a>
          </FooterGroup>

          <FooterGroup compact={compact} title={tx.connect} className="footer-connect-card">
            <a href="https://m.me" target="_blank" rel="noreferrer">
              <i className="bi bi-messenger" aria-hidden="true"></i>
              {tx.messenger}
            </a>
            <a href="https://t.me" target="_blank" rel="noreferrer">
              <i className="bi bi-telegram" aria-hidden="true"></i>
              {tx.telegram}
            </a>
            <a href="https://t.me" target="_blank" rel="noreferrer">
              <i className="bi bi-send-fill" aria-hidden="true"></i>
              {tx.channel}
            </a>
            <a href="https://tiktok.com" target="_blank" rel="noreferrer">
              <i className="bi bi-tiktok" aria-hidden="true"></i>
              {tx.followTiktok}
            </a>
          </FooterGroup>
        </section>

        <div className="footer-bottom">{footerCopyright}</div>
      </div>
    </footer>
  );
}

export default Footer;
