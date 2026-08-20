import argparse
from src.db.connection import SessionLocal
from src.db.models import Cuenta
from src.utils.hash import hash_password

parser = argparse.ArgumentParser()
parser.add_argument("--email", required=True)
parser.add_argument("--password", required=True)
args = parser.parse_args()
if len(args.password) < 12: parser.error("La contrasena debe tener 12 caracteres o mas")
with SessionLocal() as db:
    account = db.query(Cuenta).filter(Cuenta.email == args.email.lower()).first()
    if not account:
        account = Cuenta(email=args.email.lower(), password_hash=hash_password(args.password), plan="premium")
        db.add(account)
    else: account.password_hash = hash_password(args.password)
    account.is_admin = True; account.role = "admin"; account.email_verified = True
    db.commit()
    print(f"Administrador listo: {account.email}")
