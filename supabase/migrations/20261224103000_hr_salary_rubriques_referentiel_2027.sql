-- Référentiel définitif des rubriques de paie, Hassi Messaoud, édition 2027.
-- Codes, libellés FR/AR, définitions et classe fiscale viennent du tableau.
-- Les rubriques déjà présentes gardent leur mode, leur niveau d'application, leur montant
-- et, pour les classes 5 déjà utilisées en paie (921, 922), leur classe actuelle.
-- Le code 400 (IFRI) devient 401, comme indiqué dans le référentiel, sans détacher ses valeurs.

begin;

-- L'ancien code 400 porte les valeurs de l'indemnité de région isolée. Le référentiel la place en 401.
update public.hr_salary_rubriques
set code = '401',
    sort_order = 401
where code = '400'
  and not exists (
    select 1 from public.hr_salary_rubriques existing where existing.code = '401'
  );

insert into public.hr_salary_rubriques (
  code, label_ar, label_fr, definition_fr, definition_ar,
  nature, unit, category, cotisable, taxable, apply_scope, default_amount, sort_order, is_active
) values
  ('101', 'الأجر الأساسي', 'Salaire de base', 'Rémunération principale du poste (Loi 90-11, art. 81). Ne peut être inférieure au SNMG.', 'الأجر الرئيسي المحدّد لتصنيف منصب العمل (لا يقل عن الأجر الوطني الأدنى المضمون).', 'indemnite', 'month', '1', true, true, 'site', 0, 101, true),
  ('102', 'أجر الساعات الإضافية', 'Rémun. heures supplémentaires', 'Heures au-delà de la durée légale (40 h/sem.) avec majorations légales (Loi 90-11, art. 31 & 32).', 'مقابل الساعات المنجزة خارج المدة القانونية (40 ساعة أسبوعياً) مع الزيادات القانونية.', 'indemnite', 'month', '1', true, true, 'site', 0, 102, true),
  ('103', 'تعويض العطلة / الاسترجاع', 'Ind. congé / récupération', 'Jours de repos compensateur liés au travail en rotation ou jour férié (Loi 90-11, art. 36).', 'تعويض عن أيام العطل المدفوعة أو أيام الاسترجاع مقابل العمل في أيام الراحة والأعياد.', 'indemnite', 'month', '1', true, true, 'site', 0, 103, true),
  ('104', 'تعويض العطلة السنوية', 'Indemnité de congé annuel', 'Congé légal rémunéré à raison de 2,5 j/mois travaillé (Loi 90-11, art. 41 & 52).', 'تعويض العطلة السنوية القانونية (يومان ونصف عمل عن كل شهر عمل فعلي).', 'indemnite', 'month', '1', true, true, 'site', 0, 104, true),
  ('105', 'تعويض الخبرة المهنية', 'Ind. expérience prof. (IEP)', 'Ancienneté et expérience acquise (Loi 90-11, art. 81 ; Convention collective).', 'تعويض دوري مقابل الأقدمية والخبرة المكتسبة وفق الاتفاقية الجماعية.', 'indemnite', 'month', '1', true, true, 'site', 0, 105, true),
  ('106', 'تعويض الضرر', 'Indemnité de nuisance', 'Conditions pénibles ou insalubres : bruit, poussière, chaleur, odeurs.', 'تعويض عن ظروف العمل غير المريحة أو المضرة بالصحة (ضجيج، غبار، حرارة، روائح).', 'indemnite', 'month', '1', true, true, 'site', 0, 106, true),
  ('107', 'تعويض المسؤولية', 'Indemnité de responsabilité', 'Encadrement d''équipe, prise de décision ou responsabilité financière/matérielle.', 'تعويض للمناصب التي تنطوي على اتخاذ قرارات أو تسيير فرق أو مسؤولية مالية ومادية.', 'indemnite', 'month', '1', true, true, 'site', 0, 107, true),
  ('108', 'تعويض الخطر', 'Indemnité de risque', 'Exposition avérée aux risques professionnels (mécaniques, électriques, chimiques).', 'تعويض للمناصب المعرّضة لمخاطر مهنية حقيقية (ميكانيكية، كهربائية، كيميائية).', 'indemnite', 'month', '1', true, true, 'site', 0, 108, true),
  ('110', 'منحة المداومة (العيد)', 'Prime de présence (Aïd)', 'Travail effectif et permanence sur site le jour de l''Aïd (IRG 10 %, CIDTA art. 104).', 'مكافأة عن العمل الفعلي والمداومة في الموقع يوم العيد (تخضع لـ IRG بنسبة 10%).', 'prime', 'month', '1', true, true, 'site', 0, 110, true),
  ('111', 'منحة العناية بالمركبة', 'Prime bonne conduite véhicule', 'Prime de motivation chauffeurs : propreté, sécurité et absence d''incident.', 'منحة تحفيزية للسائقين مقابل الحفاظ على نظافة المركبة وسلامتها وخلوها من الحوادث.', 'prime', 'month', '1', true, true, 'site', 0, 111, true),
  ('112', 'منحة نهاية المشروع', 'Prime de fin de chantier', 'Prime non mensuelle versée à la clôture du chantier sans absence (IRG 10 %, art. 104).', 'منحة غير شهرية تُصرف عند إتمام المشروع للملتزمين بالحضور دون غياب (IRG 10%).', 'prime', 'month', '1', true, true, 'site', 0, 112, true),
  ('201', 'امتياز معفى من الضريبة', 'Avantage exonéré d''IRG', 'Rubrique de réserve réservée exclusivement aux avantages exonérés d''IRG par un texte légal officiel.', 'بند احتياطي مخصّص حصراً للتعويضات أو الامتيازات المعفاة ضريبياً بنص رسمي.', 'indemnite', 'month', '2', true, false, 'site', 0, 201, true),
  ('301', 'تعويض القفة (أيام العمل)', 'Ind. panier jours travaillés', 'Indemnité forfaitaire de repas versée pour les jours effectivement travaillés (Décret 96-208).', 'تعويض جزافي للوجبة يُصرف عن أيام العمل الفعلية (المرسوم التنفيذي 96-208).', 'indemnite', 'month', '3', false, true, 'site', 0, 301, true),
  ('302', 'تعويض الاتساخ', 'Indemnité de salissure', 'Entretien et nettoyage des tenues de travail (Décret 96-208, art. 2). Soumis à l''IRG.', 'تعويض مخصّص لصيانة وتنظيف ملابس العمل (معفى من CNAS وخاضع للضريبة IRG).', 'indemnite', 'month', '3', false, true, 'site', 0, 302, true),
  ('303', 'تعويض النقل', 'Indemnité de transport', 'Déplacement domicile–travail sans transport assuré par l''employeur (Décret 96-208).', 'تعويض التنقل بين المسكن ومكان العمل عند عدم توفير المؤسسة لوسيلة نقل.', 'indemnite', 'month', '3', false, true, 'site', 0, 303, true),
  ('304', 'تعويض استعمال السيارة', 'Ind. util. véhicule (IUVP)', 'Utilisation forfaitaire du véhicule personnel pour des besoins professionnels (Décret 96-208).', 'تعويض جزافي للعامل الذي يستعمل سيارته الخاصة لأغراض مهنية.', 'indemnite', 'month', '3', false, true, 'site', 0, 304, true),
  ('305', 'تعويض الهاتف الجزافي', 'Ind. forfaitaire téléphone', 'Prise en charge forfaitaire des frais de communications téléphoniques professionnelles.', 'تكفّل جزافي بمصاريف الاتصالات الهاتفية المهنية.', 'indemnite', 'month', '3', false, true, 'site', 0, 305, true),
  ('306', 'تعويض الأدوات الشخصية', 'Indemnité d''outillage', 'Utilisation ou entretien d''outils de travail personnels sur le terrain (Décret 96-208).', 'تعويض عن استعمال أو صيانة أدوات العمل الشخصية في الميدان.', 'indemnite', 'month', '3', false, true, 'site', 0, 306, true),
  ('307', 'تعويض الصندوق', 'Indemnité de caisse', 'Risques liés au maniement de fonds par le caissier (selon convention collective).', 'تعويض مخاطر تسيير النقد لأمين الصندوق (وفق الاتفاقية الجماعية).', 'indemnite', 'month', '3', false, true, 'site', 0, 307, true),
  ('401', 'تعويض المنطقة المعزولة', 'Ind. région isolée (IFRI)', 'Ex-code 400. Zones isolées, rotation & hébergement. Plafond exonéré IRG : 70 % du SB (CIDTA, art. 68).', 'للمناطق المعزولة ونظام التناوب والإيواء (سقف الإعفاء الضريبي 70% من الأجر الأساسي).', 'indemnite', 'month', '4', false, false, 'site', 0, 401, true),
  ('402', 'مصاريف التناوب والتنقل', 'Frais de relève / rotation', 'Transport et repas durant le voyage de relève aller/retour sur justificatifs.', 'يغطي تنقل وإطعام العامل خلال رحلة التناوب والعودة.', 'remboursement', 'month', '4', false, false, 'site', 0, 402, true),
  ('403', 'مصاريف العبور والإقامة', 'Frais de transit / séjour', 'Frais de transit, hôtel et repas durant le trajet vers le site ou le retour.', 'يغطي مصاريف العبور والمبيت والوجبات أثناء الرحلة إلى الموقع أو العودة منه.', 'remboursement', 'month', '4', false, false, 'site', 0, 403, true),
  ('404', 'منحة وفاة العامل', 'Allocation de décès', 'Aide sociale exceptionnelle versée aux ayants droit du salarié décédé (Décret 96-208, art. 3).', 'إعانة اجتماعية استثنائية تُصرف لذوي حقوق العامل المتوفى.', 'indemnite', 'month', '4', false, false, 'site', 0, 404, true),
  ('405', 'المنح العائلية', 'Allocations familiales', 'Prestations familiales légales exonérées CNAS & IRG (CIDTA, art. 68).', 'التعويضات العائلية القانونية المعفاة كلياً من الاشتراك والضريبة.', 'indemnite', 'month', '4', false, false, 'site', 0, 405, true),
  ('406', 'تعويض الأجر الوحيد', 'Indemnité salaire unique', 'Allocation familiale pour conjoint sans revenu salarié (CIDTA, art. 68).', 'تعويض عائلي يُمنح للعامل الذي لا يزاول زوجه نشاطاً مأجوراً.', 'indemnite', 'month', '4', false, false, 'site', 0, 406, true),
  ('407', 'مصاريف المهمة', 'Frais de mission', 'Remboursement transport, hôtel et repas sur ordre de mission officiel (Décret 96-208).', 'استرجاع مصاريف التنقل والمبيت والإطعام بموجب أمر بمهمة رسمي.', 'remboursement', 'month', '4', false, false, 'site', 0, 407, true),
  ('408', 'منحة التمدرس', 'Prime de scolarité', 'Allocation sociale familiale versée à la rentrée scolaire en septembre (CIDTA, art. 68).', 'منحة اجتماعية عائلية تُصرف بمناسبة الدخول المدرسي في سبتمبر.', 'prime', 'month', '4', false, false, 'site', 0, 408, true),
  ('409', 'منحة الزواج / الولادة', 'Prime de mariage / naissance', 'Allocations à caractère social et familial versées à l''occasion de l''événement.', 'منح ذات طابع اجتماعي وعائلي تُصرف عند وقوع الحدث.', 'prime', 'month', '4', false, false, 'site', 0, 409, true),
  ('410', 'إعانة وفاة أحد الأقارب', 'Aide décès d''un proche', 'Aide sociale exceptionnelle versée au salarié lors du décès d''un membre de sa famille.', 'إعانة اجتماعية استثنائية تُمنح للعامل عند وفاة أحد أفراد أسرته.', 'indemnite', 'month', '4', false, false, 'site', 0, 410, true),
  ('411', 'تعويض التسريح', 'Indemnité de licenciement', 'Indemnité légale de fin de contrat pour motif non disciplinaire (Loi 90-11).', 'تعويض قانوني يُصرف عند إنهاء علاقة العمل لأسباب غير تأديبية.', 'indemnite', 'month', '4', false, false, 'site', 0, 411, true),
  ('412', 'منحة التقاعد', 'Ind. départ à la retraite', 'Indemnité exceptionnelle versée lors du départ légal à la retraite.', 'منحة استثنائية تُصرف للعامل عند إحالته القانونية على التقاعد.', 'indemnite', 'month', '4', false, false, 'site', 0, 412, true),
  ('415', 'إعانة اجتماعية (عيد / رمضان)', 'Aide sociale (Aïd / Ramadan)', 'Fonds des œuvres sociales ; versée à l''ensemble du personnel sur PV de délibération officiel.', 'صندوق الخدمات الاجتماعية؛ تُصرف للجميع بموجب محضر مداولة رسمي.', 'indemnite', 'month', '4', false, false, 'site', 0, 415, true),
  ('921', 'مصاريف مهمة مؤجلة', 'Frais de mission différés', 'Régularisation de frais de mission non versés lors du mois de leur exécution.', 'تسوية مصاريف مهمة لم تُصرف في شهر إنجازها.', 'indemnite', 'month', '4', false, false, 'site', 0, 921, true),
  ('922', 'تعديل مصاريف المهمة', 'Rappel frais de mission', 'Versement de rappels ou d''écarts de régularisation sur des frais de mission antérieurs.', 'صرف مخلفات أو فروقات تسوية لمصاريف مهمة سابقة.', 'rappel', 'month', '4', false, false, 'site', 0, 922, true)
on conflict (code) do update set
  label_ar = excluded.label_ar,
  label_fr = excluded.label_fr,
  definition_fr = excluded.definition_fr,
  definition_ar = excluded.definition_ar,
  sort_order = excluded.sort_order,
  category = case
    when public.hr_salary_rubriques.category = '5' then public.hr_salary_rubriques.category
    else excluded.category
  end,
  cotisable = case
    when public.hr_salary_rubriques.category = '5' then public.hr_salary_rubriques.cotisable
    else excluded.cotisable
  end,
  taxable = case
    when public.hr_salary_rubriques.category = '5' then public.hr_salary_rubriques.taxable
    else excluded.taxable
  end;

commit;
