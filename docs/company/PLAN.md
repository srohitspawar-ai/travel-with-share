# Company portal: plan and status

The portal is part of this repository and uses the same stack as the app: React + TypeScript (`frontend/src/company`), FastAPI (`backend/company`), MongoDB, Clerk sign-in. The customer app is not changed by it.

A feature is marked done only when it has a page, a server route, a permission check and a test.

| Phase | Contents | Status |
|---|---|---|
| 1 | Design system (light and dark), layout, role-based menu, search. CEO bootstrap, invites, employees, departments, teams, reporting lines. Access management: roles, permission table, special and temporary access, pause, preview, history. Migrations, sample data, tests, Docker files | Done, waiting for a test with the real login |
| 2 | Approval engine and visual workflow builder, approval center, leave, attendance (check-in, check-out), holidays, own requests | Next |
| 3 | Projects, tasks, bugs, developer / tester / manager dashboards | Planned |
| 4 | Recruitment, employee documents, performance, announcements | Planned |
| 5 | Marketing, sales, expenses, reports and exports | Planned |
| 6 | Payroll, payslips and bank details, encrypted, with their own permissions | Planned. Needs a decision by the CEO and a secret key on the server |
| 7 | Company screens in the Expo app: home, attendance, tasks, approvals, profile | Planned, after the APIs they use |

## Rules every phase follows

- The server decides. A hidden button is never the protection.
- A new module adds its permissions to `backend/company/catalog.py`, its page to `frontend/src/company/nav.ts` and its rows to `backend/tests/company/test_access.py`.
- A database change is a new file in `backend/migrations`.
- Every change to access or to a person is written to `admin_log`.
