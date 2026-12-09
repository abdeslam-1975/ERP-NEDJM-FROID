-- Corpus of the labour texts the establishment follows, with the official wording where it was read,
-- and a queue: a newly detected labour text is shown to the HR administrator, who reads it and then ratifies it.
-- Ratification records the reading. It does not change a payroll value.

begin;

insert into public.sys_screens (code, path, module, label_fr, label_ar, sort_order) values
  ('hr_statute_review', '/rh/legal/cadre', 'rh',
   'Textes de travail · consulter le corpus (lire), prendre connaissance et ratifier une mise à jour (modifier)',
   'النصوص الواجبة · الاطلاع والمصادقة', 218)
on conflict (code) do nothing;

insert into public.sys_permissions (role_id, screen_id, can_create, can_read, can_update, can_delete, can_print, can_export)
select r.id, s.id, false, true, true, false, true, false
from public.sys_roles r
cross join public.sys_screens s
where s.code = 'hr_statute_review'
  and r.code in ('SUPER_ADMIN', 'ADMIN_RH')
on conflict (role_id, screen_id) do nothing;

create table if not exists public.hr_statute_articles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{3,40}$'),
  instrument text not null check (char_length(btrim(instrument)) between 3 and 160),
  reference text not null check (char_length(btrim(reference)) between 3 and 240),
  article text not null check (char_length(btrim(article)) between 1 and 40),
  body text not null check (char_length(btrim(body)) between 20 and 4000),
  source_url text check (source_url is null or (source_url ~ '^https://[^\s]+$' and char_length(source_url) <= 500)),
  wording text not null check (wording in ('OFFICIAL', 'PUBLISHED')),
  sort_order integer not null default 0
);

create table if not exists public.hr_statute_updates (
  id uuid primary key default gen_random_uuid(),
  watch_item_id uuid unique references public.ref_watch_items(id),
  title text not null check (char_length(btrim(title)) between 1 and 300),
  url text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  keywords text[] not null default '{}',
  status text not null default 'PENDING' check (status in ('PENDING', 'RATIFIED', 'SET_ASIDE')),
  consulted_by uuid references public.sys_users(id),
  consulted_at timestamptz,
  ratified_by uuid references public.sys_users(id),
  ratified_at timestamptz,
  set_aside_reason text,
  created_at timestamptz not null default now(),
  constraint hr_statute_updates_consult_chk check ((consulted_at is null) = (consulted_by is null)),
  constraint hr_statute_updates_ratify_chk check (
    (status <> 'RATIFIED' or (ratified_at is not null and ratified_by is not null and consulted_at is not null))
    and (status <> 'PENDING' or ratified_at is null)
    and (status <> 'SET_ASIDE' or char_length(btrim(coalesce(set_aside_reason, ''))) between 5 and 300)
  )
);

create index if not exists hr_statute_updates_pending_idx on public.hr_statute_updates (created_at desc) where status = 'PENDING';

alter table public.hr_statute_articles enable row level security;
alter table public.hr_statute_updates enable row level security;
revoke all on public.hr_statute_articles from anon, authenticated;
revoke all on public.hr_statute_updates from anon, authenticated;

create or replace function public.hr_statute_can_ratify()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.erp_has_perm('hr_statute_review', 'update'::public.rbac_action, null);
$$;

create or replace function public.hr_statute_session(p_ratify boolean)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.sys_user_is_active(v_uid) then
    raise exception 'Session requise.' using errcode = 'insufficient_privilege';
  end if;
  if p_ratify and not public.hr_statute_can_ratify() then
    raise exception 'La ratification est réservée à l''administrateur des ressources humaines.' using errcode = 'insufficient_privilege';
  end if;
  return v_uid;
end;
$$;

create or replace function public.hr_statute_articles_list()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'code', code, 'instrument', instrument, 'reference', reference,
    'article', article, 'body', body, 'source_url', source_url, 'wording', wording
  ) order by sort_order), '[]'::jsonb)
  from public.hr_statute_articles
  where public.sys_user_is_active(auth.uid());
