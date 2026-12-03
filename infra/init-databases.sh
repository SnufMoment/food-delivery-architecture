#!/bin/bash
set -e
for DB in auth_db menu_db order_db; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -c "CREATE DATABASE $DB;"
done
