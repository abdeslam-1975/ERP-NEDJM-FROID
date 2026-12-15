"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import {
  listHrMatriculePool,
  searchDirectoryForFiche,
  type FicheDirectoryChoice,
  type FicheDirectoryHit,
  type HrEmployeeFiche,
  type HrEmployeeField,
  type HrEmployeeRow,
} from "@/lib/actions/hr-employees";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import type { HrFicheSettings } from "@/lib/hr/fiche-settings";
import { EmployeeFicheDialog } from "@/components/rh/employee-fiche";
import {
  checkFicheValues,
  emptyFicheValues,
  ficheSaveFailure,
  ficheWindowValues,
  saveEmployeeFiche,
  valuesFromFiche,
} from "@/components/rh/employee-fiche-save";
import { confirmFicheIdentity, visibleHiredAt } from "@/components/rh/employee-identity";
import { ficheSearchNotice } from "@/lib/hr/employee-fiche-search";
import type { ExistingEmployee } from "@/lib/hr/employee-import";
import { matriculeKey } from "@/lib/hr/contract-import";
import { nextMatriculeForHire } from "@/lib/hr/employee-matricule";

const activeOf = (fields: HrEmployeeField[]) =>
  fields.filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order);

/** The « Fiche employé » window on its own: edits a card, searches another one, saves and archives the PDF. */
export function EmployeeFicheWindow({
  employees,
  initialValues,
  fields,
  catalogs,
  fiche,
  onClose,
  onSaved,
}: {
  employees: HrEmployeeRow[];
  initialValues: Record<string, string>;
  fields: HrEmployeeField[];
  catalogs: CatalogItem[];
  fiche: HrFicheSettings;
  onClose: () => void;
  onSaved?: (saved: HrEmployeeFiche | null, info: string) => void;
}) {
  const activeFields = useMemo(() => activeOf(fields), [fields]);
  const [values, setValues] = useState(initialValues);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const savingRef = useRef(false);
  const autoMatricule = useRef(initialValues.matricule || "");
  const matriculeHold = useRef<"auto" | "held" | null>(null);
  const [matriculePool, setMatriculePool] = useState<string[] | null>(null);
  const [directoryKnown, setDirectoryKnown] = useState<ExistingEmployee | null>(null);
  const previousHire = useRef("");
  const storedHire = useRef((initialValues.hired_at || "").slice(0, 10));
  const newEntryRef = useRef(false);
  const [newEntry, setNewEntry] = useState(false);
  const known = useMemo(() => {
    const listed = employees.map((row) => ({
      id: row.id,
      matricule: row.matricule,
      nin: row.nin,
      nss: row.nss,
      last_name: row.last_name,
      first_name: row.first_name,
      birth_date: row.birth_date,
      hired_at: row.hired_at,
    }));
    if (!directoryKnown) return listed;
    if (listed.some((row) => matriculeKey(row.matricule) === matriculeKey(directoryKnown.matricule))) return listed;
    return [...listed, directoryKnown];
  }, [directoryKnown, employees]);
  const hireMatricule = useMemo(
    () =>
      nextMatriculeForHire(
        values.hired_at || "",
        matriculePool ?? employees.filter((row) => row.id !== values.id).map((row) => row.matricule),
      ),
    [employees, matriculePool, values.hired_at, values.id],
  );

  useEffect(() => {
    if (matriculePool) return;
    let cancelled = false;
    void listHrMatriculePool().then((result) => {
      if (!cancelled && result.ok) setMatriculePool(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [matriculePool]);

  useEffect(() => {
    if (values.id || matriculeHold.current === "held") return;
    if (matriculeHold.current === "auto" && !matriculePool) return;
    setValues((current) => {
      const typed = current.matricule || "";
      if (typed && typed !== autoMatricule.current) return current;
      if (!hireMatricule) return current;
      if (typed === hireMatricule) return current;
      matriculeHold.current = null;
      autoMatricule.current = hireMatricule;
      return { ...current, matricule: hireMatricule };
    });
  }, [hireMatricule, matriculePool, values.id]);

  function open(employeeId: string | null) {
    newEntryRef.current = false;
    setNewEntry(false);
    previousHire.current = "";
    storedHire.current = "";
    setFormError(null);
    setSaveNotice(null);
    setSaved(false);
    if (!employeeId) {
      autoMatricule.current = "";
      matriculeHold.current = null;
      setDirectoryKnown(null);
      setValues(emptyFicheValues(activeFields));
    } else {
      matriculeHold.current = null;
      setDirectoryKnown(null);
    }
    start(async () => {
      const result = await ficheWindowValues(employeeId, fields);
      if (result.ok) {
        storedHire.current = (result.values.hired_at || "").slice(0, 10);
        if (newEntryRef.current) previousHire.current = storedHire.current;
        else setValues(result.values);
      } else setFormError(result.error);
    });
  }

  function applyDirectoryHit(found: Exclude<FicheDirectoryHit, { ok: false } | { source: "choices" }>) {
    if (found.source === "employee") {
      open(found.id);
      return;
    }
    newEntryRef.current = false;
    setNewEntry(false);
    previousHire.current = "";
    storedHire.current = "";
    setSaved(false);
    setFormError(null);
    if (found.source === "register") {
      matriculeHold.current = "held";
      autoMatricule.current = found.values.matricule;
      setDirectoryKnown(found.known);
      setValues({ ...emptyFicheValues(activeFields), ...found.values, id: "" });
      setSaveNotice(ficheSearchNotice("register", found.values.matricule));
      return;
    }
    matriculeHold.current = "auto";
    autoMatricule.current = found.matricule;
    setDirectoryKnown(null);
    setValues((current) => {
      const base = current.id ? emptyFicheValues(activeFields) : current;
      return { ...base, id: "", matricule: found.matricule };
    });
    setSaveNotice(ficheSearchNotice("new", found.matricule));
  }

  function search(query: string) {
    setFormError(null);
    start(async () => {
      const found = await searchDirectoryForFiche(query, values.hired_at);
      if (!found.ok) {
        setFormError(found.error);
        return;
      }
      if (found.source === "choices") return;
      applyDirectoryHit(found);
    });
  }

  function openAsNewEntry(employeeId: string) {
    setFormError(null);
    setSaveNotice(null);
    setSaved(false);
    matriculeHold.current = null;
    setDirectoryKnown(null);
    start(async () => {
      const result = await ficheWindowValues(employeeId, fields);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      storedHire.current = (result.values.hired_at || "").slice(0, 10);
      previousHire.current = storedHire.current;
      newEntryRef.current = true;
      setNewEntry(true);
      autoMatricule.current = "";
      setValues({
        ...result.values,
        hired_at: "",
        declaration_date: "",
      });
      setSaveNotice(ficheSearchNotice("new_entry", result.values.matricule || ""));
    });
  }

  function pickSearchChoice(choice: FicheDirectoryChoice) {
    if (choice.source === "employee") {
      applyDirectoryHit({ ok: true, source: "employee", id: choice.id });
      return;
    }
    if (choice.source === "new_entry") {
      openAsNewEntry(choice.id);
      return;
    }
    if (choice.source === "new_person") {
      search(choice.query);
      return;
    }
    applyDirectoryHit({ ok: true, source: "register", values: choice.values, known: choice.known });
  }

  function openNewEntry() {
    if (!values.id || newEntryRef.current) return;
    previousHire.current = (storedHire.current || values.hired_at || "").slice(0, 10);
    newEntryRef.current = true;
    setNewEntry(true);
    autoMatricule.current = "";
    setValues((current) => ({
      ...current,
      hired_at: "",
      declaration_date: "",
    }));
    setFormError(null);
    setSaved(false);
    setSaveNotice(ficheSearchNotice("new_entry", values.matricule || ""));
  }

  function submit() {
    if (savingRef.current) return;
    setFormError(null);
    const hired = visibleHiredAt(values.hired_at || "");
    const submitted = hired === (values.hired_at || "") ? values : { ...values, hired_at: hired };
    const manual = Boolean(submitted.matricule && submitted.matricule !== autoMatricule.current);
    const decision = confirmFicheIdentity(submitted, known, manual, {
      newEntry,
      previousHiredAt: previousHire.current,
    });
    if (!decision.ok) {
      setFormError(decision.error);
      setSaveNotice("لم يتم الحفظ");
      setSaved(false);
      return;
    }
    const { normalized, error } = checkFicheValues(decision.values, activeFields);
    setValues(normalized);
    if (error) {
      setFormError(error);
      setSaveNotice("لم يتم الحفظ");
      setSaved(false);
      return;
    }
    const taken = employees.some(
      (row) => row.id !== normalized.id && matriculeKey(row.matricule) === matriculeKey(normalized.matricule ?? ""),
    );
    if (taken) {
      setFormError("Ce matricule est déjà utilisé.");
      setSaveNotice("لم يتم الحفظ");
      setSaved(false);
      return;
    }
    savingRef.current = true;
    flushSync(() => {
      setBusy(true);
      setSaved(false);
      setSaveNotice("جاري الحفظ…");
    });
    start(async () => {
      try {
        const result = await saveEmployeeFiche(
          normalized,
          activeFields,
          catalogs,
          () => {
            setSaved(true);
            setSaveNotice("تم الحفظ");
          },
          { newEntry },
        );
        if (!result.ok) {
          if (result.fiche) setValues(valuesFromFiche(result.fiche, fields));
          setFormError(result.error);
          setSaveNotice("لم يتم الحفظ");
          setSaved(false);
          return;
        }
        setSaved(true);
        setSaveNotice("تم الحفظ");
        if (result.fiche) {
          setValues(valuesFromFiche(result.fiche, fields));
          storedHire.current = (result.fiche.hired_at || "").slice(0, 10);
        }
        newEntryRef.current = false;
        setNewEntry(false);
        onSaved?.(result.fiche, result.info);
      } catch (e) {
        setFormError(ficheSaveFailure(e));
        setSaveNotice("لم يتم الحفظ");
        setSaved(false);
      } finally {
        savingRef.current = false;
        setBusy(false);
      }
    });
  }

  return (
    <EmployeeFicheDialog
      values={values}
      setValues={setValues}
      fields={fields}
      catalogs={catalogs}
      fiche={fiche}
      pending={busy || pending}
      formError={formError}
      saveNotice={saveNotice}
      saved={saved}
      onEdit={() => {
        if (savingRef.current) return;
        setSaveNotice(null);
        setSaved(false);
      }}
      onClose={onClose}
      onSubmit={submit}
      onNew={() => open(null)}
      onNewEntry={openNewEntry}
      newEntry={newEntry}
      onSearch={search}
      onPickSearchChoice={pickSearchChoice}
      takenMatricules={employees.filter((row) => row.id !== values.id).map((row) => row.matricule)}
    />
  );
}
