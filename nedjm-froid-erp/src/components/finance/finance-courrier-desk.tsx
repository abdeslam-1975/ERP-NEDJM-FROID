"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addFinanceCourrierTag,
  archiveFinanceCourrier,
  attachFinanceCourrierSignedScan,
  deleteFinanceCourrier,
  getFinanceCourrierDesk,
  getFinanceCourrierPrintHtml,
  getFinanceCourrierScanUrl,
  saveFinanceCourrier,
  type FinanceCourrierDesk,
  type FinanceCourrierRow,
} from "@/lib/actions/finance-courrier";
import {
  COURRIER_DEFAULT_PLACE,
  COURRIER_RECIPIENT_TITLES_AR,
  COURRIER_RECIPIENT_TITLES_FR,
  defaultSalutation,
  langToDir,
  type BanqueCourrierLang,
} from "@/lib/banque/courrier";
import {
  financeCourrierCanArchive,
  financeCourrierCanDelete,
  financeCourrierLocked,
  financeCourrierStatusLabel,
  matchesFinanceCourrier,
  type FinanceCourrierDirection,
  type FinanceCourrierSource,
} from "@/lib/banque/finance-courrier";
import { uploadFinanceCourrierScan } from "@/lib/banque/finance-courrier-upload";
import "./finance-courrier.css";

function emptyForm(today: string, source: FinanceCourrierSource, lang: BanqueCourrierLang = "fr") {
  const title = lang === "ar" ? COURRIER_RECIPIENT_TITLES_AR[0] : COURRIER_RECIPIENT_TITLES_FR[0];
  return {
    lang,
    source,
    account_id: "",
    client_id: "",
    affectation: "",
    tag: "",
    doc_date: today,
    place: COURRIER_DEFAULT_PLACE,
    recipient_title: title as string,
    recipient_org: "",
    recipient_city: "",
    account_ref: "",
    salutation: defaultSalutation(lang, title),
    subject: "",
    body_text: "",
    scan_url: "",
    scan_name: "",
  };
}

