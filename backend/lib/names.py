def first_name(name: str) -> str:
    """'Pratibha Chavan' and 'pratibha96' both become just the name."""
    word = (name.split() or [""])[0].split("@")[0]
    return word.rstrip("0123456789._-") or "Traveller"
