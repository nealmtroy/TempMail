import { useMemo, useState } from "react";
import { Mail, Moon, Sun } from "lucide-react";
import { verifyAndAddDomain } from "./lib/api";

interface ThemePalette {
  bg: string;
  surface: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  subtle: string;
  invBg: string;
  invText: string;
  dot: string;
}

interface AddDomainPageProps {
  dark: boolean;
  mxHost: string;
  onToggleDark: () => void;
  onBackToInbox: () => void;
  onDomainAdded: (domain: string, allDomains: string[]) => void;
  t: ThemePalette;
}

export default function AddDomainPage({
  dark,
  mxHost,
  onToggleDark,
  onBackToInbox,
  onDomainAdded,
  t,
}: AddDomainPageProps) {
  const [domainInput, setDomainInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copiedMx, setCopiedMx] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const dnsNameHint = useMemo(() => {
    const clean = domainInput.trim().toLowerCase();
    if (!clean) return "@";
    const parts = clean.split(".").filter(Boolean);
    if (parts.length > 2) return parts[0];
    return "@";
  }, [domainInput]);

  const handleCopyMx = async () => {
    await navigator.clipboard.writeText(mxHost);
    setCopiedMx(true);
    setTimeout(() => setCopiedMx(false), 1600);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = domainInput.trim().toLowerCase();
    if (!clean) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await verifyAndAddDomain(clean);
      onDomainAdded(res.domain, res.domains);
      setFeedback({
        type: "ok",
        text: `Domain ${res.domain} berhasil diverifikasi dan sekarang tersedia di pilihan domain!`,
      });
      setDomainInput("");
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memverifikasi domain",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100dvh",
        background: t.bg,
        color: t.text,
        display: "flex",
        justifyContent: "center",
        padding: "38px 24px 80px",
        transition: "background 0.25s ease, color 0.25s ease",
      }}
    >
      <div style={{ width: "100%", maxWidth: "680px" }}>
        {/* Header */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "0 0 22px",
            borderBottom: `1px solid ${t.border}`,
          }}
        >
          <button
            type="button"
            onClick={onBackToInbox}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "10px",
              background: "transparent",
              border: "none",
              padding: 0,
              cursor: "pointer",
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
                color: t.text,
              }}
            >
              TempMail
            </span>
          </button>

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
              onClick={onBackToInbox}
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "10.5px",
                letterSpacing: "1px",
                textTransform: "uppercase",
                color: t.muted,
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: 0,
              }}
            >
              Kembali ke Kotak Masuk
            </button>

            <button
              type="button"
              onClick={onToggleDark}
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

        {/* Hero */}
        <section style={{ marginTop: "52px" }}>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "11px",
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              color: t.muted,
              marginBottom: "14px",
            }}
          >
            Tambah Domain
          </div>
          <h1
            style={{
              margin: 0,
              maxWidth: "560px",
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              fontSize: "24px",
              lineHeight: 1.45,
              letterSpacing: "-0.3px",
              color: t.text,
            }}
          >
            Arahkan record MX domain atau subdomain Anda ke{" "}
            <code
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.9em",
                color: t.text,
                background: t.surface,
                border: `1px solid ${t.border}`,
                borderRadius: "5px",
                padding: "1px 6px",
                wordBreak: "break-all",
              }}
            >
              {mxHost}
            </code>
            , kemudian ikuti langkah-langkah berikut.
          </h1>
        </section>

        {/* Domain Input & MX Record Card */}
        <section
          style={{
            marginTop: "36px",
            background: t.card,
            border: `1px solid ${t.border}`,
            borderRadius: "18px",
            padding: "28px",
          }}
        >
          <form onSubmit={handleSubmit}>
            <label
              htmlFor="domain"
              style={{
                display: "block",
                fontFamily: "var(--font-display)",
                fontWeight: 600,
                fontSize: "14px",
                color: t.text,
                marginBottom: "10px",
              }}
            >
              Nama domain
            </label>

            <div className="flex flex-col sm:flex-row gap-2">
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  background: t.surface,
                  border: `1px solid ${t.border}`,
                  borderRadius: "12px",
                  paddingLeft: "14px",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "15px",
                    color: t.subtle,
                  }}
                >
                  @
                </span>
                <input
                  id="domain"
                  type="text"
                  required
                  placeholder="tmp.domainanda.com"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoComplete="off"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    padding: "13px 12px 13px 8px",
                    fontFamily: "var(--font-mono)",
                    fontSize: "14px",
                    color: t.text,
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{
                  padding: "13px 22px",
                  borderRadius: "12px",
                  border: "none",
                  background: t.invBg,
                  color: t.invText,
                  fontFamily: "var(--font-display)",
                  fontWeight: 600,
                  fontSize: "14px",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {submitting ? "Memeriksa..." : "Tambahkan"}
              </button>
            </div>
          </form>

          {feedback && (
            <div
              style={{
                marginTop: "12px",
                padding: "10px 14px",
                borderRadius: "10px",
                fontSize: "13px",
                background:
                  feedback.type === "ok"
                    ? "rgba(34,197,94,0.12)"
                    : "rgba(239,68,68,0.12)",
                color: feedback.type === "ok" ? "#4ade80" : "#f87171",
              }}
            >
              {feedback.text}
            </div>
          )}

          {/* MX Record Table */}
          <div style={{ marginTop: "20px" }}>
            <div
              className="grid grid-cols-1 sm:grid-cols-12"
              style={{
                background: t.surface,
                border: `1px solid ${t.border}`,
                borderRadius: "12px",
                overflow: "hidden",
              }}
            >
              <div
                className="sm:col-span-2"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  padding: "12px 14px",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "10.5px",
                    letterSpacing: "1px",
                    textTransform: "uppercase",
                    color: t.subtle,
                  }}
                >
                  Type
                </span>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "14px",
                    fontWeight: 700,
                    color: t.text,
                  }}
                >
                  MX
                </span>
              </div>

              <div
                className="sm:col-span-2 border-t sm:border-t-0 sm:border-l"
                style={{
                  borderColor: t.border,
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  padding: "12px 14px",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "10.5px",
                    letterSpacing: "1px",
                    textTransform: "uppercase",
                    color: t.subtle,
                  }}
                >
                  Name
                </span>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "14px",
                    fontWeight: 700,
                    color: t.text,
                  }}
                >
                  {dnsNameHint}
                </span>
              </div>

              <div
                className="sm:col-span-6 border-t sm:border-t-0 sm:border-l"
                style={{
                  borderColor: t.border,
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  padding: "12px 14px",
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "10.5px",
                    letterSpacing: "1px",
                    textTransform: "uppercase",
                    color: t.subtle,
                  }}
                >
                  Value / Target
                </span>
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    minWidth: 0,
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: "13.5px",
                      fontWeight: 700,
                      color: t.text,
                      wordBreak: "break-all",
                    }}
                  >
                    {mxHost}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyMx}
                    style={{
                      flex: "0 0 auto",
                      cursor: "pointer",
                      border: `1px solid ${t.border}`,
                      background: "transparent",
                      color: t.muted,
                      borderRadius: "6px",
                      padding: "3px 8px",
                      fontFamily: "var(--font-mono)",
                      fontSize: "11px",
                    }}
                  >
                    {copiedMx ? "Tersalin" : "Salin"}
                  </button>
                </span>
              </div>

              <div
                className="sm:col-span-2 border-t sm:border-t-0 sm:border-l"
                style={{
                  borderColor: t.border,
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  padding: "12px 14px",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "10.5px",
                    letterSpacing: "1px",
                    textTransform: "uppercase",
                    color: t.subtle,
                  }}
                >
                  Priority
                </span>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "14px",
                    fontWeight: 700,
                    color: t.text,
                  }}
                >
                  10
                </span>
              </div>
            </div>

            <div
              style={{
                marginTop: "10px",
                fontFamily: "var(--font-display)",
                fontSize: "12.5px",
                lineHeight: 1.55,
                color: t.subtle,
              }}
            >
              Pada sebagian besar panel DNS, kolom Name cukup diisi dengan nama
              subdomain (contoh:{" "}
              <code
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.92em",
                  color: t.text,
                  background: t.surface,
                  border: `1px solid ${t.border}`,
                  borderRadius: "5px",
                  padding: "1px 5px",
                }}
              >
                tmp
              </code>
              ). Gunakan{" "}
              <code
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.92em",
                  color: t.text,
                  background: t.surface,
                  border: `1px solid ${t.border}`,
                  borderRadius: "5px",
                  padding: "1px 5px",
                }}
              >
                @
              </code>{" "}
              untuk domain utama.
            </div>
          </div>
        </section>

        {/* Cara Kerja */}
        <section style={{ marginTop: "56px" }}>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "11px",
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              color: t.muted,
              marginBottom: "14px",
            }}
          >
            Cara Kerja
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                num: "01",
                title: "Tambahkan Record MX",
                desc: `Tambahkan record MX yang mengarah ke ${mxHost} pada pengaturan DNS domain atau subdomain Anda.`,
              },
              {
                num: "02",
                title: "Verifikasi Otomatis",
                desc: "Sistem kami memeriksa DNS secara berkala via DoH. Domain akan aktif segera setelah record MX terdeteksi.",
              },
              {
                num: "03",
                title: "Tersedia untuk Publik",
                desc: "Domain yang telah aktif otomatis tersedia sebagai pilihan alamat di halaman utama TempMail.",
              },
            ].map((step) => (
              <div
                key={step.num}
                style={{
                  background: t.card,
                  border: `1px solid ${t.border}`,
                  borderRadius: "14px",
                  padding: "18px",
                }}
              >
                <div
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "12px",
                    color: t.dot,
                    marginBottom: "14px",
                  }}
                >
                  {step.num}
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: "15.5px",
                    color: t.text,
                    marginBottom: "6px",
                  }}
                >
                  {step.title}
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "13.5px",
                    lineHeight: 1.55,
                    color: t.muted,
                  }}
                >
                  {step.desc}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Panduan Pengaturan DNS */}
        <section style={{ marginTop: "56px" }}>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "11px",
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              color: t.muted,
              marginBottom: "14px",
            }}
          >
            Panduan Pengaturan DNS
          </div>

          <div
            style={{
              border: `1px solid ${t.border}`,
              borderRadius: "14px",
              overflow: "hidden",
              background: t.card,
            }}
          >
            {[
              {
                name: "Cloudflare DNS",
                desc: `Buka menu DNS > Records, pilih Add record, pilih tipe MX, isi Target ${mxHost} dan Priority 10. Record MX tidak memerlukan proxy.`,
              },
              {
                name: "cPanel / Hosting",
                desc: `Buka Zone Editor atau MX Entry, lalu tambahkan record MX dengan Priority 10 dan Destination ${mxHost}.`,
              },
              {
                name: "Registrar Lainnya",
                desc: "Masuk ke panel DNS registrar (Namecheap, Niagahoster, Domainesia, dll.), lalu tambahkan record MX sesuai tabel di atas.",
              },
            ].map((row, idx) => (
              <div
                key={row.name}
                className="flex flex-col sm:flex-row gap-2 sm:gap-4"
                style={{
                  padding: "14px 18px",
                  borderTop: idx === 0 ? "none" : `1px solid ${t.border}`,
                }}
              >
                <div
                  className="sm:w-[210px] shrink-0"
                  style={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: "14px",
                    color: t.text,
                  }}
                >
                  {row.name}
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "13.5px",
                    lineHeight: 1.55,
                    color: t.muted,
                  }}
                >
                  {row.desc}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
