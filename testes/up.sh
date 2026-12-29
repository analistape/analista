cd /home/claude/t
psql -h /tmp -p 5544 -U postgres -qc "select 1" >/dev/null 2>&1 || su postgres -c "rm -f /tmp/pgt/postmaster.pid; /usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pgt -o '-p 5544 -k /tmp' -l /tmp/pgt.log -w start" >/dev/null
pkill -9 postgrest; sleep .5
P="psql -h /tmp -p 5544 -U postgres -q -v ON_ERROR_STOP=1"
$P -d postgres -c "set client_min_messages=error" -c "drop database if exists a with (force)" -c "create database a"
$P -d a -c "set client_min_messages=error; drop role if exists x" >/dev/null 2>&1
sed 's/^create role anon nologin.*$/do $r$ begin create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role auth_r login noinherit; exception when duplicate_object then null; end $r$; grant anon,authenticated to auth_r;/' base.sql | $P -d a 2>&1 | grep -v NOTICE
for f in ../repo_analista/sql/0*.sql; do $P -d a -1 -f $f 2>&1 | grep -v NOTICE; done
sed -i 's#auth_r@/[a-z]*?#auth_r@/a?#' pr.conf
setsid nohup ./postgrest pr.conf >pr.log 2>&1 &
sleep 2.5; curl -s -o /dev/null -w 'pronto %{http_code}\n' localhost:3999/