$$;

create or replace function public.hr_statute_updates_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.hr_statute_can_ratify() then
    return '[]'::jsonb;
  end if;
  perform public.hr_statute_session(false);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'title', title, 'url', url, 'keywords', keywords, 'status', status,
      'consulted_at', consulted_at, 'ratified_at', ratified_at, 'created_at', created_at
    ) order by created_at desc)
    from public.hr_statute_updates
    where status = 'PENDING' or ratified_at > now() - interval '30 days'
  ), '[]'::jsonb);
end;
$$;

create or replace function public.hr_statute_consult(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.hr_statute_session(true);
begin
  update public.hr_statute_updates set consulted_by = v_uid, consulted_at = now()
  where id = p_id and status = 'PENDING' and consulted_at is null;
end;
$$;

create or replace function public.hr_statute_ratify(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.hr_statute_session(true);
begin
  update public.hr_statute_updates set
    status = 'RATIFIED', ratified_by = v_uid, ratified_at = now()
  where id = p_id and status = 'PENDING' and consulted_at is not null;
  if not found then
    raise exception 'Consultez le texte avant de le ratifier.' using errcode = 'check_violation';
  end if;
end;
$$;

create or replace function public.hr_statute_set_aside(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.hr_statute_session(true);
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if char_length(v_reason) not between 5 and 300 then
    raise exception 'Motif requis pour écarter le texte (5 à 300 caractères).' using errcode = 'check_violation';
  end if;
  update public.hr_statute_updates set
    status = 'SET_ASIDE', set_aside_reason = v_reason,
    consulted_by = coalesce(consulted_by, v_uid), consulted_at = coalesce(consulted_at, now())
  where id = p_id and status = 'PENDING';
  if not found then
    raise exception 'Texte introuvable ou déjà traité.' using errcode = 'check_violation';
  end if;
end;
$$;

-- Called at the end of a watch run. New relevant labour links become a ratification file and an in-app notice.
create or replace function public.hr_statute_enqueue(p_run uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and not public.erp_has_perm('legal_watch', 'create'::public.rbac_action, null) then
    raise exception 'File de ratification réservée à la veille.' using errcode = 'insufficient_privilege';
  end if;
  with inserted as (
    insert into public.hr_statute_updates (watch_item_id, title, url, keywords)
    select i.id, left(coalesce(nullif(btrim(i.title), ''), i.url), 300), i.url, i.keywords
    from public.ref_watch_items i
    where i.run_id = p_run and i.relevant and not i.baseline and i.status = 'NEW'
      and i.url ~ '^https://[^\s]+$' and char_length(i.url) <= 500
      and not exists (select 1 from public.hr_statute_updates u where u.watch_item_id = i.id)
    returning id, title, url, keywords
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'url', url, 'keywords', keywords)), '[]'::jsonb)
  into v_rows from inserted;
  if jsonb_array_length(v_rows) > 0 then
    perform public.sys_notify(
      'LEGAL_WATCH',
      format('Texte de travail à ratifier (%s)', jsonb_array_length(v_rows)),
      'Un texte détecté attend la consultation puis la ratification de l''administrateur des ressources humaines. Aucun effet avant cette ratification.',
      '/rh/legal/cadre',
      null,
      'hr_statute_review',
      null
    );
  end if;
  return v_rows;
end;
$$;

revoke all on function public.hr_statute_can_ratify() from public, anon;
revoke all on function public.hr_statute_session(boolean) from public, anon, authenticated;
grant execute on function public.hr_statute_can_ratify() to authenticated;
grant execute on function public.hr_statute_articles_list() to authenticated;
grant execute on function public.hr_statute_updates_list() to authenticated;
grant execute on function public.hr_statute_consult(uuid) to authenticated;
grant execute on function public.hr_statute_ratify(uuid) to authenticated;
grant execute on function public.hr_statute_set_aside(uuid, text) to authenticated;
grant execute on function public.hr_statute_enqueue(uuid) to authenticated, service_role;

-- Official articles read from the published texts. PUBLISHED rows restate the issuing body's own notice, not a reconstructed decree.
insert into public.hr_statute_articles (code, instrument, reference, article, body, source_url, wording, sort_order) values
('L9011-75', 'Loi n° 90-11 du 21 avril 1990 relative aux relations de travail',
 'Loi n° 90-11 du 21 avril 1990', '75',
 $a$Dans les organismes employeurs occupant vingt (20) travailleurs et plus, l'employeur est tenu d'élaborer un règlement intérieur et de le soumettre pour avis aux organes de participation ou, à défaut, aux représentants des travailleurs avant sa mise en oeuvre.$a$,
 null, 'OFFICIAL', 10),
('L9011-76', 'Loi n° 90-11 du 21 avril 1990 relative aux relations de travail',
 'Loi n° 90-11 du 21 avril 1990', '76',
 $a$Dans les organismes employeurs occupant moins de vingt (20) travailleurs, l'employeur peut élaborer un règlement intérieur selon les spécificités des activités. La nature de ces activités est fixée par voie réglementaire.$a$,
 null, 'OFFICIAL', 20),
('L9011-77', 'Loi n° 90-11 du 21 avril 1990 relative aux relations de travail',
 'Loi n° 90-11 du 21 avril 1990', '77',
 $a$Le règlement intérieur est un document par lequel l'employeur fixe obligatoirement les règles relatives à l'organisation technique du travail, à l'hygiène, à la sécurité et à la discipline. Dans le domaine disciplinaire, le règlement intérieur fixe la qualification des fautes professionnelles, les degrés des sanctions correspondantes et les procédures de mise en oeuvre.$a$,
 null, 'OFFICIAL', 30),
('L9011-78', 'Loi n° 90-11 du 21 avril 1990 relative aux relations de travail',
 'Loi n° 90-11 du 21 avril 1990', '78',
 $a$Les clauses du règlement intérieur qui supprimeraient ou limiteraient les droits des travailleurs tels qu'ils résultent des lois, des règlements et des conventions ou accords collectifs en vigueur sont nulles et de nul effet.$a$,
 null, 'OFFICIAL', 40),
('L9011-79', 'Loi n° 90-11 du 21 avril 1990 relative aux relations de travail',
 'Loi n° 90-11 du 21 avril 1990', '79',
 $a$Le règlement intérieur prévu à l'article 75 ci-dessus est déposé auprès de l'inspection du travail territorialement compétente pour approbation de conformité avec la législation et la réglementation du travail dans un délai de huit (8) jours. Le règlement intérieur prend effet dès son dépôt auprès du greffe du travail territorialement compétent. Il lui est assuré par l'employeur une large publicité en direction des travailleurs concernés.$a$,
 null, 'OFFICIAL', 50),
('L8807-3', 'Loi n° 88-07 du 26 janvier 1988 relative à l''hygiène, à la sécurité et à la médecine du travail',
 'Loi n° 88-07 du 26 janvier 1988, Journal officiel n° 4 du 27 janvier 1988', '3',
 $a$L'organisme employeur est tenu d'assurer l'hygiène et la sécurité aux travailleurs.$a$,
 'https://www.mtess.gov.dz/fr/loi-n-88-07-du-26-janvier-1988-relative-a-lhygiene-a-la-securite-et-a-la-medecine-du-travail/', 'OFFICIAL', 60),
('L8807-6', 'Loi n° 88-07 du 26 janvier 1988 relative à l''hygiène, à la sécurité et à la médecine du travail',
 'Loi n° 88-07 du 26 janvier 1988, Journal officiel n° 4 du 27 janvier 1988', '6',
 $a$En fonction de la nature de l'activité et des risques, le travailleur doit bénéficier des vêtements spéciaux, équipements et dispositifs individuels de protection d'une efficacité reconnue.$a$,
 'https://www.mtess.gov.dz/fr/loi-n-88-07-du-26-janvier-1988-relative-a-lhygiene-a-la-securite-et-a-la-medecine-du-travail/', 'OFFICIAL', 70),
('L8807-7', 'Loi n° 88-07 du 26 janvier 1988 relative à l''hygiène, à la sécurité et à la médecine du travail',
 'Loi n° 88-07 du 26 janvier 1988 ; modalités : décret exécutif n° 91-05 du 19 janvier 1991, Journal officiel n° 4 du 23 janvier 1991', '7',
 $a$L'organisme employeur est tenu d'intégrer la sécurité des travailleurs dans le choix des techniques et technologies et dans l'organisation du travail. Les installations, les machines, mécanismes, appareils, outils et engins, matériels et tous moyens de travail doivent être appropriés aux travaux à effectuer et à la prévention des risques auxquels les travailleurs peuvent être exposés. Ils doivent faire l'objet de vérifications périodiques et de mesures d'entretien de nature à les maintenir en bon état de fonctionnement, en vue de garantir la sécurité du travail.$a$,
 'https://www.mtess.gov.dz/fr/loi-n-88-07-du-26-janvier-1988-relative-a-lhygiene-a-la-securite-et-a-la-medecine-du-travail/', 'OFFICIAL', 80),
('L8807-13', 'Loi n° 88-07 du 26 janvier 1988 relative à l''hygiène, à la sécurité et à la médecine du travail',
 'Loi n° 88-07 du 26 janvier 1988, Journal officiel n° 4 du 27 janvier 1988', '13',
 $a$La médecine du travail constitue une obligation de l'organisme employeur. Elle est à la charge de celui-ci.$a$,
 'https://www.mtess.gov.dz/fr/loi-n-88-07-du-26-janvier-1988-relative-a-lhygiene-a-la-securite-et-a-la-medecine-du-travail/', 'OFFICIAL', 90),
('L8314', 'Lois n° 83-11, 83-13 et 83-14 du 2 juillet 1983',
 'Loi n° 83-14 du 2 juillet 1983, articles 8 et 10, modifiée par la loi n° 04-17 du 10 novembre 2004', '8 et 10',
 $a$L'employeur déclare son activité à la CNAS dans les dix jours qui suivent le recrutement du premier travailleur, et demande l'affiliation de chaque salarié dans les dix jours de l'embauche, quelle que soit la nationalité, la durée ou la forme de la relation de travail. Le défaut de déclaration d'activité expose à une pénalité de 5 000 DA majorée de 20 % par mois de retard.$a$,
 'https://cnas.dz/en/employer/', 'PUBLISHED', 100),
('CACO-97', 'CACOBATPH — congés payés et chômage-intempéries',
 'Décret exécutif n° 97-45 du 4 février 1997 ; congés : décrets 97-48 et 98-212 ; intempéries : décrets 97-47 et 98-211 ; taux : décret 97-46', 'activité BTPH',
 $a$Toute activité du bâtiment, des travaux publics ou de l'hydraulique est assujettie. La déclaration d'activité est faite dans les dix jours du début d'activité. La cotisation congés payés est de 12,21 % à la charge exclusive de l'employeur. La cotisation chômage-intempéries est de 0,75 %, soit 0,375 % employeur et 0,375 % salarié. L'arrêt de chantier pour intempérie est déclaré à la caisse au plus tard 48 heures après l'arrêt.$a$,
 'https://www.cacobatph.dz/assujettissement/?lang=fr', 'PUBLISHED', 110),
('IRG-104', 'Impôt sur les traitements et salaire national minimum garanti',
 'Article 104 du code des impôts directs et taxes assimilées ; barème de la loi de finances 2022 tant qu''une valeur postérieure n''est pas approuvée', '104',
 $a$L'impôt sur les traitements est retenu à la source. Le barème et le SNMG appliqués sont les valeurs datées tenues dans Cotisations et impôts. Cette fiche ne reproduit pas l'article 104 : le texte opposable est celui du Journal officiel, et la valeur utilisée est celle qui a été approuvée dans l'ERP.$a$,
 null, 'PUBLISHED', 120)
on conflict (code) do nothing;

select set_config('ref.watch', 'on', true);
insert into public.ref_watch_keywords (keyword, folded)
select k, public.ref_ai_fold(k)
from unnest(array['travail', 'relations de travail', 'règlement intérieur', 'hygiène', 'médecine du travail', 'قانون العمل']) as k
on conflict (folded) do nothing;
select set_config('ref.watch', '', true);

-- Arabic wording read from the Journal officiel. The CNAS, CACOBATPH and IRG cards stay notices of the issuing body.
update public.hr_statute_articles set
  instrument = 'القانون رقم 90-11 المؤرخ في 21 أبريل 1990 المتعلق بعلاقات العمل',
  reference = 'القانون رقم 90-11 المؤرخ في 26 رمضان 1410 الموافق 21 أبريل 1990، الجريدة الرسمية عدد 17، أول شوال 1410',
  body = $ar$يجب على المستخدم في المؤسسات التي تشغل عشرين (20) عاملا فأكثر أن تعد نظاما داخليا وأن تعرضه على أجهزة المشاركة أو ممثلي العمال، في حالة عدم وجود هذه الأخيرة، لإبداء الرأي فيه قبل تطبيقه.$ar$
where code = 'L9011-75';
update public.hr_statute_articles set
  instrument = 'القانون رقم 90-11 المؤرخ في 21 أبريل 1990 المتعلق بعلاقات العمل',
  reference = 'القانون رقم 90-11 المؤرخ في 26 رمضان 1410 الموافق 21 أبريل 1990، الجريدة الرسمية عدد 17، أول شوال 1410',
  body = $ar$يمكن المستخدم في المؤسسات التي تشغل أقل من عشرين (20) عاملا أن يعد نظاما داخليا، حسب خصوصيات الأنشطة الممارسة. تحدد طبيعة هذه الأنشطة عن طريق التنظيم.$ar$
where code = 'L9011-76';
update public.hr_statute_articles set
  instrument = 'القانون رقم 90-11 المؤرخ في 21 أبريل 1990 المتعلق بعلاقات العمل',
  reference = 'القانون رقم 90-11 المؤرخ في 26 رمضان 1410 الموافق 21 أبريل 1990، الجريدة الرسمية عدد 17، أول شوال 1410',
  body = $ar$النظام الداخلي هو وثيقة مكتوبة يحدد فيها المستخدم لزوما، القواعد المتعلقة بالتنظيم التقني للعمل والوقاية الصحية والأمن والانضباط. يحدد النظام الداخلي، في المجال التأديبي، طبيعة الأخطاء المهنية ودرجات العقوبات المطابقة وإجراءات التنفيذ.$ar$
where code = 'L9011-77';
update public.hr_statute_articles set
  instrument = 'القانون رقم 90-11 المؤرخ في 21 أبريل 1990 المتعلق بعلاقات العمل',
  reference = 'القانون رقم 90-11 المؤرخ في 26 رمضان 1410 الموافق 21 أبريل 1990، الجريدة الرسمية عدد 17، أول شوال 1410',
  body = $ar$تعد الشروط الواردة في النظام الداخلي، التي قد تلغي حقوق العمال أو تحد منها، كما تنص عليها القوانين والاتفاقيات الجماعية المعمول بها، لاغية وعديمة المفعول.$ar$
where code = 'L9011-78';
update public.hr_statute_articles set
  instrument = 'القانون رقم 90-11 المؤرخ في 21 أبريل 1990 المتعلق بعلاقات العمل',
  reference = 'القانون رقم 90-11 المؤرخ في 26 رمضان 1410 الموافق 21 أبريل 1990، الجريدة الرسمية عدد 17، أول شوال 1410',
  body = $ar$يودع النظام الداخلي، المنصوص عليه في المادة 75 أعلاه، لدى مفتشية العمل المختصة إقليميا للمصادقة على مطابقته للتشريع والتنظيم المتعلقين بالعمل في أجل ثمانية (8) أيام. يسري مفعول النظام الداخلي فور إيداعه لدى كتابة الضبط للمحكمة المختصة إقليميا. ويضمن له المستخدم إشهارا واسعا في أوساط العمال المعنيين.$ar$
where code = 'L9011-79';

update public.hr_statute_articles set
  instrument = 'القانون رقم 88-07 المؤرخ في 26 يناير 1988 المتعلق بالوقاية الصحية والأمن وطب العمل',
  reference = 'القانون رقم 88-07 المؤرخ في 7 جمادى الثانية 1408 الموافق 26 يناير 1988، الجريدة الرسمية عدد 4 في 27 يناير 1988',
  body = $ar$يتعين على المؤسسة المستخدمة ضمان الوقاية الصحية والأمن للعمال.$ar$,
  source_url = 'https://www.joradp.dz/FTP/jo-arabe/1988/A1988004.pdf'
where code = 'L8807-3';
update public.hr_statute_articles set
  instrument = 'القانون رقم 88-07 المؤرخ في 26 يناير 1988 المتعلق بالوقاية الصحية والأمن وطب العمل',
  reference = 'القانون رقم 88-07 المؤرخ في 7 جمادى الثانية 1408 الموافق 26 يناير 1988، الجريدة الرسمية عدد 4 في 27 يناير 1988',
  body = $ar$يجب أن توفر للعامل الألبسة الخاصة والتجهيزات والمعدات الفردية ذات الفعالية المعترف بها، من أجل الحماية، وذلك حسب طبيعة النشاط والأخطار.$ar$,
  source_url = 'https://www.joradp.dz/FTP/jo-arabe/1988/A1988004.pdf'
where code = 'L8807-6';
update public.hr_statute_articles set
  instrument = 'القانون رقم 88-07 المؤرخ في 26 يناير 1988 المتعلق بالوقاية الصحية والأمن وطب العمل',
  reference = 'القانون رقم 88-07 المؤرخ في 7 جمادى الثانية 1408 الموافق 26 يناير 1988، الجريدة الرسمية عدد 4 في 27 يناير 1988. كيفيات التطبيق: المرسوم التنفيذي رقم 91-05 المؤرخ في 19 يناير 1991، الجريدة الرسمية عدد 4 في 23 يناير 1991',
  body = $ar$يتعين على المؤسسة المستخدمة مراعاة أمن العمال في اختيار التقنيات والتكنولوجيا وكذا في تنظيم العمل. يجب أن تكون التجهيزات والآلات والآليات والأجهزة والأدوات وكل وسائل العمل مناسبة للأشغال الواجب إنجازها ولضرورة الاحتياط من الأخطار التي قد يتعرض لها العمال. يجب أن تكون موضوع رقابة دورية وصيانة من شأنها الحفاظ على حسن سيرها وذلك من أجل ضمان الأمن في وسط العمل. تحدد كيفيات تطبيق هذه المادة عن طريق التنظيم.$ar$,
  source_url = 'https://www.joradp.dz/FTP/jo-arabe/1988/A1988004.pdf'
where code = 'L8807-7';
update public.hr_statute_articles set
  instrument = 'القانون رقم 88-07 المؤرخ في 26 يناير 1988 المتعلق بالوقاية الصحية والأمن وطب العمل',
  reference = 'القانون رقم 88-07 المؤرخ في 7 جمادى الثانية 1408 الموافق 26 يناير 1988، الجريدة الرسمية عدد 4 في 27 يناير 1988',
  body = $ar$يعد طب العمل التزاما يلقى على عاتق المؤسسة المستخدمة ويجب عليها التكفل به.$ar$,
  source_url = 'https://www.joradp.dz/FTP/jo-arabe/1988/A1988004.pdf'
where code = 'L8807-13';

update public.hr_statute_articles set
  instrument = 'القوانين رقم 83-11 و83-13 و83-14 المؤرخة في 2 يوليو 1983',
  reference = 'القانون رقم 83-14 المؤرخ في 2 يوليو 1983، المواد 6 و7 و10، المعدل بالقانون رقم 04-17 المؤرخ في 10 نوفمبر 2004',
  article = '6 و7 و10',
  body = $ar$المادة 6: يتعين على أصحاب العمل المكلفين أن يوجهوا إلى هيئة الضمان الاجتماعي المختصة تصريحا بالنشاط في ظرف عشرة (10) أيام الموالية للشروع في ممارسة النشاط. المادة 7: يترتب على عدم التصريح بالنشاط دفع غرامة قدرها خمسة آلاف دينار (5.000 دج) تضاف إليها نسبة 20% عن كل شهر من التأخير، وتوقعها الهيئة وتحصلها. المادة 10: يجب على أصحاب العمل أن يوجهوا طلب انتساب المستفيدين من الضمان الاجتماعي في ظرف العشرة (10) أيام التي تلي توظيف العامل.$ar$,
  source_url = 'https://cnas.dz/%d8%a7%d9%84%d9%85%d8%b3%d8%aa%d8%ae%d8%af%d9%85%d9%8a%d9%86/',
  wording = 'OFFICIAL'
where code = 'L8314';

update public.hr_statute_articles set
  instrument = 'كاكوباتف — العطل المدفوعة والبطالة الناجمة عن سوء الأحوال الجوية',
  reference = 'المرسوم التنفيذي رقم 97-45 المؤرخ في 4 فبراير 1997. العطل: المرسومان 97-48 و98-212. سوء الأحوال الجوية: المرسومان 97-47 و98-211. النسب: المرسوم 97-46',
  article = 'التصريح بالنشاط',
  body = $ar$التصريح بالنشاط يرسّم الانتساب الإجباري للمستخدم إلى الصندوق، ويجب أن يقدَّم خلال الأيام العشرة الموالية لبداية نشاط المؤسسة. كل نشاط في البناء أو الأشغال العمومية أو الري خاضع للصندوق. اشتراك العطل المدفوعة 12,21% على عاتق المستخدم وحده. اشتراك البطالة الناجمة عن سوء الأحوال الجوية 0,75%، أي 0,375% على المستخدم و0,375% على العامل. يُصرَّح بتوقف الورشة بسبب سوء الأحوال الجوية لدى الصندوق في أجل 48 ساعة من التوقف.$ar$,
  source_url = 'https://www.cacobatph.dz/%d8%a7%d9%84%d8%aa%d8%b5%d8%b1%d9%8a%d8%ad-%d8%a8%d8%a7%d9%84%d9%86%d8%b4%d8%a7%d8%b7/'
where code = 'CACO-97';

update public.hr_statute_articles set
  instrument = 'الضريبة على الدخل الإجمالي والأجر الوطني الأدنى المضمون',
  reference = 'المادة 104 من قانون الضرائب المباشرة والرسوم المماثلة. السلم هو سلم قانون المالية لسنة 2022 إلى أن تُعتمد قيمة لاحقة',
  body = $ar$تُقتطع الضريبة على الرواتب من المنبع. السلم والأجر الوطني الأدنى المضمون المطبّقان هما القيمتان المؤرختان المعتمدتان في الاشتراكات والضرائب. هذه البطاقة لا تنسخ المادة 104. النص الملزم هو نص الجريدة الرسمية، والقيمة المستعملة هي القيمة التي اعتُمدت في المنظومة.$ar$
where code = 'IRG-104';

update public.hr_statute_articles
set source_url = 'https://www.joradp.dz/FTP/jo-arabe/1990/A1990017.pdf'
where code like 'L9011-%';

commit;

notify pgrst, 'reload schema';
