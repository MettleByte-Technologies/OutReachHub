---
description: Enforce parameterized SQL, PostgreSQL function safety, and user_id scoping
---

# SQL & PostgreSQL Function Safety Rules

1. Always pass query and PostgreSQL function parameters as arrays (`pool.query('SELECT * FROM fn_example($1, $2)', [userId, payload])` or `pool.query('SELECT fn_example($1, $2)', [userId, payload])`). Never interpolate user input into SQL strings.
2. Every user-owned query or PostgreSQL function call must scope by `p_user_id UUID` derived from the authenticated session (`req.user.id`), never from `req.body.userId` or `req.query.userId`.
3. Keep all SQL / PostgreSQL function calls isolated inside `*.repo.ts` (or `*.store.ts`) so routes, controllers, and services remain database-agnostic.
4. Wrap multi-step state transitions in transactions (`BEGIN` / `COMMIT` / `ROLLBACK`) or handle them atomically inside the PostgreSQL function.
5. Never return sensitive columns (`password_hash`, `api_key_enc`) in API responses.
