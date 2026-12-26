"""Office rules. Attendance counts from the day this first runs, so nobody is shown as absent for older days."""


async def up(db) -> None:
    from company.office import DEFAULT, today  # local: company imports the app

    await db.company_settings.update_one({"_id": "office"}, {"$setOnInsert": {**DEFAULT, "started_on": today().isoformat()}}, upsert=True)
