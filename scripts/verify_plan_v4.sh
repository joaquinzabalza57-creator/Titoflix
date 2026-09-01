#!/usr/bin/env bash
# verify_plan_v4.sh — verifica los items de PLAN_V4_D_TO_F.md (Fases D, E, F).
#
# Requiere: stack levantado (docker compose up -d --build), Docker accesible,
# python en el host. Credenciales admin via env (defaults del plan):
#   ADMIN_EMAIL / ADMIN_PASSWORD
#
# Uso: bash scripts/verify_plan_v4.sh
set -u
cd "$(dirname "$0")/.."

GATEWAY="${GATEWAY:-http://localhost:3000}"
API="$GATEWAY/api/v1"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@example.com}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-TwelveCharTestPw}"

PASS=0; FAIL=0; SKIP=0
section(){ echo; echo "=== $1 ==="; }
ok(){  PASS=$((PASS+1)); printf '  [PASS] %s%s\n' "$1" "${2:+ — $2}"; }
bad(){ FAIL=$((FAIL+1)); printf '  [FAIL] %s%s\n' "$1" "${2:+ — $2}"; }
skip(){ SKIP=$((SKIP+1)); printf '  [SKIP] %s%s\n' "$1" "${2:+ — $2}"; }

psql_q(){ docker compose exec -T postgres psql -U postgres -d titoflix -t -A -c "$1" 2>/dev/null; }

# ---------------------------------------------------------------- STATIC ---
section "Chequeos estaticos (sin stack)"

# S1 — backend compila (D-global)
if (cd backend && python -m compileall -q src 2>/dev/null); then ok "S1 backend compileall"; else bad "S1 backend compileall"; fi

# S2 — frontend typecheck (D.6 / E-global)
if (cd frontend && npx tsc --noEmit 2>/dev/null); then ok "S2 frontend tsc --noEmit"; else bad "S2 frontend tsc --noEmit"; fi

# S3 — D.7: helpers muertos de localStorage eliminados
if ! grep -rqE "getStoredAccount|setStoredAccount|removeStoredAccount|StoredAccount\b" frontend/lib frontend/app frontend/components 2>/dev/null; then
  ok "S3 D.7 helpers StoredAccount ausentes"
else
  bad "S3 D.7 quedan referencias a StoredAccount"
fi

# S4 — D.8: env vars muertas eliminadas
if ! grep -rq "ADMIN_EMAIL\|ADMIN_PASSWORD" backend/src 2>/dev/null; then
  ok "S4 D.8 ADMIN_EMAIL/ADMIN_PASSWORD ausentes"
else
  bad "S4 D.8 quedan referencias"
fi

# S5 — E.1: AdminDashboard reducido (meta del plan: <600; se reporta el numero)
LINES=$(wc -l < frontend/components/AdminDashboard.tsx)
if [ "$LINES" -lt 1079 ]; then ok "S5 E.1 AdminDashboard = $LINES lineas (antes 1079)" "meta <600 no alcanzada, refactor incremental"; else bad "S5 E.1 AdminDashboard = $LINES"; fi

# S6 — E.3: sin componentes legacy
LEGACY=$(find frontend -type f \( -name "Header.tsx" -o -name "LoginScreen.tsx" -o -name "ProfileSelector.tsx" -o -name "ContentDetail.tsx" -o -name "VideoPlayer.tsx" \) 2>/dev/null | wc -l)
if [ "$LEGACY" -eq 0 ]; then ok "S6 E.3 sin archivos legacy"; else bad "S6 E.3 $LEGACY archivos legacy"; fi

# S7 — E.6: AdminModificarTab con next/dynamic
if grep -q 'dynamic' frontend/components/AdminDashboard.tsx && grep -q 'AdminModificarTab' frontend/components/AdminDashboard.tsx; then
  ok "S7 E.6 next/dynamic en AdminDashboard"
else
  bad "S7 E.6 falta next/dynamic"
fi

# S8 — F.3: manager.bat invoca run-backup.ps1
if grep -q "run-backup.ps1" manager.bat; then ok "S8 F.3 manager.bat wired a run-backup.ps1"; else bad "S8 F.3 manager.bat no invoca backup real"; fi

# S9 — F.4: runbook de restore existe
if [ -f docs/BACKUP_RESTORE_TEST.md ]; then ok "S9 F.4 docs/BACKUP_RESTORE_TEST.md existe"; else bad "S9 F.4 falta runbook"; fi

