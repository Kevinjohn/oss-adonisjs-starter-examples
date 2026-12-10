#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd -P)"
name="${PG_CONTAINER_NAME:-starter-examples-pg16}"
port="${DB_PORT:-55436}"
label='io.starter-examples.postgres.worktree'
invocation_label='io.starter-examples.postgres.invocation'
invocation_id="$$-${RANDOM}-${RANDOM}"
command="${1:-}"
[[ $# -eq 0 ]] || shift

fail() { echo "$*" >&2; exit 1; }
usage='Usage: pg.sh {start|stop|test [--kit <kit>] [--install-browsers]}'
case "$command" in
  start|stop) [[ $# -eq 0 ]] || fail "$usage" ;;
  test) ;;
  *) fail "$usage" ;;
esac
[[ "$name" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || fail 'PG_CONTAINER_NAME is not a valid Docker container name'

docker info --format '{{.ServerVersion}}' >/dev/null
if [[ "$command" == stop ]]; then
  id="$(docker container ls -a --no-trunc --filter "label=$label=$root" \
    --filter "label=io.starter-examples.postgres.mode=start" --format '{{.ID}} {{.Names}}' |
    awk -v name="$name" '$2 == name { print $1 }')"
  if [[ -n "$id" ]]; then docker rm -fv "$id" >/dev/null; fi
  exit
fi
[[ "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]] || fail 'DB_PORT must be an integer from 1 to 65535'

if [[ "$command" == test ]]; then
  node -e 'process.exit(process.versions.node.startsWith("24.") ? 0 : 1)' || fail 'Use Node 24: nvm use'
fi

kits=(api hypermedia inertia-react inertia-vue)
app_args=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --kit)
      [[ $# -ge 2 ]] || fail "$usage"
      case "$2" in
        api|hypermedia|inertia-react|inertia-vue) kits=("$2") ;;
        *) fail "Unknown kit $2" ;;
      esac
      shift 2 ;;
    --install-browsers) app_args+=("$1"); shift ;;
    *) fail "$usage" ;;
  esac
done

id=''
child=''
pending_status=''
launching_child=false

# ShellCheck does not follow the traps into these functions.
# shellcheck disable=SC2329
interrupt() {
  if [[ "$launching_child" == true ]]; then
    pending_status="${pending_status:-$1}"
  else
    exit "$1"
  fi
}

stop_child() {
  local attempt
  if kill -TERM -- "-$child" 2>/dev/null; then
    for ((attempt=0; attempt<50; attempt++)); do
      if ! kill -0 -- "-$child" 2>/dev/null; then break; fi
      sleep 0.1
    done
    if (( attempt == 50 )); then kill -KILL -- "-$child" 2>/dev/null || :; fi
  fi
  wait "$child" 2>/dev/null || :
  child=''
}

# shellcheck disable=SC2329
remove_container() {
  if [[ -n "$id" ]]; then
    docker rm -fv "$id" >/dev/null
  else
    local ids candidate
    ids="$(docker container ls -aq --no-trunc --filter "label=$label=$root" \
      --filter "label=$invocation_label=$invocation_id")" || return 1
    if [[ -n "$ids" ]]; then
      while IFS= read -r candidate; do
        docker rm -fv "$candidate" >/dev/null || return 1
      done <<<"$ids"
    fi
  fi
}

# shellcheck disable=SC2329
cleanup() {
  local result=$?
  trap - EXIT
  trap '' HUP INT TERM
  if [[ -n "$child" ]]; then stop_child; fi
  if ! remove_container; then
    echo "Could not remove PostgreSQL container for invocation $invocation_id" >&2
    if [[ "$result" -eq 0 ]]; then result=1; fi
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'interrupt 129' HUP
trap 'interrupt 130' INT
trap 'interrupt 143' TERM
# Wait for Docker's create response even if the foreground script is interrupted.
id="$(trap '' HUP INT TERM; docker create --name "$name" --label "$label=$root" \
  --label "io.starter-examples.postgres.mode=$command" --label "$invocation_label=$invocation_id" \
  --publish "127.0.0.1:$port:5432" --env POSTGRES_USER=starter --env POSTGRES_PASSWORD=starter postgres:16)"
docker start "$id" >/dev/null

ready=0
for ((attempt=0; attempt<60; attempt++)); do
  # The image's initialization server listens on a Unix socket only.
  if docker exec "$id" pg_isready -h 127.0.0.1 -t 1 -U starter -d postgres >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.5
done
if [[ "$ready" -eq 0 ]]; then
  docker logs "$id" >&2
  fail 'PostgreSQL 16 did not become ready'
fi

for kit in "${kits[@]}"; do
  database="starter_${kit//-/_}"
  docker exec "$id" createdb -U starter "$database"
  docker exec "$id" createdb -U starter "${database}_test"
done

if [[ "$command" == start ]]; then
  echo "PostgreSQL 16 is listening at 127.0.0.1:$port"
  trap - EXIT
  exit
fi

cd "$root"
export DB_CONNECTION=postgres DB_HOST=127.0.0.1 DB_PORT="$port" DB_USER=starter DB_PASSWORD=starter
set -m
result=0
for kit in "${kits[@]}"; do
  export DB_DATABASE="starter_${kit//-/_}"
  export DB_TEST_DATABASE="${DB_DATABASE}_test"
  # The suite's real truncation must never touch data in the ordinary development database.
  docker exec "$id" psql -U starter -d "$DB_DATABASE" -v ON_ERROR_STOP=1 -c \
    "CREATE TABLE starter_isolation_check (marker text PRIMARY KEY); INSERT INTO starter_isolation_check VALUES ('development');" >/dev/null
  launching_child=true
  pnpm test:app --kit "$kit" "${app_args[@]}" &
  child=$!
  launching_child=false
  if [[ -n "$pending_status" ]]; then exit "$pending_status"; fi
  if wait "$child"; then :; else result=$?; fi
  stop_child
  marker="$(docker exec "$id" psql -U starter -d "$DB_DATABASE" -v ON_ERROR_STOP=1 -Atc \
    'SELECT marker FROM starter_isolation_check')"
  [[ "$marker" == development ]] || fail "$kit tests changed the development database"
done
exit "$result"
