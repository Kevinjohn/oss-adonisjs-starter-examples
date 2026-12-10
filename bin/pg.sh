#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd -P)"
name="${PG_CONTAINER_NAME:-starter-examples-pg16}"
port="${DB_PORT:-55436}"
label='io.starter-examples.postgres.worktree'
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
[[ "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]] || fail 'DB_PORT must be an integer from 1 to 65535'

docker info --format '{{.ServerVersion}}' >/dev/null
if [[ "$command" == stop ]]; then
  id="$(docker container ls -a --no-trunc --filter "label=$label=$root" \
    --filter "label=io.starter-examples.postgres.mode=start" --format '{{.ID}} {{.Names}}' |
    awk -v name="$name" '$2 == name { print $1 }')"
  if [[ -n "$id" ]]; then docker rm -fv "$id" >/dev/null; fi
  exit
fi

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
cleanup() {
  local result=$? attempt
  trap - EXIT
  trap '' INT TERM
  if [[ -n "$child" ]]; then
    if kill -TERM -- "-$child" 2>/dev/null; then
      for ((attempt=0; attempt<50; attempt++)); do
        if ! kill -0 -- "-$child" 2>/dev/null; then break; fi
        sleep 0.1
      done
      kill -KILL -- "-$child" 2>/dev/null || :
    fi
    wait "$child" 2>/dev/null || :
  fi
  if [[ -n "$id" ]] && ! docker rm -fv "$id" >/dev/null; then
    echo "Could not remove PostgreSQL container $id" >&2
    if [[ "$result" -eq 0 ]]; then result=1; fi
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
id="$(docker create --name "$name" --label "$label=$root" --label "io.starter-examples.postgres.mode=$command" \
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
  id=''
  exit
fi

cd "$root"
export DB_CONNECTION=postgres DB_HOST=127.0.0.1 DB_PORT="$port" DB_USER=starter DB_PASSWORD=starter
set -m
result=0
for kit in "${kits[@]}"; do
  export DB_DATABASE="starter_${kit//-/_}"
  export DB_TEST_DATABASE="${DB_DATABASE}_test"
  pnpm test:app --kit "$kit" "${app_args[@]}" &
  child=$!
  if wait "$child"; then :; else result=$?; fi
  child=''
done
exit "$result"
