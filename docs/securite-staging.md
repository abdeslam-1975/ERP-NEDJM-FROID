# Staging et migrations

La production reste le projet `ykjqtprxgvdgkwzqxjky`. Aucune migration de ce dépôt ne doit être poussée directement dessus.

## Projet Staging

Créer un second projet Supabase, distinct de la production, dans la même région. Y appliquer les migrations avec la CLI liée à ce projet Staging uniquement.

Dans GitHub, les secrets `STAGING_SUPABASE_URL` et `STAGING_SUPABASE_ANON_KEY` alimentent la CI. Ils ne doivent pas contenir les clés de production.

Dans Vercel, l'environnement Preview doit pointer vers le projet Staging. La production Vercel reste sur le projet actuel.

## Auth à régler dans le dashboard Staging, puis en production après validation

- Désactiver l'inscription publique.
- Longueur minimale des mots de passe : 12.
- Activer TOTP (enrôlement et vérification).

Les comptes SUPER_ADMIN, ADMIN_RH, ADMIN_FINANCE et GERANT doivent enrôler TOTP à la première connexion après activation. Sans TOTP activé sur le projet, ces comptes restent bloqués sur `/compte/mfa`.

## Application des migrations

```bash
# Staging seulement
supabase link --project-ref <ref-staging>
supabase db push
```

Ne pas lancer `supabase db push` tant que le projet lié est la production.
