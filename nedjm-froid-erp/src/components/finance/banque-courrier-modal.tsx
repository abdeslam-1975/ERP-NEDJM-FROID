"use client";

import { useEffect, useState, useTransition, type KeyboardEvent } from "react";
import {
  deleteBanqueCourrier,
  getBanqueCourrierPrintHtml,
  getBanqueCourrierScanUrl,
  listBanqueCourriers,
  saveBanqueCourrier,
} from "@/lib/actions/banque-courrier";
import {
  COURRIER_DEFAULT_PLACE,
  COURRIER_RECIPIENT_TITLES_AR,
  COURRIER_RECIPIENT_TITLES_FR,
  courrierUiLabels,
  defaultSalutation,
  langToDir,
  type BanqueCourrier,
  type BanqueCourrierDirection,
  type BanqueCourrierLang,
} from "@/lib/banque/courrier";
import { uploadBanqueCourrierScan } from "@/lib/banque/courrier-upload";

type AccountOpt = {
  id: string;
  name: string;
  bank_name?: string | null;
  account_number?: string | null;
};

function emptyForm(today: string, lang: BanqueCourrierLang = "fr") {
  const title: string =
    lang === "ar" ? COURRIER_RECIPIENT_TITLES_AR[0] : COURRIER_RECIPIENT_TITLES_FR[0];
  return {
    lang,
    account_id: "",
    doc_date: today,
    place: COURRIER_DEFAULT_PLACE,
    recipient_title: title,
    recipient_org: "",
    recipient_city: "",
    account_ref: "",
    salutation: defaultSalutation(lang, title),
    subject: "",
    body_text: "",
    scan_url: "" as string,
    scan_name: "",
  };
}

