"use client";

import { useEffect, useState, useTransition } from "react";
import {
  deleteBanqueCourrier,
  getBanqueCourrierPrintHtml,
  getBanqueCourrierScanUrl,
  listBanqueCourriers,
  saveBanqueCourrier,
} from "@/lib/actions/banque-courrier";
import {
  detectTextDir,
  type BanqueCourrier,
  type BanqueCourrierDirection,
} from "@/lib/banque/courrier";
import { uploadBanqueCourrierScan } from "@/lib/banque/courrier-upload";

type AccountOpt = { id: string; name: string };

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
  const [form, setForm] = useState({
    account_id: "",
    doc_date: today,
    subject: "",
    body_text: "",
    scan_url: "" as string,
    scan_name: "",
  });
  const [scanFile, setScanFile] = useState<File | null>(null);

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
    setForm({
      account_id: "",
      doc_date: today,
      subject: "",
      body_text: "",
      scan_url: "",
      scan_name: "",
    });
  }

  function openNew() {
    resetForm();
  }

  function openEdit(row: BanqueCourrier) {
    setEditing(row);
    setScanFile(null);
    setForm({
      account_id: row.account_id ?? "",
      doc_date: row.doc_date,
      subject: row.subject,
      body_text: row.body_text,
      scan_url: row.scan_url ?? "",
      scan_name: row.scan_name,
    });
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
          account_id: form.account_id || null,
          doc_date: form.doc_date,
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
              ? `Courrier sortant enregistré — N° ${result.data.ref_no}`
              : "Brouillon sortant enregistré."
            : finalize
              ? "Courrier reçu archivé."
              : "Brouillon reçu enregistré.",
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
    if (!window.confirm("Supprimer ce courrier ?")) return;
    startTransition(async () => {
      const res = await deleteBanqueCourrier(row.id);
      if (!res.ok) {
        onNotify(null, res.error);
        return;
      }
      onNotify("Courrier supprimé.", null);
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

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="modal courrier-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Courrier banque"
      >
        <div className="modal-head navy">
          <span>COURRIER BANQUE — Sortant / Entrant</span>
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
            Sortant (صادر)
          </button>
          <button
            type="button"
            className={`admin-tab${tab === "IN" ? " active" : ""}`}
            onClick={() => {
              setTab("IN");
              resetForm();
            }}
          >
            Entrant (وارد)
          </button>
        </div>
        <div className="modal-body courrier-body">
          <div className="courrier-layout">
            <div className="courrier-form admin-card" style={{ textAlign: "left" }}>
              <h6 style={{ textAlign: "left", marginTop: 0 }}>
                {editing ? "Modifier" : tab === "OUT" ? "Nouveau sortant" : "Nouveau reçu (scan)"}
              </h6>
              {tab === "OUT" ? (
                <p className="courrier-help">
                  Écrivez seulement le texte. Le N° de sortant est attribué automatiquement à
                  l&apos;envoi. Tables : une ligne par rangée, cellules séparées par{" "}
                  <code>|</code>.
                </p>
              ) : (
                <p className="courrier-help">
                  Archivez le courrier reçu : date, objet, banque, et scan (PDF/image).
                </p>
              )}
              <label className="form-label">Date</label>
              <input
                type="date"
                value={form.doc_date}
                disabled={pending || !canWrite}
                onChange={(e) => setForm((f) => ({ ...f, doc_date: e.target.value }))}
              />
              <label className="form-label">Banque (optionnel)</label>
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
              <label className="form-label">Objet *</label>
              <input
                value={form.subject}
                disabled={pending || !canWrite}
                placeholder="Objet / الموضوع"
                dir={detectTextDir(form.subject)}
                style={{ textAlign: detectTextDir(form.subject) === "rtl" ? "right" : "left" }}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              />
              {tab === "OUT" ? (
                <>
                  <label className="form-label">Texte (écriture seule)</label>
                  <textarea
                    value={form.body_text}
                    disabled={pending || !canWrite}
                    rows={12}
                    dir={detectTextDir(form.body_text)}
                    style={{
                      width: "100%",
                      marginBottom: 10,
                      fontFamily: "inherit",
                      textAlign: detectTextDir(form.body_text) === "rtl" ? "right" : "left",
                    }}
                    placeholder={
                      "Madame, Monsieur,  —  السيد المدير،\n\n...\n\nCol A | Col B\n1 000,00 | 2"
                    }
                    onChange={(e) => setForm((f) => ({ ...f, body_text: e.target.value }))}
                  />
                  {editing?.ref_no ? (
                    <div className="courrier-ref">
                      N° sortant : <strong>{editing.ref_no}</strong>
                    </div>
                  ) : (
                    <div className="courrier-ref muted">N° sortant : attribué à l&apos;envoi</div>
                  )}
                </>
              ) : (
                <>
                  <label className="form-label">Note (optionnel)</label>
                  <textarea
                    value={form.body_text}
                    disabled={pending || !canWrite}
                    rows={4}
                    dir={detectTextDir(form.body_text)}
                    style={{
                      width: "100%",
                      marginBottom: 10,
                      textAlign: detectTextDir(form.body_text) === "rtl" ? "right" : "left",
                    }}
                    onChange={(e) => setForm((f) => ({ ...f, body_text: e.target.value }))}
                  />
                  <label className="form-label">Scan PDF / image *</label>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    disabled={pending || !canWrite}
                    onChange={(e) => setScanFile(e.target.files?.[0] ?? null)}
                  />
                  {(scanFile || form.scan_name) && (
                    <div className="courrier-ref muted" style={{ marginTop: 6 }}>
                      Fichier : {scanFile?.name || form.scan_name}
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
                  Nouveau
                </button>
                <button
                  type="button"
                  className="btn-light"
                  disabled={pending || !canWrite}
                  onClick={() => save(false)}
                >
                  Brouillon
                </button>
                <button
                  type="button"
                  className="btn-add-aff"
                  style={{ width: "auto" }}
                  disabled={pending || !canWrite}
                  onClick={() => save(true)}
                >
                  {tab === "OUT" ? "Envoyer + N°" : "Archiver"}
                </button>
              </div>
            </div>

            <div className="courrier-list admin-card" style={{ padding: 0, overflow: "hidden" }}>
              <div className="courrier-list-head">
                {tab === "OUT" ? "Courriers sortants" : "Courriers reçus"} ({rows.length})
              </div>
              {loading ? (
                <div style={{ padding: 16, color: "#94a3b8" }}>Chargement...</div>
              ) : rows.length === 0 ? (
                <div style={{ padding: 16, color: "#94a3b8" }}>Aucun courrier</div>
              ) : (
                <div className="courrier-list-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>{tab === "OUT" ? "N°" : "Scan"}</th>
                        <th>Objet</th>
                        <th>Banque</th>
                        <th>Statut</th>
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
                          <td style={{ textAlign: "left" }}>{r.subject}</td>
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
