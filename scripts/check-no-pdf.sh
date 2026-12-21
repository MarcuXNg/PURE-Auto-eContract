#!/bin/sh
# Pre-commit guard: real contracts must never be committed. Only fake fixtures under test/fixtures/ are allowed.
bad=$(git diff --cached --name-only --diff-filter=ACM | grep -iE '\.pdf$' | grep -v '^test/fixtures/' || true)
if [ -n "$bad" ]; then
  echo "⛔ Không được commit file PDF ngoài test/fixtures/ (có thể là hợp đồng thật):"
  echo "$bad"
  exit 1
fi