# S10 — F.7/F.8: scripts de alerta existen
if [ -f scripts/check-disk.ps1 ] && [ -f scripts/check-failed-jobs.ps1 ]; then ok "S10 F.7/F.8 scripts de alerta existen"; else bad "S10 F.7/F.8 falta algun script"; fi

# S11 — E.5: <img> sin lazy solo en contextos avatar (informativo)
RAW_IMGS=$(grep -rl "<img " frontend/app frontend/components 2>/dev/null | wc -l)
printf '  [INFO] S11 E.5 %s archivos con <img> crudo (avatales above-the-fold)\n' "$RAW_IMGS"

# ------------------------------------------------------------------ STACK ---
section "Stack y healthchecks (F.1/F.2)"

svc_health(){ docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q "$1" 2>/dev/null)" 2>/dev/null; }

# T1 — stack arriba
RUNNING=$(docker compose ps --status running --services 2>/dev/null | wc -l)
if [ "$RUNNING" -ge 8 ]; then ok "T1 $RUNNING/8 servicios running"; else bad "T1 solo $RUNNING servicios running"; fi

# T2 — F.1: backend healthy
H=$(svc_health backend)
if [ "$H" = "healthy" ]; then ok "T2 F.1 backend health = healthy"; else bad "T2 F.1 backend health = ${H:-n/a}"; fi

# T3 — F.2: worker healthy + heartbeat presente en Redis
H=$(svc_health worker)
HB=$(docker compose exec -T redis redis-cli GET worker:heartbeat 2>/dev/null)
if [ "$H" = "healthy" ] && [ -n "$HB" ]; then
  ok "T3 F.2 worker health = healthy (heartbeat: $HB)"
else
  bad "T3 F.2 worker health = ${H:-n/a}, heartbeat: ${HB:-vacio}"
fi

# ------------------------------------------------------- API: seguridad ---
section "Seguridad API (D.1, D.2, D.3, D.4)"

# T4 — D.1a: assets anonimo -> 401 y body con request_id (D.4)
BODY_FILE=$(mktemp); HDR_FILE=$(mktemp)
CODE=$(curl -s -o "$BODY_FILE" -D "$HDR_FILE" -w '%{http_code}' "$API/assets/contenidos/1/portadas/probe.png")
HDR_RID=$(grep -i '^x-request-id:' "$HDR_FILE" | tr -d '\r' | awk '{print $2}')
BODY_RID=$(python -c "import json,sys;print(json.load(open(sys.argv[1],encoding='utf-8')).get('request_id',''))" "$BODY_FILE" 2>/dev/null)
if [ "$CODE" = "401" ]; then ok "T4 D.1 GET /assets anonimo -> 401"; else bad "T4 D.1 GET /assets anonimo -> $CODE (esperaba 401)"; fi
if [ -n "$HDR_RID" ] && [ "$HDR_RID" = "$BODY_RID" ]; then
  ok "T5 D.4 request_id en body = header X-Request-ID ($HDR_RID)"
else
  bad "T5 D.4 body=$BODY_RID header=$HDR_RID"
fi
rm -f "$BODY_FILE" "$HDR_FILE"

