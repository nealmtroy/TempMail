import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Edit3,
  Info,
  Mail,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  clearInbox,
  deleteEmail,
  ensureBffSession,
  fetchDomains,
  fetchEmailDetail,
  fetchInbox,
  type EmailDetail,
  type EmailSummary,
} from "./lib/api";
import AddDomainPage from "./AddDomainPage";
import {
  extractEmailFromPath,
  formatRelativeTime,
  generateRandomEmail,
  generateRandomLocalPart,
  isValidEmailFormat,
} from "./lib/email-utils";

const POLL_SECONDS = 5;

export default function App() {
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem("tm_theme");
    if (saved) return saved === "dark";
    return true; // Default dark mode matching gomail.id
  });

  const [page, setPage] = useState<"inbox" | "add-domain">(() =>
    window.location.pathname.replace(/\/+$/, "") === "/add-domain"
      ? "add-domain"
      : "inbox"
  );

  const [domains, setDomains] = useState<string[]>([]);
  const [mxHost, setMxHost] = useState<string>("mx.domainkamu.com");
  const [address, setAddress] = useState<string>("");
  const [pathError, setPathError] = useState<string | null>(null);

  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEmail, setSelectedEmail] = useState<EmailDetail | null>(null);
  const [viewMode, setViewMode] = useState<"html" | "text">("html");

  const [loadingInbox, setLoadingInbox] = useState(false);
  const [manualSpinning, setManualSpinning] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [copied, setCopied] = useState(false);

  const [showDomainMenu, setShowDomainMenu] = useState(false);
  const domainMenuRef = useRef<HTMLDivElement>(null);

  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customLocal, setCustomLocal] = useState("");
  const [customDomain, setCustomDomain] = useState("");

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Palette tokens matching gomail.id
  const t = dark
    ? {
        bg: "#090909",
        surface: "#1d1d1b",
        card: "#151514",
        border: "#262521",
        text: "#f3f1ec",
        muted: "#8c897f",
        subtle: "#5c5a53",
        invBg: "#f3f1ec",
        invText: "#0b0b0a",
        dot: "#cfe8b8",
      }
    : {
        bg: "#f7f5f0",
        surface: "#ffffff",
        card: "#ffffff",
        border: "#e2dfd7",
        text: "#111110",
        muted: "#6b685f",
        subtle: "#9c988e",
        invBg: "#111110",
        invText: "#f7f5f0",
        dot: "#2f7d44",
      };

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("tm_theme", dark ? "dark" : "light");
  }, [dark]);

  // Close domain dropdown on outside click
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        domainMenuRef.current &&
        !domainMenuRef.current.contains(e.target as Node)
      ) {
        setShowDomainMenu(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const navigateToEmail = useCallback(
    (newEmail: string, replace = false) => {
      const normalized = newEmail.trim().toLowerCase();
      setAddress(normalized);
      setPathError(null);
      setSelectedId(null);
      setSelectedEmail(null);
      localStorage.setItem("tm_last_email", normalized);
      const targetPath = `/${normalized}`;
      if (window.location.pathname !== targetPath) {
        if (replace) {
          window.history.replaceState(null, "", targetPath);
        } else {
          window.history.pushState(null, "", targetPath);
        }
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        await ensureBffSession();
        const { domains: allowed, mxHost: host } = await fetchDomains();
        if (!active) return;
        setDomains(allowed);
        if (host) setMxHost(host);
        const defaultDomain = allowed[0] || "example.com";
        setCustomDomain(defaultDomain);

        const isAddDomain =
          window.location.pathname.replace(/\/+$/, "") === "/add-domain";
        const fromPath = isAddDomain
          ? null
          : extractEmailFromPath(window.location.pathname);
        if (fromPath) {
          if (!isValidEmailFormat(fromPath)) {
            setPathError(`Format email pada URL tidak valid: "${fromPath}"`);
          } else {
            navigateToEmail(fromPath, true);
          }
        } else {
          const last = localStorage.getItem("tm_last_email");
          const lastDomain = last?.split("@")[1];
          const chosen =
            last &&
            isValidEmailFormat(last) &&
            lastDomain &&
            allowed.includes(lastDomain)
              ? last
              : generateRandomEmail(defaultDomain);
          if (isAddDomain) {
            setAddress(chosen);
          } else {
            navigateToEmail(chosen, true);
          }
        }
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Gagal memuat aplikasi"
        );
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [navigateToEmail]);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname.replace(/\/+$/, "") === "/add-domain") {
        setPage("add-domain");
        return;
      }
      setPage("inbox");
      const fromPath = extractEmailFromPath(window.location.pathname);
      if (fromPath && isValidEmailFormat(fromPath)) {
        setAddress(fromPath);
        setPathError(null);
        setSelectedId(null);
        setSelectedEmail(null);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const loadInbox = useCallback(async () => {
    if (!address || pathError) return;
    setLoadingInbox(true);
    try {
      const list = await fetchInbox(address);
      setEmails(list);
      setErrorMsg(null);
      const currentDomain = address.split("@")[1];
      if (currentDomain && !domains.includes(currentDomain)) {
        fetchDomains()
          .then((res) => setDomains(res.domains))
          .catch(() => {});
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat kotak masuk"
      );
    } finally {
      setLoadingInbox(false);
    }
  }, [address, pathError, domains]);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!address || pathError) return;
    const timer = setInterval(() => {
      loadInbox();
    }, POLL_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [address, pathError, loadInbox]);

  const handleManualRefresh = async () => {
    if (manualSpinning) return;
    setManualSpinning(true);
    await Promise.all([
      loadInbox(),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
    setManualSpinning(false);
  };

  const handleSelectEmail = async (id: string) => {
    setSelectedId(id);
    setLoadingDetail(true);
    try {
      const detail = await fetchEmailDetail(address, id);
      setSelectedEmail(detail);
      setViewMode(detail.html_body ? "html" : "text");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membuka pesan");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCopy = async () => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRandomize = () => {
    const currentDomain = address.split("@")[1];
    const domain =
      (currentDomain && domains.includes(currentDomain) && currentDomain) ||
      domains[0] ||
      "example.com";
    navigateToEmail(generateRandomEmail(domain));
  };

  const handleSwitchDomain = (targetDomain: string) => {
    const local = address.split("@")[0] || "user";
    navigateToEmail(`${local}@${targetDomain}`);
    setShowDomainMenu(false);
  };

  const handleDeleteOne = async (id: string) => {
    try {
      await deleteEmail(address, id);
      setEmails((prev) => prev.filter((e) => e.id !== id));
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedEmail(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghapus pesan");
    }
  };

  const handleClearInbox = async () => {
    if (!address || emails.length === 0) return;
    try {
      await clearInbox(address);
      setEmails([]);
      setSelectedId(null);
      setSelectedEmail(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mengosongkan kotak masuk"
      );
    }
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customLocal
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._+-]/g, "");
    const finalLocal = cleaned || generateRandomLocalPart();
    const targetDomain = customDomain || domains[0] || "example.com";
    navigateToEmail(`${finalLocal}@${targetDomain}`);
    setShowCustomModal(false);
    setCustomLocal("");
  };

  const openAddDomainPage = () => {
    setPage("add-domain");
    if (window.location.pathname !== "/add-domain") {
      window.history.pushState(null, "", "/add-domain");
    }
  };

  const backToInboxPage = () => {
    setPage("inbox");
    const target = address ? `/${address}` : "/";
    if (window.location.pathname !== target) {
      window.history.pushState(null, "", target);
    }
  };

  const safeHtmlSrcDoc = useMemo(() => {
    if (!selectedEmail?.html_body) return "";
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <base target="_blank" />
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; margin: 16px; color: #111110; line-height: 1.55; word-break: break-word; }
      img { max-width: 100%; height: auto; }
    </style>
  </head>
  <body>${selectedEmail.html_body}</body>
</html>`;
  }, [selectedEmail]);

  if (page === "add-domain") {
    return (
      <AddDomainPage
        dark={dark}
        mxHost={mxHost}
        onToggleDark={() => setDark((d) => !d)}
        onBackToInbox={backToInboxPage}
        onDomainAdded={(domain, allDomains) => {
          setDomains(allDomains);
          const local = address.split("@")[0] || "user";
          setAddress(`${local}@${domain}`);
        }}
        t={t}
      />
    );
  }

  return (
    <div
      style={{
        minHeight: "100dvh",
        background: t.bg,
        color: t.text,
        display: "flex",
        justifyContent: "center",
        padding: "38px 24px",
        transition: "background 0.25s ease, color 0.25s ease",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "600px",
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        {/* Top Header */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "0 0 22px",
            borderBottom: `1px solid ${t.border}`,
            marginBottom: "26px",
          }}
        >
          <div
            style={{
              width: "26px",
              height: "26px",
              borderRadius: "999px",
              background: t.invBg,
              color: t.invText,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Mail size={14} strokeWidth={2.2} />
          </div>
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: "16px",
              letterSpacing: "0.2px",
              color: t.text,
            }}
          >
            TempMail
          </span>

          <span
            style={{
              marginLeft: "auto",
              display: "inline-flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <button
              type="button"
              onClick={openAddDomainPage}
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "10.5px",
                letterSpacing: "1px",
                textTransform: "uppercase",
                color: t.text,
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: 0,
                whiteSpace: "nowrap",
              }}
            >
              Add Your Domain
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label={dark ? "Mode terang" : "Mode gelap"}
              title={dark ? "Mode terang" : "Mode gelap"}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "30px",
                height: "30px",
                borderRadius: "999px",
                border: `1px solid ${t.border}`,
                background: t.surface,
                color: t.text,
                cursor: "pointer",
                padding: 0,
              }}
            >
              {dark ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </span>
        </header>

        {/* Email Address Section */}
        <section style={{ marginBottom: "26px" }}>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "11px",
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              color: t.muted,
              marginBottom: "12px",
            }}
          >
            Alamat email
          </div>

          {pathError ? (
            <div
              style={{
                padding: "16px 18px",
                background: t.surface,
                border: `1px solid ${t.border}`,
                borderRadius: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <span style={{ fontSize: "14px", color: "#ef4444" }}>
                {pathError}
              </span>
              <div>
                <button
                  type="button"
                  onClick={handleRandomize}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    fontWeight: 600,
                    fontSize: "14px",
                    padding: "11px 20px",
                    borderRadius: "999px",
                    border: `1px solid ${t.border}`,
                    background: t.invBg,
                    color: t.invText,
                    cursor: "pointer",
                  }}
                >
                  Buat email acak
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                ref={domainMenuRef}
                style={{ position: "relative", marginBottom: "22px" }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "stretch",
                    background: t.surface,
                    border: `1px solid ${t.border}`,
                    borderRadius: "12px",
                    overflow: "hidden",
                    transition: "border-color 0.15s",
                  }}
                >
                  <div
                    onClick={handleCopy}
                    title="Klik untuk menyalin"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      padding: "16px 18px",
                      fontFamily: "var(--font-mono)",
                      fontWeight: 700,
                      fontSize: "clamp(18px, 4.5vw, 26px)",
                      lineHeight: 1.15,
                      letterSpacing: "-0.3px",
                      color: t.text,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {address || "..."}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowDomainMenu((o) => !o)}
                    title="Ganti domain"
                    aria-label="Ganti domain"
                    style={{
                      flex: "0 0 auto",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "54px",
                      cursor: "pointer",
                      background: t.invBg,
                      border: "none",
                      borderLeft: `1px solid ${t.border}`,
                      color: t.invText,
                    }}
                  >
                    <ChevronDown
                      size={16}
                      strokeWidth={2.2}
                      style={{
                        transform: showDomainMenu ? "rotate(180deg)" : "none",
                        transition: "transform 0.18s",
                      }}
                    />
                  </button>
                </div>

                {/* Domain Dropdown */}
                {showDomainMenu && (
                  <div
                    style={{
                      position: "absolute",
                      top: "calc(100% + 6px)",
                      right: 0,
                      left: 0,
                      zIndex: 30,
                      background: t.surface,
                      border: `1px solid ${t.border}`,
                      borderRadius: "12px",
                      padding: "6px",
                      boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
                      maxHeight: "220px",
                      overflowY: "auto",
                    }}
                  >
                    {domains.map((dom) => {
                      const activeDom = address.split("@")[1] === dom;
                      return (
                        <button
                          key={dom}
                          type="button"
                          onClick={() => handleSwitchDomain(dom)}
                          style={{
                            width: "100%",
                            textAlign: "left",
                            padding: "10px 12px",
                            borderRadius: "8px",
                            border: "none",
                            background: activeDom ? t.invBg : "transparent",
                            color: activeDom ? t.invText : t.text,
                            fontFamily: "var(--font-mono)",
                            fontSize: "13px",
                            fontWeight: activeDom ? 700 : 500,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                          }}
                        >
                          <span>@{dom}</span>
                          {activeDom && <Check size={14} />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Action Pills */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!address}
                  style={{
                    flex: "0 0 auto",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: "14px",
                    padding: "13px 22px",
                    cursor: "pointer",
                    borderRadius: "999px",
                    border: `1px solid ${t.border}`,
                    background: t.invBg,
                    color: t.invText,
                  }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Tersalin" : "Salin"}
                </button>

                <button
                  type="button"
                  onClick={handleRandomize}
                  style={{
                    flex: "0 0 auto",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: "14px",
                    padding: "13px 22px",
                    cursor: "pointer",
                    borderRadius: "999px",
                    border: `1px solid ${t.border}`,
                    background: "transparent",
                    color: t.text,
                  }}
                >
                  <RefreshCw size={14} />
                  Ganti email
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCustomLocal("");
                    setCustomDomain(address.split("@")[1] || domains[0] || "");
                    setShowCustomModal(true);
                  }}
                  style={{
                    flex: "0 0 auto",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: "14px",
                    padding: "13px 18px",
                    cursor: "pointer",
                    borderRadius: "999px",
                    border: `1px solid ${t.border}`,
                    background: "transparent",
                    color: t.muted,
                  }}
                >
                  <Edit3 size={14} />
                  Custom
                </button>
              </div>
            </>
          )}
        </section>

        {errorMsg && (
          <div
            style={{
              marginBottom: "16px",
              padding: "10px 14px",
              borderRadius: "12px",
              border: "1px solid rgba(239, 68, 68, 0.35)",
              background: "rgba(239, 68, 68, 0.1)",
              color: "#f87171",
              fontSize: "13px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              style={{
                background: "transparent",
                border: "none",
                color: "inherit",
                cursor: "pointer",
                padding: "2px",
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Inbox / Reader Section */}
        <section
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              marginBottom: "14px",
            }}
          >
            {selectedEmail ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setSelectedEmail(null);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "transparent",
                  border: "none",
                  color: t.text,
                  fontFamily: "var(--font-display)",
                  fontWeight: 600,
                  fontSize: "14px",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                <ArrowLeft size={15} />
                Kembali ke kotak masuk
              </button>
            ) : (
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 600,
                  fontSize: "15px",
                  color: t.text,
                }}
              >
                Kotak masuk {emails.length > 0 ? `(${emails.length})` : ""}
              </span>
            )}

            <span
              style={{
                marginLeft: "auto",
                display: "inline-flex",
                alignItems: "center",
                gap: "7px",
                fontFamily: "var(--font-mono)",
                fontSize: "10.5px",
                letterSpacing: "0.8px",
                textTransform: "uppercase",
                color: t.muted,
              }}
            >
              <span
                style={{
                  position: "relative",
                  display: "inline-flex",
                  width: "8px",
                  height: "8px",
                }}
              >
                <span
                  className="cc-ping"
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: "999px",
                    background: t.dot,
                  }}
                />
                <span
                  style={{
                    position: "relative",
                    width: "8px",
                    height: "8px",
                    borderRadius: "999px",
                    background: t.dot,
                  }}
                />
              </span>
              {manualSpinning ? "Memeriksa..." : "Menunggu pesan masuk"}
            </span>

            {emails.length > 0 && !selectedEmail && (
              <button
                type="button"
                onClick={handleClearInbox}
                title="Kosongkan kotak masuk"
                aria-label="Kosongkan kotak masuk"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "28px",
                  height: "28px",
                  flex: "0 0 auto",
                  borderRadius: "999px",
                  border: `1px solid ${t.border}`,
                  background: t.surface,
                  color: t.muted,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                <Trash2 size={13} />
              </button>
            )}

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={manualSpinning || loadingInbox}
              title="Segarkan"
              aria-label="Segarkan kotak masuk"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "28px",
                height: "28px",
                flex: "0 0 auto",
                borderRadius: "999px",
                border: `1px solid ${t.border}`,
                background: t.surface,
                color: t.text,
                cursor: "pointer",
                padding: 0,
                opacity: manualSpinning ? 0.7 : 1,
              }}
            >
              <RefreshCw
                size={13}
                className={manualSpinning || loadingInbox ? "animate-spin" : ""}
              />
            </button>
          </div>

          {!selectedEmail && (
            <div
              role="note"
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "9px",
                marginBottom: "12px",
                padding: "10px 12px",
                background: t.surface,
                border: `1px solid ${t.border}`,
                borderRadius: "12px",
                fontFamily: "var(--font-display)",
                fontSize: "12.5px",
                lineHeight: 1.5,
                color: t.muted,
              }}
            >
              <Info
                size={14}
                style={{ flex: "0 0 auto", marginTop: "2px" }}
                aria-hidden="true"
              />
              <span>
                Pesan otomatis dihapus setelah 7 hari. Jika ada yang penting,
                harap backup secepatnya.
              </span>
            </div>
          )}

          {/* Content Area: Reader vs List vs Empty */}
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
            {loadingDetail ? (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "40px",
                  color: t.muted,
                  fontSize: "14px",
                }}
              >
                Membuka pesan...
              </div>
            ) : selectedEmail ? (
              <div
                style={{
                  background: t.surface,
                  border: `1px solid ${t.border}`,
                  borderRadius: "12px",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                <div
                  style={{
                    padding: "16px 18px",
                    borderBottom: `1px solid ${t.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <h2
                      style={{
                        margin: 0,
                        fontSize: "16px",
                        fontWeight: 700,
                        color: t.text,
                      }}
                    >
                      {selectedEmail.subject}
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleDeleteOne(selectedEmail.id)}
                      title="Hapus pesan"
                      style={{
                        padding: "6px",
                        borderRadius: "8px",
                        border: `1px solid ${t.border}`,
                        background: "transparent",
                        color: t.muted,
                        cursor: "pointer",
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      fontSize: "12.5px",
                      color: t.muted,
                    }}
                  >
                    <span>
                      <strong style={{ color: t.text, fontWeight: 600 }}>
                        {selectedEmail.sender_name
                          ? `${selectedEmail.sender_name} <${selectedEmail.sender_address}>`
                          : selectedEmail.sender_address}
                      </strong>
                      {" • "}
                      {new Date(selectedEmail.received_at * 1000).toLocaleString(
                        "id-ID"
                      )}
                    </span>

                    {selectedEmail.html_body && selectedEmail.text_body && (
                      <div
                        style={{
                          display: "inline-flex",
                          borderRadius: "8px",
                          border: `1px solid ${t.border}`,
                          overflow: "hidden",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setViewMode("html")}
                          style={{
                            padding: "4px 10px",
                            fontSize: "11px",
                            fontWeight: 600,
                            border: "none",
                            cursor: "pointer",
                            background:
                              viewMode === "html" ? t.invBg : "transparent",
                            color: viewMode === "html" ? t.invText : t.muted,
                          }}
                        >
                          HTML
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode("text")}
                          style={{
                            padding: "4px 10px",
                            fontSize: "11px",
                            fontWeight: 600,
                            border: "none",
                            cursor: "pointer",
                            background:
                              viewMode === "text" ? t.invBg : "transparent",
                            color: viewMode === "text" ? t.invText : t.muted,
                          }}
                        >
                          Teks
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {viewMode === "html" && selectedEmail.html_body ? (
                  <iframe
                    title="Isi email"
                    sandbox=""
                    srcDoc={safeHtmlSrcDoc}
                    style={{
                      width: "100%",
                      minHeight: "360px",
                      border: "none",
                      background: "#ffffff",
                    }}
                  />
                ) : (
                  <pre
                    style={{
                      margin: 0,
                      padding: "18px",
                      fontSize: "13.5px",
                      lineHeight: 1.6,
                      whiteSpace: "pre-wrap",
                      fontFamily: "var(--font-display)",
                      color: t.text,
                    }}
                  >
                    {selectedEmail.text_body || "(Tidak ada isi teks)"}
                  </pre>
                )}
              </div>
            ) : emails.length === 0 ? (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  padding: "30px",
                  gap: "8px",
                }}
              >
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: "15px",
                    color: t.muted,
                  }}
                >
                  Belum ada pesan.
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "13px",
                    color: t.subtle,
                    maxWidth: "240px",
                    lineHeight: 1.5,
                  }}
                >
                  Pesan yang dikirim ke alamat ini akan tampil di sini.
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {emails.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectEmail(item.id)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "14px 16px",
                      background: t.surface,
                      border: `1px solid ${t.border}`,
                      borderRadius: "12px",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontSize: "12px",
                          color: t.muted,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.sender_name || item.sender_address}
                      </span>
                      <span
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontSize: "11px",
                          color: t.subtle,
                          flexShrink: 0,
                        }}
                      >
                        {formatRelativeTime(item.received_at)}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: "14.5px",
                        fontWeight: 600,
                        color: t.text,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.subject}
                    </div>
                    <div
                      style={{
                        fontSize: "13px",
                        color: t.muted,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.snippet || "(Kosong)"}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Custom Username Modal */}
      {showCustomModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "rgba(0,0,0,0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <form
            onSubmit={handleCustomSubmit}
            style={{
              width: "100%",
              maxWidth: "420px",
              background: t.surface,
              border: `1px solid ${t.border}`,
              borderRadius: "14px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <strong style={{ fontSize: "15px", color: t.text }}>
                Buat Alamat Custom
              </strong>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: t.muted,
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <input
                type="text"
                placeholder="kosongkan untuk acak"
                value={customLocal}
                onChange={(e) => setCustomLocal(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: `1px solid ${t.border}`,
                  background: t.bg,
                  color: t.text,
                  fontFamily: "var(--font-mono)",
                  fontSize: "13px",
                  outline: "none",
                }}
              />
              <div className="flex items-center gap-2 min-w-0 sm:max-w-[200px]">
                <span style={{ color: t.muted, flexShrink: 0 }}>@</span>
                <select
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "10px 12px",
                    borderRadius: "10px",
                    border: `1px solid ${t.border}`,
                    background: t.bg,
                    color: t.text,
                    fontFamily: "var(--font-mono)",
                    fontSize: "13px",
                    outline: "none",
                  }}
                >
                  {domains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "8px",
              }}
            >
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                style={{
                  padding: "10px 16px",
                  borderRadius: "999px",
                  border: `1px solid ${t.border}`,
                  background: "transparent",
                  color: t.text,
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Batal
              </button>
              <button
                type="submit"
                style={{
                  padding: "10px 18px",
                  borderRadius: "999px",
                  border: "none",
                  background: t.invBg,
                  color: t.invText,
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Buka Kotak Masuk
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}
