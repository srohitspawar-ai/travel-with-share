# Company portal: database

MongoDB. Indexes are in `backend/lib/db.py` and are made when the server starts. Changes to existing data are in `backend/migrations`.

| Collection | One row is | Fields |
|---|---|---|
| `users` | a login (customers and employees) | `user_id`, `email`, `clerk_id`; for employees `admin_role` (role id), `staff_name`, `work_paused_at`, `last_seen_at`; `is_admin` = CEO |
| `employees` | a job record | `user_id` (unique), `code` (TWS-001, unique), `title`, `department_id`, `team_id`, `manager_id`, `joined_on`, `extra_departments`, `status` active / left |
| `departments` | a department | `id`, `name` (unique), `head_id` |
| `teams` | a team in a department | `id`, `department_id`, `name` (unique in the department), `lead_id` |
| `roles` | a role the CEO made or changed | `id`, `name`, `description`, `department_id`, `level` 1 to 9, `scope`, `permissions`, `active`. Usual roles that were never changed come from `company/catalog.py` |
| `access_overrides` | one rule for one person | `id`, `user_id` + `permission` (unique together), `effect` allow / deny, `reason`, `expires_at` (null = no end), `given_by` |
| `admin_invites` | an unused login link | `token`, `email`, `name`, `role`, `allow` and `deny` (permissions that differ from the role), `expires_at` (removed by itself) |
| `admin_log` | one action | `actor`, `action`, `area` ("access"), `about` (employee), `created_at` |
| `migrations` | a finished migration | `_id` (file name), `status`, `finished_at` |
| `counters` | the next employee number | `_id`, `n` |

```
users 1--1 employees *--1 departments 1--* teams
                 employees.manager_id --> employees.user_id
users.admin_role --> roles.id        users 1--* access_overrides
```

Salary, bank, Aadhaar and PAN details are not stored anywhere.
