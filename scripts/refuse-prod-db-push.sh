#!/usr/bin/env bash
# Refuse a database push when the linked project is production.
set -euo pipefail
ref="${SUPABASE_PROJECT_REF:-}"
if [[ "$ref" == "ykjqtprxgvdgkwzqxjky" ]]; then
  echo "Refus : db push vers la production est interdit. Utiliser le projet Staging."
  exit 1
fi
if grep -R --include='*.yml' -nE 'supabase[[:space:]]+db[[:space:]]+push' .github/workflows; then
  echo "Un workflow ne doit pas pousser la base."
  exit 1
fi
echo "Aucun push de base en production dans la CI."
