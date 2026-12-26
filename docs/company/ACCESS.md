# Company portal: who can do what

What a person can do = **their role** + **special access given to them** − **what is blocked for them**. The server works this out on every request, so a change works at once.

- **CEO** can do everything and cannot be changed in the portal. Only the CEO opens Access management.
- **Role**: a list of permissions, a *scope* and a *level*. 24 roles exist at the start; the CEO can change them and add more.
- **Scope**: whose employee records the person sees: only themselves, their team (everyone under them), their department, or the whole company.
- **Level**: a person can only manage people on a lower level, and can never give a role that does more than they can do themselves.
- **Special access**: one permission allowed or blocked for one person, with a reason. With an end time it stops by itself.
- **While adding a person**, the CEO can change any switch of the role for that person only. The rules are saved before the role, so blocked access is never open. Only the CEO can replace or cancel such a link.
- **Pause**: the person loses the portal at once. The record stays.

## Approvals

- Everyone can check in, ask for leave, send requests and answer what waits for them. No permission is needed for that.
- Usual steps: the manager; for leave of 3 days or more also HR. The CEO changes them in Approvals > Approval steps.
- Nobody can answer their own request. If the right person does not exist, the CEO is asked. The CEO's own requests need nobody.
- A step can ask several people (all, or any one), only sometimes (days or amount), and sends late requests to the next manager or the CEO. This is checked when somebody opens the portal, because the server has no timer.
- A request keeps the steps it was sent with. An answer given on an old page is refused.
- The kind of leave and the reason are seen only by the person, those who answer, and people allowed to see all requests.

## First CEO

Sign in to the app once with your email, then do one of these:

1. On a computer with the server's settings: `cd backend && python manage.py make-ceo --email you@example.com`
2. Or set `CEO_EMAIL=you@example.com` on the server. The first time that person opens `/admin` they become CEO, only if there is no CEO yet and the email is verified.
3. Or in MongoDB, collection `users`, your row: `is_admin` = `true` (Boolean).

## Co-founder

Employees > Add employee > role Co-Founder > send the link. Then Access management > Roles > Co-Founder to choose what they can do.