export function BanqueCourrierModal({
  today,
  accounts,
  canWrite,
  onClose,
  onNotify,
}: {
  today: string;
  accounts: AccountOpt[];
  canWrite: boolean;
  onClose: () => void;
  onNotify: (ok: string | null, err: string | null) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<BanqueCourrierDirection>("OUT");
  const [rows, setRows] = useState<BanqueCourrier[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<BanqueCourrier | null>(null);
  const [form, setForm] = useState(() => emptyForm(today));
  const [scanFile, setScanFile] = useState<File | null>(null);
  const ui = courrierUiLabels(form.lang);
  const formDir = langToDir(form.lang);
  const formAlign = form.lang === "ar" ? "right" : "left";
  const titleOptions =
    form.lang === "ar" ? COURRIER_RECIPIENT_TITLES_AR : COURRIER_RECIPIENT_TITLES_FR;

  function reload(direction = tab) {
    setLoading(true);
    void listBanqueCourriers(direction).then((res) => {
      setLoading(false);
      if (!res.ok) {
        onNotify(null, res.error);
        setRows([]);
        return;
      }
      setRows(res.data.rows);
    });
  }

  useEffect(() => {
    reload(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on tab only
  }, [tab]);

  function resetForm() {
    setEditing(null);
    setScanFile(null);
    setForm(emptyForm(today, "fr"));
  }

  function openNew() {
    resetForm();
  }

  function openEdit(row: BanqueCourrier) {
    setEditing(row);
    setScanFile(null);
    setForm({
      lang: row.lang,
      account_id: row.account_id ?? "",
      doc_date: row.doc_date,
      place: row.place || COURRIER_DEFAULT_PLACE,
      recipient_title: row.recipient_title,
      recipient_org: row.recipient_org,
      recipient_city: row.recipient_city,
      account_ref: row.account_ref,
      salutation: row.salutation || defaultSalutation(row.lang, row.recipient_title),
      subject: row.subject,
      body_text: row.body_text,
      scan_url: row.scan_url ?? "",
      scan_name: row.scan_name,
    });
  }

  function applyAccount(accountId: string) {
    const acc = accounts.find((a) => a.id === accountId);
    setForm((f) => ({
      ...f,
      account_id: accountId,
      recipient_org:
        f.recipient_org.trim() ||
        (acc?.bank_name ? `La Banque ${acc.bank_name}` : acc?.name ?? ""),
      account_ref: f.account_ref.trim() || acc?.account_number || "",
    }));
  }

  function setLang(lang: BanqueCourrierLang) {
    const titles = lang === "ar" ? COURRIER_RECIPIENT_TITLES_AR : COURRIER_RECIPIENT_TITLES_FR;
    const title = titles[0];
    setForm((f) => ({
      ...f,
      lang,
      recipient_title: title,
      salutation: defaultSalutation(lang, title),
    }));
  }

  function save(finalize: boolean) {
    if (!canWrite) {
      onNotify(null, "Permission refusée.");
      return;
    }
    startTransition(async () => {
      try {
        let scanUrl = form.scan_url || null;
        let scanName = form.scan_name;
        if (tab === "IN" && scanFile) {
          const uploaded = await uploadBanqueCourrierScan(scanFile);
          scanUrl = uploaded.ref;
          scanName = uploaded.name;
        }
        const result = await saveBanqueCourrier({
          id: editing?.id,
          direction: tab,
          lang: form.lang,
          account_id: form.account_id || null,
          doc_date: form.doc_date,
          place: form.place,
          recipient_title: form.recipient_title,
          recipient_org: form.recipient_org,
          recipient_city: form.recipient_city,
          account_ref: form.account_ref,
          salutation: form.salutation,
          subject: form.subject,
          body_text: form.body_text,
          scan_url: scanUrl,
          scan_name: scanName,
          finalize,
        });
        if (!result.ok) {
          onNotify(null, result.error);
          return;
        }
        onNotify(
          tab === "OUT"
            ? finalize
              ? form.lang === "ar"
                ? `تم تسجيل الصادر — رقم ${result.data.ref_no}`
                : `Correspondance départ enregistrée — ${result.data.ref_no}`
              : form.lang === "ar"
                ? "تم حفظ المسودة الصادرة."
                : "Brouillon départ enregistré."
            : finalize
              ? form.lang === "ar"
                ? "تم أرشفة الوارد."
                : "Correspondance arrivée archivée."
              : form.lang === "ar"
                ? "تم حفظ مسودة الوارد."
                : "Brouillon arrivée enregistré.",
          null,
        );
        resetForm();
        reload(tab);
      } catch (e) {
        onNotify(null, e instanceof Error ? e.message : "Échec enregistrement.");
      }
    });
  }

  function remove(row: BanqueCourrier) {
    if (!window.confirm(form.lang === "ar" ? "حذف هذه المراسلة ؟" : "Supprimer cette correspondance ?")) {
      return;
    }
    startTransition(async () => {
      const res = await deleteBanqueCourrier(row.id);
      if (!res.ok) {
        onNotify(null, res.error);
        return;
      }
      onNotify(form.lang === "ar" ? "تم الحذف." : "Correspondance supprimée.", null);
      if (editing?.id === row.id) resetForm();
      reload(tab);
    });
  }

  function printOut(row: BanqueCourrier) {
    startTransition(async () => {
      const res = await getBanqueCourrierPrintHtml(row.id);
      if (!res.ok) {
        onNotify(null, res.error);
        return;
      }
      const popup = window.open("", "_blank");
      if (!popup) {
        onNotify(null, "Autorisez les pop-ups pour imprimer.");
        return;
      }
      popup.document.write(res.data.html);
      popup.document.close();
      popup.focus();
      setTimeout(() => popup.print(), 400);
    });
  }

  function openScan(row: BanqueCourrier) {
    startTransition(async () => {
      const res = await getBanqueCourrierScanUrl(row.id);
      if (!res.ok) {
        onNotify(null, res.error);
        return;
      }
      window.open(res.data.url, "_blank", "noopener,noreferrer");
    });
  }

  /** Entrée = nouveau paragraphe (ligne vide). Maj+Entrée = simple retour à la ligne. */
  function onBodyKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.shiftKey) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = `${form.body_text.slice(0, start)}\n\n${form.body_text.slice(end)}`;
    setForm((f) => ({ ...f, body_text: next }));
    requestAnimationFrame(() => {
      const pos = start + 2;
      el.selectionStart = pos;
      el.selectionEnd = pos;
    });
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="modal courrier-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Correspondance arrivée départ"
      >
        <div className="modal-head courrier">
          <span>CORRESPONDANCE ARRIVÉE / DÉPART</span>
          <button type="button" className="modal-close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="admin-tabs" style={{ paddingTop: 8 }}>
          <button
            type="button"
            className={`admin-tab${tab === "OUT" ? " active" : ""}`}
            onClick={() => {
              setTab("OUT");
              resetForm();
            }}
          >
            Départ (صادر)
          </button>
          <button
            type="button"
            className={`admin-tab${tab === "IN" ? " active" : ""}`}
            onClick={() => {
              setTab("IN");
              resetForm();
            }}
          >
            Arrivée (وارد)
          </button>
        </div>
        <div className="modal-body courrier-body">
          <div className="courrier-layout">
            <div
              className="courrier-form admin-card"
              dir={formDir}
              style={{ textAlign: formAlign }}
            >
              <h6 style={{ textAlign: formAlign, marginTop: 0 }}>
                {editing
                  ? ui.formEdit
                  : tab === "OUT"
                    ? ui.formNewOut
                    : ui.formNewIn}
              </h6>

              <label className="form-label">{ui.language} *</label>
              <div className="courrier-lang-toggle" role="group" aria-label={ui.language}>
                <button
                  type="button"
                  className={`courrier-lang-btn${form.lang === "ar" ? " active" : ""}`}
                  disabled={pending || !canWrite}
                  onClick={() => setLang("ar")}
                >
                  {ui.arabic}
                </button>
                <button
                  type="button"
                  className={`courrier-lang-btn${form.lang === "fr" ? " active" : ""}`}
                  disabled={pending || !canWrite}
                  onClick={() => setLang("fr")}
                >
                  {ui.french}
                </button>
              </div>

              <p className="courrier-help">{tab === "OUT" ? ui.helpOut : ui.helpIn}</p>

              <label className="form-label">{ui.date}</label>
              <input
                type="date"
                value={form.doc_date}
                disabled={pending || !canWrite}
                onChange={(e) => setForm((f) => ({ ...f, doc_date: e.target.value }))}
              />

              {tab === "OUT" ? (
                <>
                  <label className="form-label">{ui.placeRequired}</label>
                  <input
                    value={form.place}
                    disabled={pending || !canWrite}
                    onChange={(e) => setForm((f) => ({ ...f, place: e.target.value }))}
                  />

                  <label className="form-label">{ui.bankRequired}</label>
                  <select
                    value={form.account_id}
                    disabled={pending || !canWrite}
                    style={{ width: "100%", marginBottom: 10 }}
                    onChange={(e) => applyAccount(e.target.value)}
                  >
                    <option value="">—</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>

                  <label className="form-label">{ui.recipientTitleRequired}</label>
                  <select
                    value={form.recipient_title}
                    disabled={pending || !canWrite}
                    style={{ width: "100%", marginBottom: 10 }}
                    onChange={(e) => {
                      const title = e.target.value;
                      setForm((f) => ({
                        ...f,
                        recipient_title: title,
                        salutation: defaultSalutation(f.lang, title),
                      }));
                    }}
                  >
                    {titleOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>

                  <label className="form-label">{ui.recipientOrgRequired}</label>
                  <input
                    value={form.recipient_org}
                    disabled={pending || !canWrite}
                    placeholder={form.lang === "ar" ? "بنك البركة" : "La Banque El Baraka"}
                    onChange={(e) => setForm((f) => ({ ...f, recipient_org: e.target.value }))}
                  />

                  <label className="form-label">{ui.recipientCityRequired}</label>
                  <input
                    value={form.recipient_city}
                    disabled={pending || !canWrite}
                    placeholder={form.lang === "ar" ? "سطيف" : "Sétif"}
                    onChange={(e) => setForm((f) => ({ ...f, recipient_city: e.target.value }))}
                  />

                  <label className="form-label">{ui.accountRefRequired}</label>
                  <input
                    value={form.account_ref}
                    disabled={pending || !canWrite}
                    placeholder="00600401303024158441"
                    onChange={(e) => setForm((f) => ({ ...f, account_ref: e.target.value }))}
                  />

                  <label className="form-label">{ui.subjectRequired}</label>
                  <input
                    value={form.subject}
                    disabled={pending || !canWrite}
                    placeholder={form.lang === "ar" ? "الموضوع" : "Objet"}
                    dir={formDir}
                    style={{ textAlign: formAlign }}
                    onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  />

                  <label className="form-label">{ui.salutation}</label>
                  <input
                    value={form.salutation}
                    disabled={pending || !canWrite}
                    onChange={(e) => setForm((f) => ({ ...f, salutation: e.target.value }))}
                  />

                  <label className="form-label">{ui.bodyOut}</label>
                  <textarea
                    className="courrier-body-editor"
                    value={form.body_text}
                    disabled={pending || !canWrite}
                    rows={10}
                    dir={formDir}
                    style={{
                      width: "100%",
                      marginBottom: 10,
                      textAlign: formAlign,
                    }}
                    placeholder={
                      form.lang === "ar"
                        ? "تحية طيبة وبعد،\n    نرجو من سيادتكم..."
                        : "Par la présente, nous vous prions...\n    Le montant est de..."
                    }
                    onKeyDown={onBodyKeyDown}
                    onChange={(e) => setForm((f) => ({ ...f, body_text: e.target.value }))}
                  />
                  {editing?.ref_no ? (
                    <div className="courrier-ref">
                      {ui.envoiLabel} : <strong>{editing.ref_no}</strong>
                    </div>
                  ) : (
                    <div className="courrier-ref muted">{ui.refPending}</div>
                  )}
                </>
              ) : (
                <>
                  <label className="form-label">{ui.bankRequired.replace(" *", " (optionnel)")}</label>
                  <select
                    value={form.account_id}
                    disabled={pending || !canWrite}
                    style={{ width: "100%", marginBottom: 10 }}
                    onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value }))}
                  >
                    <option value="">—</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <label className="form-label">{ui.subjectRequired}</label>
                  <input
                    value={form.subject}
                    disabled={pending || !canWrite}
                    placeholder={form.lang === "ar" ? "الموضوع" : "Objet"}
                    dir={formDir}
                    style={{ textAlign: formAlign }}
                    onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  />
                  <label className="form-label">{ui.noteOptional}</label>
                  <textarea
                    value={form.body_text}
                    disabled={pending || !canWrite}
                    rows={4}
                    dir={formDir}
                    style={{
                      width: "100%",
                      marginBottom: 10,
                      textAlign: formAlign,
                    }}
                    onChange={(e) => setForm((f) => ({ ...f, body_text: e.target.value }))}
                  />
                  <label className="form-label">{ui.scanRequired}</label>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    disabled={pending || !canWrite}
                    onChange={(e) => setScanFile(e.target.files?.[0] ?? null)}
                  />
                  {(scanFile || form.scan_name) && (
                    <div className="courrier-ref muted" style={{ marginTop: 6 }}>
                      {scanFile?.name || form.scan_name}
                    </div>
                  )}
                </>
              )}
              <div className="courrier-form-actions">
                <button
                  type="button"
                  className="btn-light"
                  disabled={pending}
                  onClick={openNew}
                >
                  {ui.btnNew}
                </button>
                <button
                  type="button"
                  className="btn-light"
                  disabled={pending || !canWrite}
                  onClick={() => save(false)}
                >
                  {ui.btnDraft}
                </button>
                <button
                  type="button"
                  className="btn-courrier-primary"
                  disabled={pending || !canWrite}
                  onClick={() => save(true)}
                >
                  {tab === "OUT" ? ui.btnSend : ui.btnArchive}
                </button>
              </div>
            </div>

            <div className="courrier-list admin-card" style={{ padding: 0, overflow: "hidden" }}>
              <div className="courrier-list-head">
                {tab === "OUT" ? ui.listOut : ui.listIn} ({rows.length})
              </div>
              {loading ? (
                <div style={{ padding: 16, color: "#94a3b8" }}>{ui.loading}</div>
              ) : rows.length === 0 ? (
                <div style={{ padding: 16, color: "#94a3b8" }}>{ui.emptyList}</div>
              ) : (
                <div className="courrier-list-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>{ui.colDate}</th>
                        <th>{tab === "OUT" ? ui.colRef : ui.colScan}</th>
                        <th>{ui.colSubject}</th>
                        <th>{ui.colBank}</th>
                        <th>{ui.colStatus}</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td>{r.doc_date}</td>
                          <td>
                            {tab === "OUT" ? (
                              r.ref_no || "—"
                            ) : r.scan_url ? (
                              <button
                                type="button"
                                className="btn-light"
                                disabled={pending}
                                onClick={() => openScan(r)}
                              >
                                Voir
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td
                            dir={langToDir(r.lang)}
                            style={{ textAlign: r.lang === "ar" ? "right" : "left" }}
                          >
                            <span className="courrier-lang-badge">{r.lang.toUpperCase()}</span>{" "}
                            {r.subject}
                          </td>
                          <td>{r.account_name || "—"}</td>
                          <td>{r.status}</td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button
                              type="button"
                              className="btn-light"
                              disabled={pending}
                              onClick={() => openEdit(r)}
                            >
                              ✎
                            </button>{" "}
                            {tab === "OUT" && r.ref_no ? (
                              <button
                                type="button"
                                className="btn-light"
                                disabled={pending}
                                title="Imprimer sur papier à en-tête"
                                onClick={() => printOut(r)}
                              >
                                🖨
                              </button>
                            ) : null}{" "}
                            {canWrite ? (
                              <button
                                type="button"
                                className="btn-light"
                                disabled={pending}
                                onClick={() => remove(r)}
                              >
                                🗑
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn-light" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