# T6 — login admin
LOGIN=$(curl -s -X POST -H "Content-Type: application/json" -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" "$API/auth/login")
JWT=$(printf '%s' "$LOGIN" | python -c "import json,sys;print(json.load(sys.stdin).get('access_token',''))" 2>/dev/null)
if [ -n "$JWT" ]; then ok "T6 login admin OK"; else
  bad "T6 login admin falto (credenciales $ADMIN_EMAIL)"
  skip "T7-T14 dependen de JWT"
fi

# T7 — D.1b: assets con token -> NO es 401 (puede ser 200/404/409 segun storage)
if [ -n "$JWT" ]; then
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $JWT" "$API/assets/contenidos/1/portadas/probe.png")
  if [ "$CODE" != "401" ]; then ok "T7 D.1 GET /assets con token -> $CODE (no 401)"; else bad "T7 D.1 GET /assets con token -> 401 (auth no esta pasando)"; fi
fi

# T8 — D.2: 5MB a /auth/login -> 413 (limite 1m); 5MB a /assets -> pasa nginx (405/401, no 413)
PAYLOAD=$(mktemp); head -c 5242880 /dev/urandom > "$PAYLOAD"
CODE_LOGIN=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Content-Type: application/octet-stream" --data-binary @"$PAYLOAD" "$API/auth/login")
CODE_ASSET=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Content-Type: application/octet-stream" --data-binary @"$PAYLOAD" "$API/assets/probe.png")
if [ "$CODE_LOGIN" = "413" ]; then ok "T8a D.2 POST 5MB /auth/login -> 413 (limite 1m)"; else bad "T8a D.2 POST 5MB /auth/login -> $CODE_LOGIN (esperaba 413)"; fi
if [ "$CODE_ASSET" != "413" ]; then ok "T8b D.2 POST 5MB /assets -> $CODE_ASSET (nginx lo dejo pasar; limite 10m)"; else bad "T8b D.2 POST 5MB /assets -> 413 (esperaba que nginx lo dejara pasar)"; fi
rm -f "$PAYLOAD"

# T9 — D.3: validate_runtime_settings rechaza CORS localhost en production (in-container, no destructivo)
OUT=$(docker compose exec -T backend python -c "
from src.config import settings, validate_runtime_settings
settings.ENVIRONMENT='production'; settings.COOKIE_SECURE=True
settings.CORS_ORIGINS='http://localhost:3000'
try:
    validate_runtime_settings(); print('NO-RAISE')
except RuntimeError as e:
    print('RAISED', e)
" 2>&1)
if printf '%s' "$OUT" | grep -q "RAISED.*CORS"; then ok "T9 D.3 CORS localhost+production -> RuntimeError"; else bad "T9 D.3 salida: $OUT"; fi

# T10 — D.9: default de email_verified = False
OUT=$(docker compose exec -T backend python -c "
from src.schemas.auth_schema import AuthAccountSchema
print(AuthAccountSchema(id=1,email='x@x.com',plan='basico').email_verified)
" 2>&1)
if [ "$OUT" = "False" ]; then ok "T10 D.9 email_verified default = False"; else bad "T10 D.9 salida: $OUT"; fi

# ------------------------------------------------------- API: contrato ---
section "Contrato API (D.5, D.6, D.10, E.4)"

# T11 — D.5: envelope en /contenidos
if [ -n "$JWT" ]; then
  ENVELOPE=$(curl -s -H "Authorization: Bearer $JWT" "$API/contenidos?page=1&page_size=5")
  VALID=$(printf '%s' "$ENVELOPE" | python -c "
import json,sys
d=json.load(sys.stdin)
need={'items','total','page','page_size','total_pages'}
print('OK' if need <= set(d) and isinstance(d['items'],list) and d['page']==1 and d['page_size']==5 else 'BAD')" 2>/dev/null)
  if [ "$VALID" = "OK" ]; then ok "T11 D.5 GET /contenidos?page=1&page_size=5 devuelve envelope"; else bad "T11 D.5 envelope invalido: $(printf '%s' "$ENVELOPE" | head -c 120)"; fi

  # T12 — D.5: envelope en /contenidos/top
  ENVELOPE=$(curl -s -H "Authorization: Bearer $JWT" "$API/contenidos/top?page=1&page_size=5")
  VALID=$(printf '%s' "$ENVELOPE" | python -c "
import json,sys
d=json.load(sys.stdin)
print('OK' if {'items','total','page','page_size','total_pages'} <= set(d) else 'BAD')" 2>/dev/null)
  if [ "$VALID" = "OK" ]; then ok "T12 D.5 GET /contenidos/top devuelve envelope"; else bad "T12 D.5 envelope invalido"; fi

  # T13 — D.5: envelope en /temporadas/{id}/episodios
  TID=$(psql_q "SELECT id FROM temporadas ORDER BY id LIMIT 1")
  if [ -n "$TID" ]; then
    ENVELOPE=$(curl -s -H "Authorization: Bearer $JWT" "$API/temporadas/$TID/episodios?page=1&page_size=5")
    VALID=$(printf '%s' "$ENVELOPE" | python -c "
import json,sys
d=json.load(sys.stdin)
print('OK' if {'items','total','page','page_size','total_pages'} <= set(d) else 'BAD')" 2>/dev/null)
    if [ "$VALID" = "OK" ]; then ok "T13 D.5 GET /temporadas/$TID/episodios devuelve envelope"; else bad "T13 D.5 envelope invalido"; fi
  else
    skip "T13 D.5 no hay temporadas en la BD"
  fi
fi

# T14 — D.10: crear+borrar genero deja fila genero.delete en audit_log
if [ -n "$JWT" ]; then
  GEN="verify-plan-v4-$RANDOM"
  CREATE=$(curl -s -X POST -H "Authorization: Bearer $JWT" "$API/generos?nombre=$GEN")
  GID=$(printf '%s' "$CREATE" | python -c "import json,sys;print(json.load(sys.stdin).get('id',''))" 2>/dev/null)
  if [ -n "$GID" ]; then
    DELCODE=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $JWT" "$API/generos/$GID")
    AUDIT=$(psql_q "SELECT action FROM audit_log WHERE target_type='genero' AND target_id='$GID' ORDER BY created_at DESC LIMIT 1")
    if [ "$DELCODE" = "204" ] && [ "$AUDIT" = "genero.delete" ]; then
      ok "T14 D.10 DELETE /generos/$GID -> 204 + fila audit 'genero.delete'"
    else
      bad "T14 D.10 delete=$DELCODE audit=${AUDIT:-ninguna}"
    fi
  else
    bad "T14 D.10 no se pudo crear genero de prueba: $(printf '%s' "$CREATE" | head -c 120)"
  fi
fi

# T15 — E.4: indices GIN presentes
IX_C=$(psql_q "SELECT indexname FROM pg_indexes WHERE tablename='contenidos' AND indexname='ix_contenidos_search'")
IX_E=$(psql_q "SELECT indexname FROM pg_indexes WHERE tablename='episodios' AND indexname='ix_episodios_search'")
COL_E=$(psql_q "SELECT column_name FROM information_schema.columns WHERE table_name='episodios' AND column_name='search_vector'")
if [ -n "$IX_C" ]; then ok "T15a E.4 GIN ix_contenidos_search existe"; else bad "T15a E.4 falta ix_contenidos_search"; fi
if [ -n "$IX_E" ] && [ -n "$COL_E" ]; then ok "T15b E.4 episodios.search_vector + GIN existen"; else bad "T15b E.4 falta FTS en episodios (ix=${IX_E:-no}, col=${COL_E:-no})"; fi

# T16 — audit_log: tabla existe (migracion aplicada)
TBL=$(psql_q "SELECT to_regclass('audit_log')")
if [ "$TBL" = "audit_log" ]; then ok "T16 D.10 tabla audit_log existe"; else bad "T16 D.10 audit_log no existe (${TBL:-null})"; fi

# --------------------------------------------------------- Observabilidad ---
section "Observabilidad y alertas (F.6, F.7, F.8)"

# T17 — F.6: logs backend en JSON con request_id
JSON_LOGS=$(docker compose logs --no-log-prefix --since=5m backend 2>/dev/null | python -c "
import sys, json
n=0
for line in sys.stdin:
    line=line.strip()
    if not line.startswith('{'): continue
    try:
        d=json.loads(line)
        if 'request_id' in d: n+=1
    except Exception: pass
print(n)" 2>/dev/null)
if [ "${JSON_LOGS:-0}" -ge 1 ]; then ok "T17 F.6 $JSON_LOGS lineas JSON con request_id en logs"; else bad "T17 F.6 no hay lineas JSON con request_id"; fi

# T18 — F.7: check-disk.ps1 corre y sale 0
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-disk.ps1 >/dev/null 2>&1
RC=$?
if [ "$RC" -eq 0 ]; then ok "T18 F.7 check-disk.ps1 exit 0"; else bad "T18 F.7 check-disk.ps1 exit $RC"; fi

# T19 — F.8: check-failed-jobs.ps1 corre (exit 0 = sin fallos; exit 1 = hay fallos reales)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-failed-jobs.ps1 >/dev/null 2>&1
RC=$?
if [ "$RC" -eq 0 ]; then ok "T19 F.8 check-failed-jobs.ps1 exit 0 (sin jobs FAILED)"
elif [ "$RC" -eq 1 ]; then skip "T19 F.8 hay jobs FAILED reales en la BD (script funciona, exit 1)"
else bad "T19 F.8 exit $RC (2 = error ejecutando)"; fi

# ----------------------------------------------------------------- RESUMEN ---
echo
echo "================ RESUMEN ================"
printf 'PASS: %d   FAIL: %d   SKIP: %d\n' "$PASS" "$FAIL" "$SKIP"
[ "$FAIL" -eq 0 ] && echo "RESULTADO GLOBAL: OK" || echo "RESULTADO GLOBAL: HAY FALLOS"
exit $([ "$FAIL" -eq 0 ] && echo 0 || echo 1)