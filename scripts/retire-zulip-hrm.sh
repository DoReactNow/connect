# Run on the OLD server (82.29.165.21) as root. Backs up Zulip + HRM, checks the backup, and only then stops them.
# Deletes nothing. Touches only the 8 containers named here; every other site on that server is left alone.
set -u -o pipefail
umask 077
OPT=/opt
B=$OPT/backups/zulip-hrm-$(date +%Y%m%d-%H%M)
APPS="jdconnect_portal jdconnect_api zulip-zulip-1"
REST="jdconnect_postgres zulip-database-1 zulip-redis-1 zulip-rabbitmq-1 zulip-memcached-1"
undo() { echo "FAILED: $1"; echo "Starting the apps again. Nothing was deleted."; docker start $APPS >/dev/null; exit 1; }
docker inspect $APPS $REST >/dev/null 2>&1 || { echo "FAILED: a container is missing. Nothing was changed."; exit 1; }
mkdir -p "$B" || exit 1
echo "1/4 Stopping the apps so nothing changes during the backup..."
docker stop $APPS >/dev/null || undo "could not stop the apps"
echo "2/4 Backing up both databases..."
docker exec jdconnect_postgres sh -c 'pg_dumpall -U "${POSTGRES_USER:-postgres}"' | gzip > "$B/hrm-database.sql.gz" || undo "HRM database"
docker exec zulip-database-1 sh -c 'pg_dumpall -U "${POSTGRES_USER:-zulip}"' | gzip > "$B/zulip-database.sql.gz" || undo "Zulip database"
echo "3/4 Backing up Zulip files and the settings..."
docker run --rm --volumes-from zulip-zulip-1:ro -v "$B":/backup --entrypoint tar redis:alpine czf /backup/zulip-files.tgz -C /data . || undo "Zulip files"
tar czf "$B/hrm-and-zulip-settings.tgz" --exclude=node_modules --exclude=.git -C "$OPT" jdconnect_v2 || undo "settings folder"
echo "4/4 Checking the backup..."
for f in hrm-database zulip-database; do
  gzip -t "$B/$f.sql.gz" || undo "$f is damaged"
  gzip -dc "$B/$f.sql.gz" | tail -n 20 | grep -q "cluster dump complete" || undo "$f is not complete"
  n=$(gzip -dc "$B/$f.sql.gz" | grep -c "^COPY ")
  [ "$n" -gt 0 ] || undo "$f has no tables"
  echo "   $f: $n tables"
done
for f in zulip-files hrm-and-zulip-settings; do
  n=$(tar tzf "$B/$f.tgz" | wc -l) || undo "$f is damaged"
  echo "   $f: $n files"
done
docker update --restart=no $APPS $REST >/dev/null
docker stop $REST >/dev/null
echo; echo "DONE. Zulip and HRM are stopped. Backup:"; ls -lh "$B"; echo "Folder: $B"
echo "Still running: $(docker ps -q | wc -l) other containers"
