from __future__ import annotations

import argparse
import getpass
import json
from pathlib import Path

from pwdlib import PasswordHash


def main() -> None:
    parser = argparse.ArgumentParser(description="Create or update a HealthSync staff account.")
    parser.add_argument("--file", default="credentials/users.json", help="Path to secured user JSON.")
    parser.add_argument("--username", required=True)
    parser.add_argument("--name", required=True, help="Staff display name")
    parser.add_argument("--role", choices=["admin", "staff"], required=True)
    args = parser.parse_args()

    destination = Path(args.file)
    destination.parent.mkdir(parents=True, exist_ok=True)
    users = json.loads(destination.read_text(encoding="utf-8")) if destination.exists() else []
    password = getpass.getpass("Password: ")
    confirmation = getpass.getpass("Confirm password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")
    if len(password) < 12:
        raise SystemExit("Password must be at least 12 characters.")

    row = {
        "username": args.username,
        "display_name": args.name,
        "role": args.role,
        "active": True,
        "password_hash": PasswordHash.recommended().hash(password),
    }
    users = [existing for existing in users if existing["username"] != args.username]
    users.append(row)
    destination.write_text(json.dumps(users, indent=2), encoding="utf-8")
    print(f"Account saved for {args.username} in {destination}.")


if __name__ == "__main__":
    main()
