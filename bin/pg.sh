#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd -P)"
name="${PG_CONTAINER_NAME:-starter-examples-pg16}"
port="${DB_PORT:-55436}"
image='postgres:16'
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

[[ "$command" == stop || ( "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ) ]] || fail 'DB_PORT must be an integer from 1 to 65535'

if [[ "$command" == test ]]; then
  node -e 'process.exit(process.versions.node.startsWith("24.") ? 0 : 1)' || fail 'Use Node 24: nvm use'
fi

kits=(api hypermedia inertia-react inertia-vue)
install_browsers=''
while [[ $# -gt 0 ]]; do
  case "$1" in
    --kit)
      [[ $# -ge 2 ]] || fail "$usage"
      case "$2" in
        api|hypermedia|inertia-react|inertia-vue) kits=("$2") ;;
        *) fail "Unknown kit $2" ;;
      esac
      shift 2 ;;
    --install-browsers) install_browsers="$1"; shift ;;
    *) fail "$usage" ;;
  esac
done

id=''
child=''
child_is_group=true
scratch=''
pending_status=''
changing_child=false

# ShellCheck does not follow the traps into these functions.
# shellcheck disable=SC2329
interrupt() {
  if [[ "$changing_child" == true ]]; then
    pending_status="${pending_status:-$1}"
  else
    exit "$1"
  fi
}

start_child() {
  changing_child=true
  "$@" &
  child=$!
  changing_child=false
  if [[ -n "$pending_status" ]]; then exit "$pending_status"; fi
}

start_foreground_child() {
  changing_child=true
  child_is_group=false
  set +m
  "$@" <&0 &
  child=$!
  set -m
  changing_child=false
  if [[ -n "$pending_status" ]]; then exit "$pending_status"; fi
}

stop_child() {
  local attempt target="$child"
  if [[ "$child_is_group" == true ]]; then target="-$child"; fi
  if kill -TERM -- "$target" 2>/dev/null; then
    for ((attempt=0; attempt<50; attempt++)); do
      if ! kill -0 -- "$target" 2>/dev/null; then break; fi
      sleep 0.1
    done
    if (( attempt == 50 )); then kill -KILL -- "$target" 2>/dev/null || :; fi
  fi
  wait "$child" 2>/dev/null || :
  child=''
  child_is_group=true
}

wait_for_child() {
  local status=0
  wait "$child" || status=$?
  changing_child=true
  if [[ "$child_is_group" == true ]]; then
    stop_child
  else
    # The foreground supervisor reaps its own subprocesses and wait already reaped it.
    child=''
    child_is_group=true
  fi
  changing_child=false
  if [[ -n "$pending_status" ]]; then exit "$pending_status"; fi
  return "$status"
}

run_bounded() {
  local limit="$1" deadline
  shift
  start_child "$@"
  deadline=$((SECONDS + limit))
  while kill -0 "$child" 2>/dev/null; do
    if (( SECONDS >= deadline )); then
      changing_child=true
      stop_child
      changing_child=false
      if [[ -n "$pending_status" ]]; then exit "$pending_status"; fi
      echo "Command did not finish within ${limit}s: $*" >&2
      return 124
    fi
    sleep 0.1
  done
  wait_for_child
}

# shellcheck disable=SC2329
remove_container() {
  if [[ -n "$id" ]]; then
    run_bounded 10 docker rm -fv "$id" >/dev/null
  else
    local candidate
    run_bounded 10 docker container ls -aq --no-trunc --filter "label=$label=$root" \
      --filter "label=$invocation_label=$invocation_id" >"$scratch/container_ids" || return 1
    while IFS= read -r candidate; do
      run_bounded 10 docker rm -fv "$candidate" >/dev/null || return 1
    done <"$scratch/container_ids"
  fi
}

# shellcheck disable=SC2329
cleanup() {
  local result=$?
  trap - EXIT
  trap '' HUP INT TERM
  pending_status=''
  if [[ -n "$child" ]]; then stop_child; fi
  if [[ -n "$scratch" ]]; then
    if ! remove_container; then
      echo "Could not remove PostgreSQL container for invocation $invocation_id" >&2
      if [[ "$result" -eq 0 ]]; then result=1; fi
    fi
    if ! rm -rf -- "$scratch"; then
      echo "Could not remove PostgreSQL launcher files for invocation $invocation_id" >&2
      if [[ "$result" -eq 0 ]]; then result=1; fi
    fi
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'interrupt 129' HUP
trap 'interrupt 130' INT
trap 'interrupt 143' TERM
set -m
run_bounded 10 docker info --format '{{.ServerVersion}}' >/dev/null
if [[ "$command" == stop ]]; then
  # The stop command removes only a matching development container owned by this worktree.
  scratch="$(mktemp -d "${TMPDIR:-/tmp}/starter-postgres.XXXXXX")"
  run_bounded 10 docker container ls -a --no-trunc --filter "label=$label=$root" \
    --filter "label=io.starter-examples.postgres.mode=start" --format '{{.ID}} {{.Names}}' >"$scratch/containers"
  id="$(awk -v name="$name" '$2 == name { print $1 }' "$scratch/containers")"
  exit
fi
if ! run_bounded 10 docker image inspect "$image" >/dev/null 2>&1; then
  start_child docker image pull "$image"
  wait_for_child
fi

scratch="$(mktemp -d "${TMPDIR:-/tmp}/starter-postgres.XXXXXX")"
run_bounded 30 docker create --pull=never --name "$name" --label "$label=$root" \
  --label "io.starter-examples.postgres.mode=$command" --label "$invocation_label=$invocation_id" \
  --publish "127.0.0.1:$port:5432" --env POSTGRES_USER=starter --env POSTGRES_PASSWORD=starter \
  "$image" >"$scratch/create_output"
IFS= read -r id <"$scratch/create_output" || fail "Docker did not return a container ID for $name"
[[ -n "$id" ]] || fail "Docker did not return a container ID for $name"
run_bounded 30 docker start "$id" >/dev/null

ready=0
deadline=$((SECONDS + 30))
while (( SECONDS < deadline )); do
  # The image's initialization server listens on a Unix socket only.
  if run_bounded 2 docker exec "$id" pg_isready -h 127.0.0.1 -t 1 -U starter -d postgres >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.5
done
if [[ "$ready" -eq 0 ]]; then
  run_bounded 10 docker logs "$id" >&2 || :
  fail 'PostgreSQL 16 did not become ready'
fi

for kit in "${kits[@]}"; do
  database="starter_${kit//-/_}"
  run_bounded 10 docker exec "$id" createdb -U starter "$database"
  run_bounded 10 docker exec "$id" createdb -U starter "${database}_test"
done

if [[ "$command" == start ]]; then
  echo "PostgreSQL 16 is listening at 127.0.0.1:$port"
  rm -rf -- "$scratch"
  scratch=''
  trap - EXIT
  exit
fi

cd "$root"
export DB_CONNECTION=postgres DB_HOST=127.0.0.1 DB_PORT="$port" DB_USER=starter DB_PASSWORD=starter
result=0
for kit in "${kits[@]}"; do
  export DB_DATABASE="starter_${kit//-/_}"
  export DB_TEST_DATABASE="${DB_DATABASE}_test"
  # The ordinary database has pending app migrations and an existing row. Compare its
  # schema and data, including any migration history, across the real app check.
  run_bounded 10 docker exec "$id" psql -U starter -d "$DB_DATABASE" -v ON_ERROR_STOP=1 -c \
    "CREATE TABLE starter_isolation_check (marker text PRIMARY KEY); INSERT INTO starter_isolation_check VALUES ('development');" >/dev/null
  run_bounded 10 docker exec "$id" pg_dump -U starter -d "$DB_DATABASE" >"$scratch/before"
  if [[ -n "$install_browsers" && -t 0 ]]; then
    # Keep the terminal foreground group and signal only the Node supervisor we launched.
    start_foreground_child node --import=@poppinss/ts-exec --enable-source-maps bin/test_app.ts \
      --kit "$kit" "$install_browsers"
  else
    start_child pnpm test:app --kit "$kit" ${install_browsers:+"$install_browsers"}
  fi
  if wait_for_child; then :; else result=$?; fi
  run_bounded 10 docker exec "$id" pg_dump -U starter -d "$DB_DATABASE" >"$scratch/after"
  # pg_dump versions with restricted mode emit a randomly generated key in each dump.
  sed '/^\\restrict /d; /^\\unrestrict /d' "$scratch/before" >"$scratch/before.sql"
  sed '/^\\restrict /d; /^\\unrestrict /d' "$scratch/after" >"$scratch/after.sql"
  cmp -s "$scratch/before.sql" "$scratch/after.sql" || fail "$kit checks changed the development database"
  echo "$kit: verified ordinary database isolation"
done
exit "$result"
