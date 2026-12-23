-- Payslip draft: add the payment block from the model approved before 17 December.
-- Previous versions stay in the history.

begin;

insert into public.doc_templates (doc_type, version, status, html, note, approved_at)
select
  'bulletin_paie',
  (select coalesce(max(version), 0) + 1 from public.doc_templates where doc_type = 'bulletin_paie' and status = 'approved'),
  'approved',
  $bulletin_paie_v2$<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>BULLETIN DE PAIE</title>
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; color: #1e293b; }
    body { font-family: "Times New Roman", "Liberation Serif", Times, serif; font-size: 8pt; }
    .page { width: 210mm; min-height: 297mm; position: relative; page-break-after: always; }
    .page:last-child { page-break-after: auto; }
    .letterhead-img { position: absolute; inset: 0; width: 210mm; height: 297mm; z-index: 0; object-fit: fill; }
    .sheet { position: relative; z-index: 1; padding: 32mm 12mm 28mm 12.3mm; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.1pt solid #1e293b; padding-bottom: 1.4mm; }
    h1 { margin: 0; font-size: 13.5pt; font-weight: 700; letter-spacing: 0.2px; line-height: 1; }
    .period { font-size: 8.2pt; font-weight: 700; }
    .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 4.2mm; margin-top: 4.6mm; }
    .card { border: 0.6pt solid #cbd5e1; border-radius: 1.6mm; background: #f8fafc; padding: 1.6mm 2.4mm 1.7mm; }
    .card div { display: grid; grid-template-columns: 22mm 1fr; line-height: 1.45; font-size: 7.8pt; }
    .card b { font-weight: 700; }
    table.g { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 2.4mm; }
    table.g th, table.g td { border: 0.45pt solid #cbd5e1; padding: 0.65mm 1mm; vertical-align: middle; line-height: 1.15; }
    table.g th { background: #f1f5f9; font-size: 7pt; font-weight: 700; text-align: center; white-space: normal; }
    table.g td { height: 5.3mm; font-size: 7.5pt; background: #fff; white-space: nowrap; overflow: hidden; }
    table.g tbody tr:nth-child(even) td { background: #f8fafc; }
    table.g th.caption { background: #e2e8f0; text-align: left; font-size: 7.1pt; height: 5.2mm; padding-left: 2mm; }
    table.g td.c, table.g th.c { text-align: center; }
    table.g td.r, table.g th.r { text-align: right; }
    table.g td.intitule { text-align: left; white-space: normal; }
    table.g td.code { font-weight: 700; text-align: center; }
    table.g tr.tot td { background: #e2e8f0; font-weight: 700; height: 5.4mm; }
    table.g tr.tot td.charge { text-align: left; font-size: 6.7pt; white-space: normal; }
    col.c-code { width: 8%; }
    col.c-qte { width: 14%; }
    col.c-taux { width: 13%; }
    col.c-gain { width: 14%; }
    col.c-ret { width: 14%; }
    .close { display: grid; grid-template-columns: 1fr 52mm; gap: 3mm; margin-top: 2.2mm; align-items: stretch; }
    .words { border: 0.6pt solid #cbd5e1; background: #f8fafc; padding: 1.4mm 2.2mm; font-size: 7.4pt; display: flex; align-items: center; }
    .words b { font-weight: 700; }
    table.net { width: 100%; border-collapse: collapse; table-layout: fixed; }
    table.net td { border: 0.7pt solid #1e293b; height: 100%; vertical-align: middle; text-align: center; font-weight: 700; background: #f1f5f9; }
    table.net td.lbl { width: 46%; font-size: 7pt; background: #e2e8f0; }
    table.net td.amt { font-size: 9.4pt; }
    table.mv td, table.treso td, table.leave td { text-align: center; font-weight: 700; height: 5.4mm; }
    table.cot td { text-align: center; height: 5.2mm; }
    table.cot td.org { text-align: left; font-weight: 700; padding-left: 1.6mm; }
    table.cot, table.treso, table.leave, table.mv { margin-top: 2.2mm; }
    table.pay { width: 126.8mm; margin-top: 2.2mm; border-collapse: collapse; table-layout: fixed; }
    table.pay td { border: 0.45pt solid #cbd5e1; height: 5.2mm; padding: 0.5mm 1.2mm; font-size: 7.4pt; vertical-align: middle; }
    table.pay td.lbl { background: #f1f5f9; font-weight: 700; text-align: center; width: 24mm; }
    table.pay td.val { text-align: center; font-weight: 700; background: #fff; }
    .auth { display: grid; grid-template-columns: 16mm 1fr 42mm; gap: 2.4mm; align-items: center; margin-top: 2.4mm; border-top: 0.7pt solid #1e293b; padding-top: 1.8mm; }
    .auth img { width: 14.5mm; height: 14.5mm; }
    .auth p { margin: 0; font-size: 6.7pt; line-height: 1.35; }
    .auth .hash { font-family: "Liberation Mono", "Courier New", monospace; font-size: 6.2pt; word-break: break-all; }
    .auth .side { text-align: right; font-weight: 700; font-size: 6.8pt; line-height: 1.4; }
    @media print {
      html, body, .letterhead-img, th, td, .intitule, .card { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body><div class="page" data-each="pages">
  <img class="letterhead-img" src="" data-attr-src="letterhead" data-if="letterhead" alt="">
  <div class="sheet">
    <div class="head">
      <h1>BULLETIN DE PAIE</h1>
      <div class="period">Période du : <span data-bare data-field="period_from" data-format="date_slash"></span> &nbsp; au : <span data-bare data-field="period_to" data-format="date_slash"></span></div>
    </div>
    <div class="cards">
      <div class="card">
        <div><span>Employé :</span> <b data-field="values.employee_name"></b></div>
        <div><span>Matricule :</span> <b data-field="matricule"></b></div>
        <div><span>N° S.S :</span> <b data-field="values.nss"></b></div>
      </div>
      <div class="card">
        <div><span>Fonction :</span> <b data-field="values.fonction"></b></div>
        <div><span>Affectation :</span> <b data-field="values.affectation"></b></div>
        <div><span>Régime :</span> <b data-field="regime_line"></b></div>
      </div>
    </div>
    <table class="g">
      <colgroup>
        <col class="c-code"><col><col class="c-qte"><col class="c-taux"><col class="c-gain"><col class="c-ret">
      </colgroup>
      <thead>
        <tr><th class="caption" colspan="6">ÉLÉMENTS DE RÉMUNÉRATION</th></tr>
        <tr>
          <th>CODE</th><th>DÉSIGNATION</th><th>BASE / QTÉ</th><th>TAUX</th><th>GAINS (DA)</th><th>RETENUES (DA)</th>
        </tr>
      </thead>
      <tbody>
        <tr data-each="lines">
          <td class="code" data-field="code"></td>
          <td class="intitule" data-field="label"></td>
          <td class="c" data-field="base_qte"></td>
          <td class="c" data-field="taux_print"></td>
          <td class="r" data-field="gain" data-format="dec"></td>
          <td class="r" data-field="retenue" data-format="dec"></td>
        </tr>
        <tr class="tot">
          <td colspan="4" class="r">TOTAUX</td>
          <td class="r" data-field="total_gain" data-format="dec"></td>
          <td class="r" data-field="total_retenue" data-format="dec"></td>
        </tr>
      </tbody>
    </table>
    <div class="close">
      <div class="words">Arrêté le présent bulletin à la somme de : <b data-field="net_words"></b>.</div>
      <table class="net">
        <tr>
          <td class="lbl">NET À PAYER</td>
          <td class="amt"><span data-bare data-field="net_payable" data-format="dec"></span> DA</td>
        </tr>
      </table>
    </div>
    <table class="g mv">
      <thead>
        <tr><th class="caption" colspan="4">MOUVEMENTS DU MOIS</th></tr>
        <tr>
          <th>JOURS PRÉSENCE SITE</th>
          <th>JOURS CRP</th>
          <th>ROTATIONS (A/R)</th>
          <th>JOURS DU MOIS</th>
        </tr>
      </thead>
      <tbody><tr>
        <td data-field="jours_presence"></td>
        <td data-field="jours_crp"></td>
        <td data-field="rotations_text"></td>
        <td data-field="jours_mois"></td>
      </tr></tbody>
    </table>
    <table class="g cot">
      <colgroup>
        <col style="width:22%"><col style="width:15.6%"><col style="width:15.6%"><col style="width:15.6%"><col style="width:15.6%"><col style="width:15.6%">
      </colgroup>
      <thead>
        <tr><th class="caption" colspan="6">COTISATIONS SOCIALES &amp; IMPÔT</th></tr>
        <tr>
          <th>ORGANISME</th>
          <th>ASSIETTE (DA)</th>
          <th>TAUX SAL.</th>
          <th>PART SAL. (DA)</th>
          <th>TAUX PAT.</th>
          <th>PART PAT. (DA)</th>
        </tr>
      </thead>
      <tbody>
        <tr data-each="cotisations">
          <td class="org" data-field="organisme"></td>
          <td data-field="assiette"></td>
          <td data-field="taux_sal"></td>
          <td data-field="part_sal"></td>
          <td data-field="taux_pat"></td>
          <td data-field="part_pat"></td>
        </tr>
        <tr class="tot">
          <td class="org">TOTAL</td>
          <td>—</td>
          <td></td>
          <td data-field="cot_part_sal"></td>
          <td data-field="cot_taux_pat"></td>
          <td data-field="cot_part_pat"></td>
        </tr>
        <tr class="tot">
          <td class="charge" colspan="5">TOTAL DES CHARGES À PAYER (HORS NET : PART SAL. + PART PAT.)</td>
          <td data-field="charges_a_payer"></td>
        </tr>
      </tbody>
    </table>
    <table class="g treso">
      <thead>
        <tr><th class="caption" colspan="4">SUIVI TRÉSORERIE &amp; COMPTE COURANT</th></tr>
        <tr>
          <th>SOLDE ANTÉRIEUR</th>
          <th>NET DU MOIS</th>
          <th>VIREMENT BANCAIRE</th>
          <th>SOLDE 421</th>
        </tr>
      </thead>
      <tbody><tr>
        <td data-field="treasury_previous"></td>
        <td data-field="treasury_net"></td>
        <td data-field="treasury_transfer"></td>
        <td data-field="treasury_remainder"></td>
      </tr></tbody>
    </table>
    <table class="g leave">
      <thead>
        <tr><th class="caption" colspan="4">COMPTEUR CONGÉ ANNUEL</th></tr>
        <tr>
          <th>SOLDE ANTÉRIEUR</th>
          <th>ACQUIS MOIS</th>
          <th>PRIS</th>
          <th>SOLDE FIN DE MOIS</th>
        </tr>
      </thead>
      <tbody><tr>
        <td data-field="leave_previous"></td>
        <td data-field="leave_acquis"></td>
        <td data-field="leave_taken"></td>
        <td data-field="leave_balance"></td>
      </tr></tbody>
    </table>
    <table class="pay">
      <tbody>
        <tr>
          <td class="lbl">Paiement :</td>
          <td class="val" data-field="payment_mode"></td>
          <td class="lbl">Le :</td>
          <td class="val" data-field="payment_date"></td>
        </tr>
        <tr>
          <td class="lbl">C.C.P N° :</td>
          <td class="val" data-field="account_no"></td>
          <td class="lbl">Clé :</td>
          <td class="val" data-field="account_key"></td>
        </tr>
      </tbody>
    </table>
    <div class="auth">
      <img src="" data-attr-src="qr_src" alt="">
      <div>
        <p>Empreinte de vérification (SHA-256) :</p>
        <p class="hash" data-field="sha256"></p>
        <p>Document généré par système ERP — À conserver sans limitation de durée.</p>
      </div>
      <div class="side">
        <p>RÉF. ERP : <span data-bare data-field="bulletin_ref"></span></p>
        <p>MATRICULE : <span data-bare data-field="matricule"></span></p>
        <p>EXERCICE <span data-bare data-field="exercice"></span></p>
      </div>
    </div>
  </div></div></body>
</html>$bulletin_paie_v2$,
  'إضافة جدول الدفع من النموذج السابق',
  now()
where not exists (
  select 1 from public.doc_templates
  where doc_type = 'bulletin_paie' and status = 'approved' and note = 'إضافة جدول الدفع من النموذج السابق'
);

commit;
