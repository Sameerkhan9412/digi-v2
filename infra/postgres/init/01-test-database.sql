-- Runs once when the postgres volume is first created.
-- Separate database for API e2e tests so they never touch development data.
CREATE DATABASE digimart_test OWNER digimart;