export function FinanceCourrierDesk({
  initial,
  loadError,
  initialSource,
}: {
  initial: FinanceCourrierDesk | null;
  loadError?: string;
  initialSource: FinanceCourrierSource | "";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [desk, setDesk] = useState(initial);
  const [direction, setDirection] = useState<FinanceCourrierDirection>("OUT");
  const [sourceFilter, setSourceFilter] = useState<FinanceCourrierSource | "">(initialSource);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [affectation, setAffectation] = useState("");
  const [clientId, setClientId] = useState("");
  const [refNo, setRefNo] = useState("");
  const [subject, setSubject] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [editing, setEditing] = useState<FinanceCourrierRow | null>(null);
  const [form, setForm] = useState(() => emptyForm(initial?.today ?? "", initialSource || "BANQUE"));
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [signedFile, setSignedFile] = useState<File | null>(null);
  const signedTarget = useRef<FinanceCourrierRow | null>(null);
  const signedInput = useRef<HTMLInputElement | null>(null);
  const [newTag, setNewTag] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(loadError ?? null);

  useEffect(() => {
    if (!initialSource) return;
    const field = document.getElementById("fc-letter-subject");
    field?.focus();
    field?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [initialSource]);

  const tags = (desk?.tags ?? []).filter((t) => t.direction === direction);
  const rows = useMemo(() => {
    const list = desk?.rows ?? [];
    return list.filter((row) =>
      matchesFinanceCourrier(row, {
        direction,
        source: sourceFilter,
        dateFrom,
        dateTo,
        affectation,
        clientId,
        refNo,
        subject,
        tag: tagFilter,
      }),
    );
  }, [desk, direction, sourceFilter, dateFrom, dateTo, affectation, clientId, refNo, subject, tagFilter]);

  async function reload() {
    const res = await getFinanceCourrierDesk();
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDesk(res.data);
    router.refresh();
  }

  function resetForm(nextDirection = direction) {
    setEditing(null);
    setScanFile(null);
    setSignedFile(null);
    setForm(emptyForm(desk?.today ?? "", sourceFilter || "BANQUE"));
    setDirection(nextDirection);
  }

  function openEdit(row: FinanceCourrierRow) {
    setEditing(row);
    setScanFile(null);
    setSignedFile(null);
    setDirection(row.direction);
    setForm({
      lang: row.lang,
      source: row.source,
      account_id: row.account_id ?? "",
      client_id: row.client_id ?? "",
      affectation: row.affectation,
      tag: row.tag,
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

  function save(finalize: boolean) {
    if (!desk?.canWrite) {
      setError("Permission refusée.");
      return;
    }
    if (editing && financeCourrierLocked(editing.status)) {
      setError("Correspondance archivée : modification impossible.");
      return;
    }
    startTransition(async () => {
      try {
        setError(null);
        let scanUrl = form.scan_url || null;
        let scanName = form.scan_name;
        if (direction === "IN" && scanFile) {
          const uploaded = await uploadFinanceCourrierScan(scanFile);
          scanUrl = uploaded.ref;
          scanName = uploaded.name;
        }
        const result = await saveFinanceCourrier({
          id: editing?.id,
          direction,
          source: form.source,
          lang: form.lang,
          account_id: form.account_id || null,
          client_id: form.client_id || null,
          affectation: form.affectation,
          tag: form.tag,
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
          setError(result.error);
          return;
        }
        setMessage(
          direction === "OUT"
            ? finalize
              ? `Départ enregistré — ${result.data.ref_no}. Imprimez, puis déposez le PDF signé.`
              : "Brouillon de départ enregistré."
            : finalize
              ? `Arrivée enregistrée et archivée — ${result.data.ref_no}.`
              : "Brouillon d'arrivée enregistré.",
        );
        resetForm();
        await reload();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Échec enregistrement.");
      }
    });
  }

  function uploadSigned(row: FinanceCourrierRow, file: File | null) {
    if (!file) {
      setError("Choisissez le PDF ou le scan signé.");
      return;
    }
    startTransition(async () => {
      try {
        setError(null);
        const uploaded = await uploadFinanceCourrierScan(file);
        const res = await attachFinanceCourrierSignedScan({
          id: row.id,
          scan_url: uploaded.ref,
          scan_name: uploaded.name,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setMessage("PDF ou scan signé déposé.");
        setSignedFile(null);
        await reload();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Échec du dépôt.");
      }
    });
  }

  const titles = form.lang === "ar" ? COURRIER_RECIPIENT_TITLES_AR : COURRIER_RECIPIENT_TITLES_FR;
  const formDir = langToDir(form.lang);
  const locked = !!editing && financeCourrierLocked(editing.status);
  const formDisabled = pending || !desk?.canWrite || locked;

  return (
    <div className="finance-courrier" dir="ltr">
      <div className="fc-head">
        <div>
          <h1>Correspondance — Finance</h1>
          <p>Registre commun de la banque et des ventes. Archives séparées, numéros et tags propres à chaque sens.</p>
        </div>
      </div>

      {error ? <div className="fc-alert err">{error}</div> : null}
      {message ? <div className="fc-alert ok">{message}</div> : null}

      <div className="fc-tabs" role="tablist">
        <button type="button" className={direction === "OUT" ? "active" : ""} onClick={() => resetForm("OUT")}>
          Départ — archive
        </button>
        <button type="button" className={direction === "IN" ? "active" : ""} onClick={() => resetForm("IN")}>
          Arrivée — archive
        </button>
      </div>

      <div className="fc-filters">
        <label>
          Source
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as FinanceCourrierSource | "")}>
            <option value="">Toutes</option>
            <option value="BANQUE">Banque</option>
            <option value="VENTES">Ventes</option>
          </select>
        </label>
        <label>
          Du
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label>
          Au
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
        <label>
          Affectation
          <input list="fc-affectations" value={affectation} onChange={(e) => setAffectation(e.target.value)} />
          <datalist id="fc-affectations">
            {(desk?.affectations ?? []).map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label>
          Client
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Tous</option>
            {(desk?.clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          N°
          <input value={refNo} onChange={(e) => setRefNo(e.target.value)} />
        </label>
        <label>
          Objet
          <input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label>
          Tag
          <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
            <option value="">Tous</option>
            {tags.map((t) => (
              <option key={t.label} value={t.label}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="fc-layout">
        <form
          className="fc-card"
          dir={formDir}
          onSubmit={(e) => {
            e.preventDefault();
            save(true);
          }}
        >
          <h2>
            {editing
              ? locked
                ? "Consulter"
                : "Modifier"
              : direction === "OUT"
                ? "Nouveau départ"
                : "Nouvelle arrivée"}
          </h2>
          <label>
            Source
            <select
              value={form.source}
              disabled={formDisabled}
              onChange={(e) => setForm((f) => ({ ...f, source: e.target.value as FinanceCourrierSource }))}
            >
              <option value="BANQUE">Banque</option>
              <option value="VENTES">Ventes</option>
            </select>
          </label>
          <label>
            Langue
            <select
              value={form.lang}
              disabled={formDisabled}
              onChange={(e) => {
                const lang = e.target.value === "ar" ? "ar" : "fr";
                const title = lang === "ar" ? COURRIER_RECIPIENT_TITLES_AR[0] : COURRIER_RECIPIENT_TITLES_FR[0];
                setForm((f) => ({ ...f, lang, recipient_title: title, salutation: defaultSalutation(lang, title) }));
              }}
            >
              <option value="fr">Français</option>
              <option value="ar">Arabe</option>
            </select>
          </label>
          <label>
            Date
            <input
              type="date"
              value={form.doc_date}
              disabled={formDisabled}
              onChange={(e) => setForm((f) => ({ ...f, doc_date: e.target.value }))}
            />
          </label>
          {form.source === "BANQUE" ? (
            <label>
              Banque *
              <select
                value={form.account_id}
                disabled={formDisabled}
                onChange={(e) => {
                  const accountId = e.target.value;
                  const acc = desk?.accounts.find((a) => a.id === accountId);
                  setForm((f) => ({
                    ...f,
                    account_id: accountId,
                    recipient_org: f.recipient_org.trim() || (acc?.bank_name ? `La Banque ${acc.bank_name}` : acc?.name ?? ""),
                    account_ref: f.account_ref.trim() || acc?.account_number || "",
                  }));
                }}
              >
                <option value="">—</option>
                {(desk?.accounts ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            Client {form.source === "VENTES" ? "*" : ""}
            <select
              value={form.client_id}
              disabled={formDisabled}
              onChange={(e) => {
                const id = e.target.value;
                const client = desk?.clients.find((c) => c.id === id);
                setForm((f) => ({
                  ...f,
                  client_id: id,
                  recipient_org: f.source === "VENTES" && !f.recipient_org.trim() ? client?.name ?? "" : f.recipient_org,
                }));
              }}
            >
              <option value="">—</option>
              {(desk?.clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Affectation
            <input
              list="fc-affectations-form"
              value={form.affectation}
              disabled={formDisabled}
              onChange={(e) => setForm((f) => ({ ...f, affectation: e.target.value }))}
            />
            <datalist id="fc-affectations-form">
              {(desk?.affectations ?? []).map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </label>
          <label>
            Tag {direction === "OUT" ? "départ" : "arrivée"}
            <select
              value={form.tag}
              disabled={formDisabled}
              onChange={(e) => setForm((f) => ({ ...f, tag: e.target.value }))}
            >
              <option value="">—</option>
              {tags.map((t) => (
                <option key={t.label} value={t.label}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <div className="fc-tag-add">
            <input
              value={newTag}
              placeholder={direction === "OUT" ? "Nouveau tag départ" : "Nouveau tag arrivée"}
              disabled={formDisabled}
              onChange={(e) => setNewTag(e.target.value)}
            />
            <button
              type="button"
              className="fc-btn-tag"
              disabled={formDisabled || !newTag.trim()}
              onClick={() =>
                startTransition(async () => {
                  const res = await addFinanceCourrierTag({ direction, label: newTag });
                  if (!res.ok) {
                    setError(res.error);
                    return;
                  }
                  setForm((f) => ({ ...f, tag: newTag.trim() }));
                  setNewTag("");
                  await reload();
                })
              }
            >
              Ajouter le tag
            </button>
          </div>
          <label>
            Objet *
            <input
              id="fc-letter-subject"
              value={form.subject}
              disabled={formDisabled}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
            />
          </label>
          {direction === "OUT" ? (
            <>
              <label>
                Lieu *
                <input
                  value={form.place}
                  disabled={formDisabled}
                  onChange={(e) => setForm((f) => ({ ...f, place: e.target.value }))}
                />
              </label>
              <label>
                Destinataire *
                <select
                  value={form.recipient_title}
                  disabled={formDisabled}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      recipient_title: e.target.value,
                      salutation: defaultSalutation(f.lang, e.target.value),
                    }))
                  }
                >
                  {titles.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Organisme *
                <input
                  value={form.recipient_org}
                  disabled={formDisabled}
                  onChange={(e) => setForm((f) => ({ ...f, recipient_org: e.target.value }))}
                />
              </label>
              <label>
                Ville *
                <input
                  value={form.recipient_city}
                  disabled={formDisabled}
                  onChange={(e) => setForm((f) => ({ ...f, recipient_city: e.target.value }))}
                />
              </label>
              <label>
                Référence {form.source === "BANQUE" ? "*" : ""}
                <input
                  value={form.account_ref}
                  disabled={formDisabled}
                  onChange={(e) => setForm((f) => ({ ...f, account_ref: e.target.value }))}
                />
              </label>
              <label>
                Formule
                <input
                  value={form.salutation}
                  disabled={formDisabled}
                  onChange={(e) => setForm((f) => ({ ...f, salutation: e.target.value }))}
                />
              </label>
              <label>
                Texte *
                <textarea
                  rows={8}
                  value={form.body_text}
                  disabled={formDisabled}
                  onChange={(e) => setForm((f) => ({ ...f, body_text: e.target.value }))}
                />
              </label>
              <p className="fc-help">Après l’impression et la signature manuscrite, déposez le PDF ou le scan signé sur la ligne du départ.</p>
              {editing?.ref_no ? <p className="fc-help">N° {editing.ref_no}</p> : null}
              {editing?.direction === "OUT" && editing.ref_no && desk?.canWrite && !locked ? (
                <label>
                  PDF ou scan signé
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    disabled={pending}
                    onChange={(e) => setSignedFile(e.target.files?.[0] ?? null)}
                  />
                  <button type="button" className="fc-btn-save" disabled={pending} onClick={() => uploadSigned(editing, signedFile)}>
                    Déposer le PDF ou le scan signé
                  </button>
                </label>
              ) : null}
            </>
          ) : (
            <>
              <label>
                Note
                <textarea
                  rows={4}
                  value={form.body_text}
                  disabled={formDisabled}
                  onChange={(e) => setForm((f) => ({ ...f, body_text: e.target.value }))}
                />
              </label>
              <label>
                Scan PDF / image *
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  disabled={formDisabled}
                  onChange={(e) => setScanFile(e.target.files?.[0] ?? null)}
                />
              </label>
              {scanFile || form.scan_name ? <p className="fc-help">{scanFile?.name || form.scan_name}</p> : null}
            </>
          )}
          <div className="fc-actions">
            <button type="button" className="fc-btn-light" disabled={pending} onClick={() => resetForm()}>
              Nouveau
            </button>
            <button type="button" className="fc-btn-navy" disabled={formDisabled} onClick={() => save(false)}>
              Brouillon
            </button>
            <button type="submit" className="primary" disabled={formDisabled}>
              {direction === "OUT" ? "Enregistrer et numéroter" : "Enregistrer l'arrivée"}
            </button>
          </div>
        </form>

        <div className="fc-card fc-list">
          <h2>
            Correspondance — {direction === "OUT" ? "archive départ" : "archive arrivée"} ({rows.length})
          </h2>
          <input
            ref={signedInput}
            className="fc-hidden-file"
            type="file"
            accept="application/pdf,image/*"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              const row = signedTarget.current;
              e.target.value = "";
              if (row) uploadSigned(row, file);
            }}
          />
          <div className="fc-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>N°</th>
                  <th>Source</th>
                  <th>Objet</th>
                  <th>Client</th>
                  <th>Affectation</th>
                  <th>Tag</th>
                  <th>État</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={9}>Aucune correspondance.</td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.doc_date}</td>
                      <td>{row.ref_no || "—"}</td>
                      <td>{row.source === "VENTES" ? "Ventes" : "Banque"}</td>
                      <td dir={langToDir(row.lang)}>{row.subject}</td>
                      <td>{row.client_name || "—"}</td>
                      <td>{row.affectation || "—"}</td>
                      <td>{row.tag || "—"}</td>
                      <td>{financeCourrierStatusLabel(row.status, row.direction, !!row.scan_url)}</td>
                      <td className="fc-row-actions">
                        <button type="button" className="fc-btn-open" disabled={pending} onClick={() => openEdit(row)}>
                          {financeCourrierLocked(row.status) ? "Consulter" : "Ouvrir"}
                        </button>
                        {desk?.canWrite && row.direction === "OUT" && row.ref_no && !financeCourrierLocked(row.status) ? (
                          <button
                            type="button"
                            className="fc-btn-save"
                            disabled={pending}
                            onClick={() => {
                              signedTarget.current = row;
                              signedInput.current?.click();
                            }}
                          >
                            PDF ou scan signé
                          </button>
                        ) : null}
                        {row.direction === "OUT" && row.ref_no ? (
                          <button
                            type="button"
                            className="fc-btn-print"
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                const res = await getFinanceCourrierPrintHtml(row.id);
                                if (!res.ok) {
                                  setError(res.error);
                                  return;
                                }
                                const popup = window.open("", "_blank");
                                if (!popup) {
                                  setError("Autorisez les pop-ups pour imprimer.");
                                  return;
                                }
                                popup.document.write(res.data.html);
                                popup.document.close();
                                popup.focus();
                                setTimeout(() => popup.print(), 400);
                              })
                            }
                          >
                            Imprimer
                          </button>
                        ) : null}
                        {row.scan_url ? (
                          <button
                            type="button"
                            className="fc-btn-scan"
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                const res = await getFinanceCourrierScanUrl(row.id);
                                if (!res.ok) {
                                  setError(res.error);
                                  return;
                                }
                                window.open(res.data.url, "_blank", "noopener,noreferrer");
                              })
                            }
                          >
                            {row.direction === "OUT" ? "Voir" : "Scan"}
                          </button>
                        ) : null}
                        {desk?.canWrite && financeCourrierCanArchive(row) ? (
                          <button
                            type="button"
                            className="fc-btn-archive"
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                const res = await archiveFinanceCourrier(row.id);
                                if (!res.ok) {
                                  setError(res.error);
                                  return;
                                }
                                setMessage("Archivé.");
                                await reload();
                              })
                            }
                          >
                            Archiver
                          </button>
                        ) : null}
                        {desk && financeCourrierCanDelete(row, desk) ? (
                          <button
                            type="button"
                            className="fc-btn-delete"
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                if (!window.confirm("Supprimer cette correspondance ?")) return;
                                const res = await deleteFinanceCourrier(row.id);
                                if (!res.ok) {
                                  setError(res.error);
                                  return;
                                }
                                if (editing?.id === row.id) resetForm();
                                await reload();
                              })
                            }
                          >
                            Supprimer
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
