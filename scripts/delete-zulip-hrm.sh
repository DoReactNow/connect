# Run on the OLD server (82.29.165.21) as root, after scripts/retire-zulip-hrm.sh said DONE.
# Deletes Zulip and the HRM for good: their 8 containers, 5 data volumes, images and settings folder.
# Keeps the backup in /opt/backups. Every name is written out: nothing else on that server can match.
set -u
OPT=/opt
C="jdconnect_portal jdconnect_api jdconnect_postgres zulip-zulip-1 zulip-database-1 zulip-redis-1 zulip-rabbitmq-1 zulip-memcached-1"
V="zulip_zulip zulip_postgresql-14 zulip_rabbitmq zulip_redis jdconnect_v2_pgdata"
I="ghcr.io/zulip/zulip-server:12.2-0 zulip/zulip-postgresql:14 rabbitmq:4.2 memcached:alpine ghcr.io/kashishkami/jd_connect_v2/portal:latest ghcr.io/kashishkami/jd_connect_v2/backend:latest"
D=$OPT/jdconnect_v2
no() { echo "STOPPED: $1. Nothing was deleted."; exit 1; }
B=$(ls -d $OPT/backups/zulip-hrm-* 2>/dev/null | tail -n 1)
[ -n "$B" ] && [ -s "$B/hrm-database.sql.gz" ] && [ -s "$B/zulip-database.sql.gz" ] && gzip -t "$B/hrm-database.sql.gz" "$B/zulip-database.sql.gz" || no "no good backup found"
for c in $C; do
  [ "$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null)" = "true" ] && no "$c is still running"
done
for c in $(docker ps -aq); do
  n=$(docker inspect -f '{{.Name}}' "$c"); n=${n#/}
  case " $C " in *" $n "*) continue;; esac
  m=" $(docker inspect -f '{{range .Mounts}}{{.Name}} {{.Source}} {{end}}' "$c") "
  for v in $V; do case "$m" in *" $v "*) no "$n uses $v";; esac; done
  case "$m" in *" $D"[/\ ]*) no "$n uses $D";; esac
done
BEFORE=$(docker ps -q | wc -l)
echo "This deletes Zulip and the HRM from this server for good. The backup stays in $B"
read -r -p "Type DELETE to go on: " ok
[ "$ok" = "DELETE" ] || no "not confirmed"
for c in $C; do docker rm -v "$c" >/dev/null 2>&1 && echo "removed $c"; done
for v in $V; do docker volume rm "$v" >/dev/null 2>&1 && echo "removed data $v"; done
for i in $I; do docker rmi "$i" >/dev/null 2>&1 && echo "removed image $i"; done
rm -rf "$D" && echo "removed folder $D"
left=$( { docker ps -a --format '{{.Names}}'; docker volume ls -q; } | grep -E '^(zulip[-_]|jdconnect_)')
echo; [ -z "$left" ] && echo "DONE. Nothing of Zulip or the HRM is left except the backup." || echo "LEFT OVER: $left"
echo "Other containers running: $BEFORE before, $(docker ps -q | wc -l) now"; df -h / | tail -n 1
