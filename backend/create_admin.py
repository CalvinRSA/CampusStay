"""Provision a CampusStay admin with operator access to the configured database."""

from argparse import ArgumentParser
from getpass import getpass

from app.database import SessionLocal
from app.core.security import hash_password
from app.models import Admin


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    args = parser.parse_args()

    password = getpass("Admin password: ")
    if not password or len(password.encode("utf-8")) > 72:
        parser.error("Password must contain between 1 and 72 UTF-8 bytes.")
    if password != getpass("Confirm password: "):
        parser.error("Passwords do not match.")

    with SessionLocal() as db:
        if db.query(Admin).filter_by(email=args.email).first():
            parser.error("An admin with this email already exists.")
        db.add(Admin(email=args.email, full_name=args.name, hashed_password=hash_password(password)))
        db.commit()
    print("Admin created.")


if __name__ == "__main__":
    main()
