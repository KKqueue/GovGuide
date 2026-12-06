#!/usr/bin/env bash
# CI only: starts the built API jar for the QA suites and waits until it answers.
# Usage: bash qa/ci-start-server.sh <port> <data-dir> [extra server arguments...]
set -euo pipefail
port=$1
data=$2
shift 2
jar=$(ls backend/target/*.jar | head -n 1)
mkdir -p "$data"
nohup java -Xmx512m -jar "$jar" --server.port="$port" --app.data.dir="$data" --app.admin.usernames=qaadmin \
  --app.content.root="$PWD/content/services" "$@" >> "$RUNNER_TEMP/server-$port.log" 2>&1 &
echo $! > "$RUNNER_TEMP/server-$port.pid"
for _ in $(seq 1 90); do
  if curl -sf "http://localhost:$port/api/v1/health" > /dev/null; then exit 0; fi
  sleep 2
done
echo "The server on port $port did not start:"
cat "$RUNNER_TEMP/server-$port.log"
exit 1
