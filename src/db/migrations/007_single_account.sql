-- One kind of member: the same account books stays and hosts them. ADMIN stays separate.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = 'MEMBER' WHERE role IN ('GUEST', 'HOST');
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'MEMBER';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('MEMBER', 'ADMIN'));
