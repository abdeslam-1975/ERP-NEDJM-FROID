-- The CACOBATPH footer (congés payés and the two intempéries columns) stays off a payslip
-- whose amount is zero. A filled legal rate no longer keeps the column visible.

update public.doc_templates
set html = regexp_replace(
  regexp_replace(
    regexp_replace(
      html,
      'data-if="rates\.caco_pct > 0 \|\| cacobatph > 0"',
      'data-if="cacobatph"',
      'g'
    ),
    'data-if="rates\.intemp_sal_pct > 0 \|\| intemperies_employee > 0"',
    'data-if="intemperies_employee"',
    'g'
  ),
  'data-if="rates\.intemp_pat_pct > 0 \|\| intemperies_employer > 0"',
  'data-if="intemperies_employer"',
  'g'
)
where doc_type = 'bulletin_paie';

update public.doc_templates
set html = replace(replace(replace(replace(replace(replace(
  html,
  '<th>Congés P ', '<th data-if="cacobatph">Congés P '),
  '<th>Intemp. Sal ', '<th data-if="intemperies_employee">Intemp. Sal '),
  '<th>Intemp. Pat ', '<th data-if="intemperies_employer">Intemp. Pat '),
  '<td class="r" data-field="cacobatph"', '<td class="r" data-if="cacobatph" data-field="cacobatph"'),
  '<td class="r" data-field="intemperies_employee"', '<td class="r" data-if="intemperies_employee" data-field="intemperies_employee"'),
  '<td class="r" data-field="intemperies_employer"', '<td class="r" data-if="intemperies_employer" data-field="intemperies_employer"')
where doc_type = 'bulletin_paie'
  and position('data-if="cacobatph"' in html) = 0;
