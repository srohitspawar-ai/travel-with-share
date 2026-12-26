"""What can be allowed, and the roles a new company starts with. The CEO changes roles in the portal, not here."""

VIEW, CREATE, EDIT, DELETE, APPROVE, REJECT, EXPORT, MANAGE = ACTIONS = ("view", "create", "edit", "delete", "approve", "reject", "export", "manage")

# module: (name, what each action does). Only actions the server really checks are listed.
MODULES: dict[str, tuple[str, dict[str, str]]] = {
    "dashboard": ("Company dashboard", {VIEW: "See company numbers"}),
    "employees": ("Employees", {VIEW: "See employee records", CREATE: "Invite new people", EDIT: "Change records and roles", DELETE: "Remove people", EXPORT: "Download the list"}),
    "departments": ("Departments", {VIEW: "See departments and teams", MANAGE: "Add, change and remove them"}),
    "attendance": ("Attendance", {VIEW: "See other people's days", EXPORT: "Download a month", MANAGE: "Office time and holidays"}),
    "leave": ("Leave", {VIEW: "See who is away", MANAGE: "Kinds of leave and days"}),
    "approvals": ("Approvals", {VIEW: "See other people's requests", MANAGE: "Change the approval steps"}),
    "projects": ("Projects", {VIEW: "See all projects", MANAGE: "Make projects, change any of them"}),
    "customers": ("Customers", {VIEW: "See customers", MANAGE: "Message, stop, see phone numbers"}),
    "rides": ("Rides and parcels", {VIEW: "See what is on the road"}),
    "support": ("Help and reports", {VIEW: "Read messages and reports", MANAGE: "Answer and decide"}),
    "truck_documents": ("Truck documents", {VIEW: "See licence and RC", APPROVE: "Approve or refuse"}),
    "audit": ("Audit log", {VIEW: "See who did what"}),
}
# Planned modules. They have no pages yet, so nothing can be allowed for them yet.
LATER = {"payroll": "Payroll", "recruitment": "Recruitment",
         "performance": "Performance", "finance": "Finance", "marketing": "Marketing", "sales": "Sales", "documents": "Documents", "communication": "Communication"}

PERMISSIONS = frozenset(f"{m}:{a}" for m, (_n, actions) in MODULES.items() for a in actions)
# Changing these asks the CEO to confirm.
SENSITIVE = frozenset({"employees:edit", "employees:delete", "employees:export", "customers:manage", "truck_documents:view", "audit:view", "approvals:view", "approvals:manage"})

# How much of the people data a role sees. Narrow to wide.
SCOPES = ("own", "team", "department", "company")

_AWAY = ["attendance:view", "leave:view"]
_PEOPLE = ["employees:view", "employees:create", "employees:edit", "employees:export", "departments:view", *_AWAY, "attendance:export", "attendance:manage", "leave:manage", "approvals:view"]
_TEAM = ["employees:view", "departments:view", *_AWAY]
_SUPPORT = ["customers:view", "customers:manage", "support:view", "support:manage"]
_RIDES = ["customers:view", "rides:view"]
_CHECK = ["truck_documents:view", "truck_documents:approve"]
_PROJECTS = ["projects:view", "projects:manage"]


def _role(name: str, level: int, scope: str, permissions: list[str], description: str) -> dict:
    return {"name": name, "level": level, "scope": scope, "permissions": sorted(permissions), "description": description, "department_id": None, "active": True}


# level: 1 is just under the CEO. A person can only manage people on a lower level (a higher number).
ROLES: dict[str, dict] = {
    "cofounder": _role("Co-Founder", 1, "company", sorted(PERMISSIONS), "Everything except access management, until the CEO changes it"),
    "coo": _role("COO", 2, "company", ["dashboard:view", *_PEOPLE, *_SUPPORT, *_RIDES, *_CHECK, *_PROJECTS], "Runs daily operations"),
    "cto": _role("CTO", 2, "department", ["dashboard:view", *_TEAM, *_PROJECTS], "Leads technology"),
    "cfo": _role("CFO", 2, "department", ["dashboard:view", *_TEAM], "Leads finance"),
    "admin": _role("Administrator", 3, "company", [*_PEOPLE, "employees:delete", "departments:manage", *_SUPPORT, *_RIDES, *_CHECK, *_PROJECTS], "Runs the office and all teams"),
    "hr_head": _role("HR Head", 3, "company", [*_PEOPLE, "employees:delete", "departments:manage"], "Leads HR"),
    "hr": _role("HR Manager", 4, "company", _PEOPLE, "Employee records and hiring"),
    "department_head": _role("Department Head", 4, "department", [*_TEAM, *_PROJECTS], "Leads one department"),
    "project_manager": _role("Project Manager", 5, "team", [*_TEAM, *_PROJECTS], "Runs projects"),
    "marketing_manager": _role("Marketing Manager", 5, "team", _TEAM, "Leads marketing"),
    "team_leader": _role("Team Leader", 6, "team", [*_TEAM, *_PROJECTS], "Leads one team"),
    "hr_executive": _role("HR Executive", 7, "company", _TEAM, "Helps HR, can only look"),
    "support": _role("Support Executive", 7, "own", _SUPPORT, "Helps customers and answers reports"),
    "checker": _role("Document Checker", 7, "own", _CHECK, "Checks truck documents"),
    "operations": _role("Operations Executive", 7, "own", _RIDES, "Watches rides, parcels and trucks"),
    "marketing_executive": _role("Marketing Executive", 7, "own", [], "Marketing work"),
    "sales_executive": _role("Sales Executive", 7, "own", [], "Sales work"),
    "finance_executive": _role("Finance Executive", 7, "own", [], "Accounts work"),
    "developer": _role("Developer", 8, "own", [], "Builds the app"),
    "tester": _role("Tester", 8, "own", [], "Tests the app"),
    "designer": _role("Designer", 8, "own", [], "Designs the app"),
    "employee": _role("Employee", 8, "own", [], "Own record only"),
    "intern": _role("Intern", 9, "own", [], "Own record only"),
    "contractor": _role("Contractor", 9, "own", [], "Own record only"),
}


def with_view(permissions) -> set[str]:
    """Doing something in a module needs seeing it."""
    wanted = set(permissions)
    return wanted | {v for p in wanted if (v := f"{p.split(':')[0]}:view") in PERMISSIONS}


def said(permission: str) -> str:
    """For people: 'Customers: See customers' instead of 'customers:view'."""
    module, action = permission.split(":")
    name, actions = MODULES.get(module, (module, {}))
    return f"{name}: {actions.get(action, action)}"
