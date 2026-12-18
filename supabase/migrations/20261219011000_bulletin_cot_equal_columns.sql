-- Payslip draft: contribution columns share the full table width equally.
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
    table.g { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 2.6mm; }
    table.g th, table.g td { border: 0.45pt solid #cbd5e1; padding: 0.7mm 1.1mm; vertical-align: middle; line-height: 1.15; white-space: nowrap; overflow: hidden; }
    table.g th { background: #f1f5f9; font-size: 7.4pt; font-weight: 700; text-align: center; }
    table.g td { height: 5.6mm; font-size: 7.7pt; background: #fff; }
    table.g tbody tr:nth-child(even) td { background: #f8fafc; }
    table.g th.caption { background: #e2e8f0; text-align: left; font-size: 7.1pt; height: 5.2mm; padding-left: 2mm; }
    table.g td.c, table.g th.c { text-align: center; }
    table.g td.r, table.g th.r { text-align: right; }
    table.g td.intitule { text-align: left; }
    table.g td.code { font-weight: 700; text-align: center; }
    col.c-code { width: 7%; }
    col.c-nbr { width: 11%; }
    col.c-base { width: 11%; }
    col.c-taux { width: 11%; }
    col.c-gain { width: 11.5%; }
    col.c-ret { width: 11.5%; }
    table.g tr.tot td { background: #e2e8f0; font-weight: 700; height: 5.6mm; }
    .close { display: grid; grid-template-columns: 1fr 42mm; gap: 3mm; margin-top: 2.4mm; align-items: stretch; }
    .words { border: 0.6pt solid #94a3b8; border-radius: 1.2mm; background: #f8fafc; padding: 1.5mm 2.2mm; font-size: 7.5pt; display: flex; align-items: center; }
    .words b { font-weight: 700; }
    .netbox { border: 0.8pt solid #475569; border-radius: 1.4mm; background: #f1f5f9; text-align: center; padding: 1.1mm 1.4mm 1.3mm; }
    .netbox .lbl { font-size: 6.4pt; font-weight: 700; letter-spacing: 0.3px; }
    .netbox .amt { font-size: 10.2pt; font-weight: 700; margin-top: 0.4mm; }
    .pair { display: grid; grid-template-columns: 1.38fr 1fr; gap: 3.4mm; margin-top: 2.6mm; align-items: stretch; }
    .pair table.g { margin-top: 0; }
    table.mv td { height: 5mm; font-size: 7.4pt; }
    table.mv td.k { text-align: left; }
    table.mv td.n { text-align: right; font-weight: 700; }
    table.mv tr.total td { font-weight: 700; background: #f1f5f9; }
    table.treso td, table.leave td, table.cot td { text-align: center; font-weight: 700; height: 5.4mm; }
    table.treso th, table.leave th, table.cot th { font-size: 7.1pt; }
    table.cot { margin-top: 2.4mm; width: 100%; table-layout: fixed; }
    table.cot th, table.cot td { text-align: center; white-space: normal; overflow: visible; padding: 1.1mm 0.8mm; }
    table.cot th { height: 6.2mm; line-height: 1.2; }
    table.cot td { height: 6.4mm; font-size: 8pt; }
    table.treso, table.leave { margin-top: 2.4mm; }
    .pay { display: flex; justify-content: space-between; gap: 3mm; margin-top: 2.6mm; border: 0.6pt solid #cbd5e1; border-radius: 1.2mm; padding: 1.3mm 2.2mm; font-size: 7.6pt; font-weight: 700; }
    .auth { display: grid; grid-template-columns: 16mm 1fr; gap: 2.6mm; align-items: center; margin-top: 2.4mm; border: 0.6pt solid #cbd5e1; border-radius: 1.4mm; padding: 1.6mm 2.2mm; }
    .auth img { width: 14.5mm; height: 14.5mm; }
    .auth p { margin: 0; font-size: 7pt; line-height: 1.35; font-weight: 700; }
    @media print {
      html, body, .letterhead-img, th, td, .intitule, .k, .card { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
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
        <col class="c-code"><col><col class="c-nbr"><col class="c-base"><col class="c-taux"><col class="c-gain"><col class="c-ret">
      </colgroup>
      <thead>
        <tr><th class="caption" colspan="7">ÉLÉMENTS DE RÉMUNÉRATION</th></tr>
        <tr>
          <th>Code</th><th>Intitulé</th><th>Nbr</th><th>Base</th><th>Taux</th><th>Gains (DA)</th><th>Retenue (DA)</th>
        </tr>
      </thead>
      <tbody>
        <tr data-each="lines">
          <td class="code" data-field="code"></td>
          <td class="intitule" data-field="label"></td>
          <td class="c" data-field="nbr_text"></td>
          <td class="r" data-field="base" data-format="dec"></td>
          <td class="r"><span data-bare data-if="taux_text" data-field="taux_text"></span><span data-bare data-if="rate != null"><span data-bare data-field="rate" data-format="rate"></span><span data-bare data-field="rate_suffix"></span></span></td>
          <td class="r" data-field="gain" data-format="dec"></td>
          <td class="r" data-field="retenue" data-format="dec"></td>
        </tr>
        <tr class="tot">
          <td colspan="5" class="r">TOTAUX</td>
          <td class="r" data-field="total_gain" data-format="dec"></td>
          <td class="r" data-field="total_retenue" data-format="dec"></td>
        </tr>
      </tbody>
    </table>
    <div class="close">
      <div class="words">Arrêté le présent bulletin à la somme de : <b data-field="net_words"></b>.</div>
      <div class="netbox">
        <div class="lbl">NET À PAYER</div>
        <div class="amt"><span data-bare data-field="net_payable" data-format="dec"></span> DA</div>
      </div>
    </div>
    <div class="pair">
      <table class="g mv">
        <colgroup>
          <col style="width:36%"><col style="width:14%"><col style="width:36%"><col style="width:14%">
        </colgroup>
        <thead><tr><th class="caption" colspan="4">MOUVEMENTS DU MOIS</th></tr></thead>
        <tbody>
          <tr>
            <td class="k">Jours travaillés (site)</td><td class="n" data-field="comptes.TRAVAILLES" data-format="dayj"></td>
            <td class="k">Congés de récup. (CRP)</td><td class="n" data-field="comptes.CRP" data-format="dayj"></td>
          </tr>
          <tr>
            <td class="k">Week-end / fériés</td><td class="n" data-field="comptes.REPOS" data-format="dayj"></td>
            <td class="k">Congé annuel</td><td class="n" data-field="comptes.CA" data-format="dayj"></td>
          </tr>
          <tr>
            <td class="k">Absence autorisée payée</td><td class="n" data-field="comptes.AOP" data-format="dayj"></td>
            <td class="k">Congé maladie</td><td class="n" data-field="comptes.CM" data-format="dayj"></td>
          </tr>
          <tr>
            <td class="k">Absence non justifiée</td><td class="n" data-field="comptes.AN" data-format="dayj"></td>
            <td class="k">Congé sans solde</td><td class="n" data-field="comptes.SANS_SOLDE" data-format="dayj"></td>
          </tr>
        </tbody>
      </table>
      <table class="g mv">
        <colgroup>
          <col style="width:68%"><col style="width:32%">
        </colgroup>
        <thead><tr><th class="caption" colspan="2">RÉCAPITULATIF DES CHARGES</th></tr></thead>
        <tbody>
          <tr>
            <td class="k">Charges salariales (<span data-bare data-field="rates.ss_pct" data-format="rate1"></span>%)</td><td class="n" data-field="charges_salariales" data-format="dec"></td>
          </tr>
          <tr>
            <td class="k">Charges patronales (<span data-bare data-field="rates.pat_pct" data-format="rate1"></span>%)</td><td class="n" data-field="charges_patronales" data-format="dec"></td>
          </tr>
          <tr>
            <td class="k">Total des charges</td><td class="n" data-field="charges_totales" data-format="dec"></td>
          </tr>
          <tr class="total">
            <td class="k">Coût global employeur</td><td class="n" data-field="cout_global" data-format="dec"></td>
          </tr>
        </tbody>
      </table>
    </div>
    <table class="g treso">
      <thead>
        <tr><th class="caption" colspan="4">SUIVI TRÉSORERIE &amp; COMPTE COURANT</th></tr>
        <tr>
          <th>Solde antérieur</th>
          <th>Net dû du mois</th>
          <th>Virement versé</th>
          <th>Reste dû salarié (421)</th>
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
          <th>Acquis CA ce mois</th>
          <th>Acquis Congé Sud (+10 j/an)</th>
          <th>Pris ce mois</th>
          <th>Solde CA cumulé</th>
        </tr>
      </thead>
      <tbody><tr>
        <td data-field="leave_ca"></td>
        <td data-field="leave_sud"></td>
        <td data-field="leave_taken"></td>
        <td data-field="leave_balance"></td>
      </tr></tbody>
    </table>
    <table class="g cot">
      <thead>
        <tr><th class="caption" colspan="6" data-attr-colspan="cot_cols">COTISATIONS SOCIALES &amp; IMPÔT</th></tr>
        <tr>
          <th>Base cotis.</th>
          <th>Cotis. sal. <span data-bare data-field="rates.ss_pct" data-format="rate1"></span>%</th>
          <th>CNAS pat. <span data-bare data-field="cnas_pat_pct" data-format="rate1"></span>%</th>
          <th>FNPOS <span data-bare data-field="rates.fos_pct" data-format="rate1"></span>%</th>
          <th data-if="cacobatph">Congés P <span data-bare data-field="rates.caco_pct" data-format="rate1"></span>%</th>
          <th data-if="intemperies_employee">Intemp. Sal <span data-bare data-field="rates.intemp_sal_pct" data-format="rate1"></span>%</th>
          <th data-if="intemperies_employer">Intemp. Pat <span data-bare data-field="rates.intemp_pat_pct" data-format="rate1"></span>%</th>
          <th>Base IRG</th>
          <th>IRG</th>
        </tr>
      </thead>
      <tbody><tr>
        <td data-field="base_cotisable" data-format="dec"></td>
        <td data-field="employee_ss" data-format="dec"></td>
        <td data-field="employer_ss" data-format="dec"></td>
        <td data-field="fos_amount" data-format="dec"></td>
        <td data-if="cacobatph" data-field="cacobatph" data-format="dec"></td>
        <td data-if="intemperies_employee" data-field="intemperies_employee" data-format="dec"></td>
        <td data-if="intemperies_employer" data-field="intemperies_employer" data-format="dec"></td>
        <td data-field="irg_base" data-format="dec"></td>
        <td data-field="irg_amount" data-format="dec"></td>
      </tr></tbody>
    </table>
    <div class="pay">
      <span>Mode de paiement : <span data-bare data-field="payment_mode"></span></span>
      <span>C.C.P / Compte N° : <span data-bare data-field="account_no"></span></span>
      <span>Clé : <span data-bare data-field="account_key"></span></span>
      <span>Le : <span data-bare data-field="payment_date"></span></span>
    </div>
    <div class="auth">
      <img src="" data-attr-src="qr_src" alt="">
      <div>
        <p>Authentification électronique — Document généré par le système ERP</p>
        <p>Réf. : <span data-bare data-field="bulletin_ref"></span><span data-bare data-if="edited_at"> &nbsp;|&nbsp; Édité le : <span data-bare data-field="edited_at"></span></span> &nbsp;|&nbsp; Par : Service RH / Paie</p>
        <p data-if="sha256">Empreinte SHA-256 : <span data-bare data-field="sha256"></span> &nbsp;|&nbsp; Preuve : relevé de virement bancaire.</p>
      </div>
    </div>
  </div></div></body>
</html>$bulletin_paie_v2$,
  'أعمدة الاشتراكات بعرض متساوٍ',
  now()
where not exists (
  select 1 from public.doc_templates
  where doc_type = 'bulletin_paie' and status = 'approved' and note = 'أعمدة الاشتراكات بعرض متساوٍ'
);

commit;
