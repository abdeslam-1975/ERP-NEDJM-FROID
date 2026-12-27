#!/usr/bin/env bash
# Refuse a database push when the linked project is production.
set -euo pipefail
ref="${SUPABASE_PROJECT_REF:-}"
if [[ "$ref" == "ykjqtprxgvdgkwzqxjky" ]]; then
  echo "Refus : db push vers la production est interdit. Utiliser le projet Staging."
  exit 1
fi
echo "Projet lié : ${ref:-inconnu}. Poursuivre seulement s'il s'agit du Staging."
