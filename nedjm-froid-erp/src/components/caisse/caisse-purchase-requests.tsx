"use client";

import { useEffect, useState } from "react";
import {
  decideCaissePurchaseRequest,
  getCaissePurchaseBoard,
  retryCaissePurchaseRequestNotify,
  saveCaissePurchaseRequest,
  setCaissePurchaseThreshold,
  submitCaissePurchaseRequest,
  type PurchaseRequestBoard,
  type PurchaseRequestLine,
  type PurchaseRequestRow,
} from "@/lib/actions/caisse-purchase-requests";
import { purchaseRequestStatusLabel } from "@/lib/caisse/purchase-request";
import { formatDa } from "@/lib/caisse/soldes";

type DraftLine = { designation: string; itemVal: string; unit: string; qty: string; unitPrice: string };

function emptyLine(unit: string): DraftLine {
  return { designation: "", itemVal: "", unit, qty: "1", unitPrice: "" };
}

export function CaissePurchaseRequests({
  onClose,
  onNotify,
}: {
  onClose: () => void;
  onNotify: (title: string, text: string) => void;
}) {
  const [board, setBoard] = useState<PurchaseRequestBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState("");
  const [buyer, setBuyer] = useState("");
  const [affectation, setAffectation] = useState("");
  const [matricule, setMatricule] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([emptyLine("U")]);
  const [threshold, setThreshold] = useState("5000");
  const [rejectId, setRejectId] = useState("");
  const [rejectReason, setRejectReason] = useState("");

  async function reload() {
    const result = await getCaissePurchaseBoard();
    if (!result.ok) {
      onNotify("Demandes", result.error);
      return;
    }
    setBoard(result.data);
    setThreshold(String(result.data.threshold));
    setBuyer((current) => current || result.data.userName);
    setLines((current) => (current.length ? current : [emptyLine(result.data.units[0] || "U")]));
  }

  useEffect(() => {
    let cancelled = false;
    void getCaissePurchaseBoard().then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        onNotify("Demandes", result.error);
        return;
      }
      setBoard(result.data);
      setThreshold(String(result.data.threshold));
      setBuyer(result.data.userName);
      setLines([emptyLine(result.data.units[0] || "U")]);
    });
    return () => {
      cancelled = true;
    };
  }, [onNotify]);

  function startNew() {
    if (!board) return;
    setEditId("");
    setBuyer(board.userName);
    setAffectation("");
    setMatricule("");
    setReason("");
    setLines([emptyLine(board.units[0] || "U")]);
  }

  function startEdit(row: PurchaseRequestRow) {
    setEditId(row.id);
    setBuyer(row.buyer);
    setAffectation(row.affectation);
    setMatricule(row.matricule);
    setReason(row.reason);
    setLines(
      row.lines.map((line) => ({
        designation: line.designation,
        itemVal: line.itemVal,
        unit: line.unit,
        qty: String(line.qty),
        unitPrice: String(line.unitPrice),
      })),
    );
  }

  function parsedLines(): PurchaseRequestLine[] | null {
    const parsed: PurchaseRequestLine[] = [];
    for (const line of lines) {
      if (!line.designation && !line.qty && !line.unitPrice) continue;
      const qty = Number(line.qty);
      const unitPrice = Number(line.unitPrice);
      if (!line.designation.trim() || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        onNotify("Demande", "Complétez désignation, quantité et prix.");
        return null;
      }
      parsed.push({
        designation: line.designation.trim(),
        itemVal: line.itemVal.trim(),
        unit: line.unit || "U",
        qty,
        unitPrice,
      });
    }
    if (!parsed.length) {
      onNotify("Demande", "Ajoutez au moins un article.");
      return null;
    }
    return parsed;
  }

  async function saveAndSend() {
    if (!board?.ready) return onNotify("Demandes", "Exécutez d'abord le SQL des demandes d'achat sur Supabase.");
    const parsed = parsedLines();
    if (!parsed) return;
    if (!affectation) return onNotify("Demande", "Choisissez une affectation.");
    if (affectation === "PARC ROULANT" && !matricule) return onNotify("Demande", "Sélectionnez le matricule.");
    if (reason.trim().length < 3) return onNotify("Demande", "Indiquez le motif.");
    setBusy(true);
    try {
      const saved = await saveCaissePurchaseRequest({
        id: editId || undefined,
        buyer,
        affectation,
        matricule,
        reason,
        lines: parsed,
      });
      if (!saved.ok) return onNotify("Demande", saved.error);
      const sent = await submitCaissePurchaseRequest(saved.data.id);
      onNotify("Demande", sent.ok ? sent.data.message : sent.error);
      if (sent.ok) {
        startNew();
        await reload();
      }
    } finally {
      setBusy(false);
    }
  }

  async function retry(id: string) {
    setBusy(true);
    try {
      const result = await retryCaissePurchaseRequestNotify(id);
      onNotify("Avis", result.ok ? result.data.message : result.error);
      if (result.ok) await reload();
    } finally {
      setBusy(false);
    }
  }

  async function decide(id: string, approve: boolean) {
    setBusy(true);
    try {
      const result = await decideCaissePurchaseRequest({ id, approve, reason: rejectReason });
      onNotify("Décision", result.ok ? result.data.message : result.error);
      if (result.ok) {
        setRejectId("");
        setRejectReason("");
        await reload();
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveThreshold() {
    const amount = Number(threshold);
    if (!Number.isFinite(amount) || amount < 0) return onNotify("Seuil", "Montant invalide.");
    setBusy(true);
    try {
      const result = await setCaissePurchaseThreshold(amount);
      onNotify("Seuil", result.ok ? result.data.message : result.error);
      if (result.ok) await reload();
    } finally {
      setBusy(false);
    }
  }

  const total = lines.reduce((sum, line) => sum + (Number(line.qty) || 0) * (Number(line.unitPrice) || 0), 0);

  return (
    <div className="overlay">
      <div className="modal modal-wide">
        <div className="modal-head green">
          <strong>Demandes d&apos;achat</strong>
          <button type="button" className="close-x" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {!board ? <p className="hint">Chargement…</p> : null}
          {board && !board.ready ? (
            <p className="hint">Demandes d&apos;achat inactives : exécutez le SQL « caisse_purchase_requests » sur Supabase.</p>
          ) : null}
          {board?.ready ? (
            <>
              <p className="hint">
                Seuil actuel : <strong>{formatDa(board.threshold)} DA</strong>. Un achat dont le total atteint ce seuil
                exige une demande acceptée. Les avances et alimentations ne sont pas concernées.
              </p>
              {board.isSuperAdmin ? (
                <div className="toolbar" style={{ marginBottom: 12 }}>
                  <label>Seuil (DA)</label>
                  <input type="number" min="0" step="0.01" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
                  <button type="button" className="btn-light" disabled={busy} onClick={() => void saveThreshold()}>
                    Enregistrer le seuil
                  </button>
                </div>
              ) : null}

              <div className="grid-3">
                {board.canChooseBuyer ? (
                  <div className="field">
                    <label>Acheteur</label>
                    <select value={buyer} onChange={(event) => setBuyer(event.target.value)}>
                      {board.buyers.map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  </div>
                ) : null}
                <div className="field">
                  <label>Affectation</label>
                  <select value={affectation} onChange={(event) => setAffectation(event.target.value)}>
                    <option value="">-- Sélectionner --</option>
                    {board.affectations.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </div>
                {affectation === "PARC ROULANT" ? (
                  <div className="field">
                    <label>Matricule</label>
                    <select value={matricule} onChange={(event) => setMatricule(event.target.value)}>
                      <option value="">-- Sélectionner --</option>
                      {board.matricules.map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
              <div className="field">
                <label>Motif</label>
                <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Pourquoi cet achat" />
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Désignation</th>
                    <th>Item</th>
                    <th>Unité</th>
                    <th>Qté</th>
                    <th>Prix</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => (
                    <tr key={index}>
                      <td>
                        <input
                          value={line.designation}
                          onChange={(event) =>
                            setLines((current) => current.map((item, i) => (i === index ? { ...item, designation: event.target.value } : item)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          value={line.itemVal}
                          onChange={(event) =>
                            setLines((current) => current.map((item, i) => (i === index ? { ...item, itemVal: event.target.value } : item)))
                          }
                        />
                      </td>
                      <td>
                        <select
                          value={line.unit}
                          onChange={(event) =>
                            setLines((current) => current.map((item, i) => (i === index ? { ...item, unit: event.target.value } : item)))
                          }
                        >
                          {board.units.map((unit) => (
                            <option key={unit}>{unit}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={line.qty}
                          onChange={(event) =>
                            setLines((current) => current.map((item, i) => (i === index ? { ...item, qty: event.target.value } : item)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={line.unitPrice}
                          onChange={(event) =>
                            setLines((current) => current.map((item, i) => (i === index ? { ...item, unitPrice: event.target.value } : item)))
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-light"
                          onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                        >
                          Retirer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="toolbar" style={{ marginTop: 8 }}>
                <button type="button" className="btn-light" onClick={() => setLines((current) => [...current, emptyLine(board.units[0] || "U")])}>
                  Ajouter une ligne
                </button>
                <span>Total estimé : {formatDa(total)} DA</span>
                <button type="button" className="btn-action btn-green" disabled={busy} onClick={() => void saveAndSend()}>
                  {editId ? "Renvoyer la demande" : "Envoyer la demande"}
                </button>
                {editId ? (
                  <button type="button" className="btn-light" onClick={startNew}>
                    Nouvelle demande
                  </button>
                ) : null}
              </div>

              <table style={{ marginTop: 16 }}>
                <thead>
                  <tr>
                    <th>N°</th>
                    <th>Acheteur</th>
                    <th>Affectation</th>
                    <th>Montant</th>
                    <th>État</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {board.requests.map((row) => {
                    const notifyOk = row.notifyEmailOk && row.notifyTelegramOk;
                    return (
                      <tr key={row.id}>
                        <td>{row.requestNumber}</td>
                        <td>{row.buyer}</td>
                        <td>{row.affectation}</td>
                        <td>{formatDa(row.estimatedTotal)}</td>
                        <td>
                          {purchaseRequestStatusLabel(row.status, notifyOk)}
                          {row.notifyError ? <div className="hint">{row.notifyError}</div> : null}
                          {row.rejectReason ? <div className="hint">{row.rejectReason}</div> : null}
                        </td>
                        <td>
                          <div className="ops-action-btns">
                            {row.status !== "used" || board.isSuperAdmin ? (
                              <button type="button" className="btn-light" onClick={() => startEdit(row)}>
                                Modifier
                              </button>
                            ) : null}
                            {row.status === "sent" && !notifyOk ? (
                              <button type="button" className="btn-light" disabled={busy} onClick={() => void retry(row.id)}>
                                Renvoyer l&apos;avis
                              </button>
                            ) : null}
                            {board.isSuperAdmin && row.status === "sent" && notifyOk ? (
                              <>
                                <button type="button" className="btn-light ops-validate-btn" disabled={busy} onClick={() => void decide(row.id, true)}>
                                  Accepter
                                </button>
                                <button type="button" className="btn-light ops-del-btn" disabled={busy} onClick={() => setRejectId(row.id)}>
                                  Refuser
                                </button>
                              </>
                            ) : null}
                          </div>
                          {rejectId === row.id ? (
                            <div className="toolbar" style={{ marginTop: 6 }}>
                              <input value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="Motif du refus" />
                              <button type="button" className="btn-light" disabled={busy} onClick={() => void decide(row.id, false)}>
                                Confirmer le refus
                              </button>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                  {!board.requests.length ? (
                    <tr>
                      <td colSpan={6}>Aucune demande.</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
