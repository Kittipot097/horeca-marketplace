-- One server for local use, but each service has its own database and login.
-- Neither login can connect to the other's database, so a service cannot read another's tables.
create role catalog login password 'catalog';
create database catalog owner catalog;
revoke connect on database catalog from public;

create role ordering login password 'ordering';
create database ordering owner ordering;
revoke connect on database ordering from public;
