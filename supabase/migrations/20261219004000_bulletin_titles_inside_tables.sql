-- Payslip draft: table titles sit inside the table borders.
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
    html, body { margin: 0; padding: 0; background: #fff; color: #111; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 7.6pt; }
    .page { width: 210mm; min-height: 297mm; position: relative; page-break-after: always; }
    .page:last-child { page-break-after: auto; }
    .letterhead-img { position: absolute; inset: 0; width: 210mm; height: 297mm; z-index: 0; object-fit: fill; }
    .sheet { position: relative; z-index: 1; padding: 36mm 9.8mm 28mm 10mm; }
    h1 { margin: 0; font-size: 15.5pt; font-weight: 700; letter-spacing: 0.4px; line-height: 1; }
    .activity { display: flex; justify-content: space-between; gap: 8mm; margin-top: 1.3mm; font-size: 7.4pt; line-height: 1.25; }
    .activity b { font-weight: 700; }
    .cards { display: grid; grid-template-columns: 1fr 1.15fr; gap: 3.2mm; margin-top: 2.2mm; }
    .card { border: 0.7pt solid #000; border-radius: 2.4mm; padding: 1.5mm 2.6mm 1.6mm; line-height: 1.38; overflow-wrap: anywhere; }
    .card .k { color: #222; }
    .card b { font-weight: 700; }
    table.g { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 2.2mm; }
    table.g th, table.g td { border: 0.55pt solid #000; padding: 0.45mm 0.7mm; vertical-align: middle; line-height: 1.15; white-space: nowrap; overflow: hidden; }
    table.g th { background: #f2f2f2; font-size: 7.3pt; font-weight: 700; text-align: center; height: 4.2mm; }
    table.g td { height: 4.15mm; font-size: 7.35pt; }
    .c { text-align: center; }
    .r { text-align: right; }
    .intitule { background: #f7f7f7; }
    col.c-code { width: 11mm; }
    col.c-nbr { width: 13mm; }
    col.c-base { width: 20mm; }
    col.c-taux { width: 30mm; }
    col.c-gain { width: 22mm; }
    col.c-ret { width: 21mm; }
    .split { display: grid; grid-template-columns: 1.35fr 0.85fr; gap: 3mm; margin-top: 2mm; align-items: stretch; }
    .obs { border: 0.7pt solid #000; border-radius: 2.2mm; padding: 1.5mm 2.4mm; line-height: 1.35; font-size: 7.2pt; }
    .obs b { font-weight: 700; }
    table.g tr.net td { border: none; background: none; height: 8.2mm; overflow: visible; }
    table.g tr.net td.b { font-weight: 700; font-size: 8pt; }
    .net-amt { display: inline-block; min-width: 32mm; height: 6.6mm; line-height: 6.6mm; padding: 0 2.2mm; border: 0.93pt solid #000; border-radius: 3.6mm / 2.95mm; font-size: 10.3pt; font-weight: 700; text-align: center; }
    .block { margin-top: 2mm; }
    .pair { display: grid; grid-template-columns: 1.42fr 1fr; gap: 3.2mm; margin-top: 2mm; align-items: stretch; }
    .pair table.mv { margin-top: 0; }
    table.mv { margin-top: 2mm; }
    table.mv th, table.mv td { height: 4.5mm; padding: 0.45mm 1mm; }
    table.mv th { font-size: 7pt; }
    table.mv td.k { background: #f2f2f2; }
    table.mv td.n { text-align: right; font-weight: 700; }
    table.leave th, table.leave td, table.cot th, table.cot td, table.treso th, table.treso td { height: 4.4mm; text-align: center; font-size: 7pt; }
    table.leave td, table.cot td, table.treso td { font-weight: 700; }
    table.treso, table.leave, table.cot { margin-top: 2mm; }
    table.g th.caption { font-size: 7.2pt; height: 4.6mm; }
    table.cot th { font-size: 6.4pt; padding: 0.3mm 0.4mm; }
    table.cot th.caption { font-size: 7.2pt; }
    .pay { display: flex; justify-content: space-between; gap: 3mm; margin-top: 1.8mm; border: 0.6pt solid #000; border-radius: 1.6mm; padding: 1.1mm 2.2mm; font-size: 7.2pt; }
    .pay b { font-weight: 700; }
    .auth { display: grid; grid-template-columns: 14mm 1fr; gap: 2.4mm; align-items: center; margin-top: 1.6mm; border: 0.6pt solid #000; border-radius: 1.6mm; padding: 1.1mm 2mm; }
    .auth img { width: 13mm; height: 13mm; }
    .auth p { margin: 0; font-size: 6.7pt; line-height: 1.35; }
    .auth strong { font-size: 7pt; }
    @media print {
      html, body, .letterhead-img, th, td, .intitule, .k { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body><div class="page" data-each="pages">
  <img class="letterhead-img" src="" data-attr-src="letterhead" data-if="letterhead" alt="">
  <div class="sheet">
    <h1>BULLETIN DE PAIE</h1>
    <div class="activity">
      <div data-if="activity_line">Activité : <b data-field="activity_line"></b></div>
      <div>Période du : <b data-field="period_from" data-format="date_slash"></b> &nbsp; au : <b data-field="period_to" data-format="date_slash"></b></div>
    </div>
    <div class="cards">
      <div class="card">
        <div>Employé : <b data-field="values.employee_name"></b></div>
        <div>Matricule : <b data-field="matricule"></b></div>
        <div>N° S.S : <b data-field="values.nss"></b></div>
      </div>
      <div class="card">
        <div>Fonction : <b data-field="values.fonction"></b></div>
        <div>Affectation : <b data-field="values.affectation"></b></div>
        <div><b data-field="regime_line"></b></div>
      </div>
    </div>
    <table class="g">
      <colgroup>
        <col class="c-code"><col><col class="c-nbr"><col class="c-base"><col class="c-taux"><col class="c-gain"><col class="c-ret">
      </colgroup>
      <thead><tr>
        <th>Code</th><th>Intitulé</th><th>Nbr</th><th>Base</th><th>Taux</th><th>Gains (DA)</th><th>Retenue (DA)</th>
      </tr></thead>
      <tbody>
        <tr data-each="lines">
          <td class="c" data-field="code"></td>
          <td class="intitule" data-field="label"></td>
          <td class="c" data-field="nbr_text"></td>
          <td class="r" data-field="base" data-format="dec"></td>
          <td class="r"><span data-bare data-if="rate != null"><span data-bare data-field="rate" data-format="rate"></span><span data-bare data-field="rate_suffix"></span></span></td>
          <td class="r" data-field="gain" data-format="dec"></td>
          <td class="r" data-field="retenue" data-format="dec"></td>
        </tr>
        <tr>
          <td colspan="5" class="r" style="font-weight:700;background:#f2f2f2">Totaux</td>
          <td class="r" style="font-weight:700;background:#f2f2f2" data-field="total_gain" data-format="dec"></td>
          <td class="r" style="font-weight:700;background:#f2f2f2" data-field="total_retenue" data-format="dec"></td>
        </tr>
        <tr class="net">
          <td colspan="4"></td>
          <td class="c b">Net à Payer</td>
          <td colspan="2" class="c"><span class="net-amt"><span data-bare data-field="net_payable" data-format="dec"></span><span data-bare data-field="units.da"></span></span></td>
        </tr>
      </tbody>
    </table>
    <div class="pair">
      <table class="g mv">
        <colgroup>
          <col style="width:36%"><col style="width:14%"><col style="width:36%"><col style="width:14%">
        </colgroup>
        <thead><tr><th colspan="4">MOUVEMENTS DU MOIS</th></tr></thead>
        <tbody>
          <tr>
            <td class="k">Jours travaillés (site)</td><td class="n" data-field="comptes.TRAVAILLES" data-format="dayj"></td>
            <td class="k">Congés de récupération (CRP)</td><td class="n" data-field="comptes.CRP" data-format="dayj"></td>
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
            <td class="k">Congé sans solde</td><td class="n" data-field="comptes.CSS" data-format="dayj"></td>
          </tr>
        </tbody>
      </table>
      <table class="g mv">
        <colgroup>
          <col style="width:62%"><col style="width:38%">
        </colgroup>
        <thead><tr><th colspan="2">RÉCAPITULATIF DES CHARGES</th></tr></thead>
        <tbody>
          <tr>
            <td class="k">Charges salariales (<span data-bare data-field="rates.ss_pct" data-format="rate"></span>%)</td><td class="r" data-field="charges_salariales" data-format="dec"></td>
          </tr>
          <tr>
            <td class="k">Charges patronales (<span data-bare data-field="rates.pat_pct" data-format="rate"></span>%)</td><td class="r" data-field="charges_patronales" data-format="dec"></td>
          </tr>
          <tr>
            <td class="k">Total des charges</td><td class="r" data-field="charges_totales" data-format="dec"></td>
          </tr>
          <tr>
            <td class="k">Coût global employeur</td><td class="r" data-field="cout_global" data-format="dec"></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="block">
      <table class="g treso">
        <thead>
          <tr><th class="caption" colspan="4">SUIVI TRÉSORERIE (COMPTES 421 / 425) — le virement ne modifie pas le droit du mois</th></tr>
          <tr>
          <th>Solde antérieur (421/425)</th>
          <th>Net dû du mois (droit)</th>
          <th>Virement versé ce mois</th>
          <th>Reste dû salarié (421)</th>
        </tr></thead>
        <tbody><tr>
          <td data-field="treasury_previous"></td>
          <td data-field="treasury_net"></td>
          <td data-field="treasury_transfer"></td>
          <td data-field="treasury_remainder"></td>
        </tr></tbody>
      </table>
    </div>
    <div class="block">
      <table class="g leave">
        <thead>
          <tr><th class="caption" colspan="4">COMPTEUR CONGÉ ANNUEL — 2,50 j / mois et congé sud 0,83 j / mois (le CRP ne réduit pas ce solde)</th></tr>
          <tr>
          <th>Acquis CA (+2,50 j)</th>
          <th>Acquis Congé Sud (+10 j/an)</th>
          <th>Pris ce mois</th>
          <th>Solde CA cumulé</th>
        </tr></thead>
        <tbody><tr>
          <td data-field="leave_ca"></td>
          <td data-field="leave_sud"></td>
          <td data-field="leave_taken"></td>
          <td data-field="leave_balance"></td>
        </tr></tbody>
      </table>
    </div>
    <table class="g cot">
      <thead>
        <tr><th class="caption" colspan="12">COTISATIONS SOCIALES &amp; IMPÔT (RÉGIME GÉNÉRAL — CNAS / IRG)</th></tr>
        <tr>
        <th>Base cotis.</th>
        <th>Cotis. sal. <span data-bare data-field="rates.ss_pct" data-format="rate"></span>%</th>
        <th>CNAS pat. <span data-bare data-field="cnas_pat_pct" data-format="rate"></span>%</th>
        <th>FNPOS <span data-bare data-field="rates.fos_pct" data-format="rate"></span>%</th>
        <th data-if="cacobatph">Congés P <span data-bare data-field="rates.caco_pct" data-format="rate"></span>%</th>
        <th data-if="intemperies_employee">Intemp. Sal <span data-bare data-field="rates.intemp_sal_pct" data-format="rate"></span>%</th>
        <th data-if="intemperies_employer">Intemp. Pat <span data-bare data-field="rates.intemp_pat_pct" data-format="rate"></span>%</th>
        <th>Base IRG</th>
        <th>IRG</th>
      </tr></thead>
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
      <span>Mode de paiement : <b data-field="payment_mode"></b></span>
      <span>C.C.P / Compte N° : <b data-field="account_no"></b></span>
      <span>Clé : <b data-field="account_key"></b></span>
      <span>Le : <b data-field="payment_date"></b></span>
    </div>
    <div class="auth">
      <img src="" data-attr-src="qr_src" alt="">
      <div>
        <p><strong>Réf. : <span data-bare data-field="bulletin_ref"></span></strong></p>
        <p data-field="footer_note"></p>
      </div>
    </div>
  </div></div></body>
</html>$bulletin_paie_v2$,
  'عناوين الجداول داخل حدود الجدول',
  now()
where not exists (
  select 1 from public.doc_templates
  where doc_type = 'bulletin_paie' and status = 'approved' and note = 'عناوين الجداول داخل حدود الجدول'
);

commit;
