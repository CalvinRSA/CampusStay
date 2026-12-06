# app/routers/auth.py - COMPLETE WORKING VERSION
import logging
import os
import secrets
from hashlib import sha256
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm, OAuth2PasswordBearer
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session
from jose import JWTError, jwt
from datetime import timedelta, datetime, timezone
from pydantic import BaseModel, EmailStr, Field

from .. import models, schemas, database
from ..core.security import create_access_token, verify_password, hash_password
from ..core.email_utils import send_verification_email, send_password_reset_email

logger = logging.getLogger(__name__)

# ── Config ─────────────────────────────────────
SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY not set in .env")

router = APIRouter(prefix="/auth", tags=["auth"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")


# ── Pydantic Models ─────
VERIFICATION_TTL = timedelta(minutes=30)
RESEND_COOLDOWN = timedelta(minutes=1)


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=1, max_length=255)


class ResendVerificationRequest(BaseModel):
    email: EmailStr


def verification_digest(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def deliver_verification_email(email: str, name: str, token: str) -> None:
    try:
        send_verification_email(email, name, token)
    except Exception as exc:
        logger.warning("Verification email failed (%s)", type(exc).__name__)


def student_session(student: models.Student) -> dict:
    access_token = create_access_token(
        data={"sub": student.email, "role": "student", "student_id": student.id},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": "student",
        "email": student.email,
        "full_name": student.full_name,
        "student_id": student.id,
        "email_verified": student.email_verified,
        "phone_number": student.phone_number,
        "student_number": student.student_number,
        "campus": student.campus,
    }


class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


# ==================== REGISTER STUDENT ====================
@router.post("/register", response_model=dict)
def register_student(
    student_in: schemas.StudentCreate,
    db: Session = Depends(database.get_db),
):
    # Check if email already exists
    if db.query(models.Student).filter(models.Student.email == student_in.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    # Check if student number already exists
    if db.query(models.Student).filter(models.Student.student_number == student_in.student_number).first():
        raise HTTPException(status_code=400, detail="Student number already registered")

    # Hash password
    hashed = hash_password(student_in.password)

    verification_token = secrets.token_urlsafe(32)

    # Create new student
    db_student = models.Student(
        full_name=student_in.full_name,
        email=student_in.email,
        phone_number=student_in.phone_number,
        student_number=student_in.student_number,
        campus=student_in.campus,
        hashed_password=hashed,
        email_verified=False,
        verification_token=verification_digest(verification_token),
        verification_token_expires=datetime.now(timezone.utc) + VERIFICATION_TTL
    )
    db.add(db_student)
    db.commit()
    db.refresh(db_student)

    deliver_verification_email(db_student.email, db_student.full_name, verification_token)
    return {"message": "Registered! Check your email to verify your account."}


@router.post("/verify-email", response_model=schemas.Token)
def verify_email(request: VerifyEmailRequest, db: Session = Depends(database.get_db)):
    """Redeem a verification credential and start a student session."""
    now = datetime.now(timezone.utc)
    token = request.token
    # Support unexpired legacy JWT links that are still stored verbatim.
    digest = verification_digest(token)
    candidates = [digest]
    if token.count(".") == 2:
        candidates.append(token)
    match = models.Student.verification_token.in_(candidates)

    student = db.scalars(
        update(models.Student)
        .where(match, models.Student.email_verified.is_(False), models.Student.verification_token_expires > now)
        .values(email_verified=True, verification_token=digest, verification_token_expires=None)
        .returning(models.Student)
    ).one_or_none()

    if student is None:
        credential = db.execute(
            select(models.Student.email_verified, models.Student.verification_token_expires).where(match)
        ).one_or_none()
        if credential and credential.email_verified:
            raise HTTPException(409, "This verification link has already been used. Sign in to continue.")
        if credential:
            expiry = credential.verification_token_expires
            if expiry is not None and expiry <= now:
                raise HTTPException(410, "This verification link has expired. Request a new email below.")
        raise HTTPException(400, "This verification link is invalid. Request a new email below.")

    session = student_session(student)
    db.commit()
    return session


@router.post("/resend-verification")
def resend_verification(request: ResendVerificationRequest, db: Session = Depends(database.get_db)):
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    student = db.execute(
        update(models.Student)
        .where(
            models.Student.email == request.email,
            models.Student.email_verified.is_(False),
            or_(
                models.Student.verification_token_expires.is_(None),
                models.Student.verification_token_expires <= now + VERIFICATION_TTL - RESEND_COOLDOWN,
                # A legacy token was issued with a 24-hour lifetime.
                models.Student.verification_token_expires > now + VERIFICATION_TTL,
            ),
        )
        .values(verification_token=verification_digest(token), verification_token_expires=now + VERIFICATION_TTL)
        .returning(models.Student.email, models.Student.full_name)
    ).one_or_none()
    db.commit()
    if student:
        deliver_verification_email(student.email, student.full_name, token)
    return {"message": "If this account is awaiting verification, check your inbox for a link. Wait a minute before retrying."}


# ==================== FORGOT PASSWORD - FIXED ====================
@router.post("/forgot-password")
def forgot_password(
    request: ForgotPasswordRequest,
    db: Session = Depends(database.get_db),
):
    """Send password reset email to student"""

    email = request.email

    if not email:
        raise HTTPException(status_code=400, detail="Email is required")


    # Find student by email
    student = db.query(models.Student).filter(models.Student.email == email).first()

    # Don't reveal if email exists or not (security best practice)
    if not student:
        return {"message": "If an account with that email exists, a password reset link has been sent."}

    # Generate password reset token (valid for 1 hour)
    reset_token = jwt.encode(
        {
            "sub": student.email,
            "type": "password_reset",
            "exp": datetime.now(timezone.utc) + timedelta(hours=1)
        },
        SECRET_KEY,
        algorithm=ALGORITHM
    )

    # Store token in database
    student.password_reset_token = reset_token
    student.password_reset_token_expires = datetime.now(timezone.utc) + timedelta(hours=1)
    db.commit()

    # Send password reset email
    try:
        send_password_reset_email(
            student_email=student.email,
            student_name=student.full_name,
            reset_token=reset_token
        )
    except Exception as e:
        logger.warning("Password reset email failed (%s)", type(e).__name__)

    return {"message": "If an account with that email exists, a password reset link has been sent."}


# ==================== RESET PASSWORD - FIXED ====================
@router.post("/reset-password")
def reset_password(
    request: ResetPasswordRequest,
    db: Session = Depends(database.get_db),
):
    """Reset password using valid token"""

    token = request.token
    new_password = request.new_password

    if not token:
        raise HTTPException(status_code=400, detail="No token provided")

    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    try:
        # Decode token
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        token_type = payload.get("type")

        # Must be password reset token
        if token_type != "password_reset":
            raise HTTPException(status_code=400, detail="Invalid token type")

        # Find student
        student = db.query(models.Student).filter(models.Student.email == email).first()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        # Check if token matches the one in database
        if student.password_reset_token != token:
            raise HTTPException(status_code=400, detail="Invalid or expired token")

        # Token expired?
        expires = payload.get("exp")
        if datetime.now(timezone.utc) > datetime.fromtimestamp(expires, tz=timezone.utc):
            raise HTTPException(status_code=400, detail="Password reset link has expired")

        # SUCCESS – Reset password
        student.hashed_password = hash_password(new_password)
        student.password_reset_token = None
        student.password_reset_token_expires = None
        db.commit()


        return {"message": "Password has been reset successfully! You can now log in with your new password."}

    except JWTError:
        raise HTTPException(status_code=400, detail="Invalid or corrupted token")


# ==================== UNIFIED LOGIN ====================
@router.post("/login", response_model=schemas.Token, response_model_exclude_none=True)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(database.get_db),
):
    email = form_data.username
    password = form_data.password

    # === TRY ADMIN LOGIN FIRST ===
    admin = db.query(models.Admin).filter(models.Admin.email == email).first()
    if admin:
        if not admin.hashed_password:
            raise HTTPException(
                status_code=500,
                detail="Admin account not properly configured. Contact the administrator"
            )

        if not verify_password(password, admin.hashed_password):
            raise HTTPException(status_code=401, detail="Incorrect email or password")

        access_token = create_access_token(
            data={"sub": admin.email, "role": "admin"},
            expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
        )
        return {
            "access_token": access_token,
            "token_type": "bearer",
            "role": "admin",
            "email": admin.email,
            "full_name": admin.full_name or "Admin"
        }

    # === TRY STUDENT LOGIN ===
    student = db.query(models.Student).filter(models.Student.email == email).first()
    if student:
        if not student.email_verified:
            raise HTTPException(
                status_code=403,
                detail="Please verify your email before logging in. Check your inbox for the verification link."
            )

        if not student.hashed_password:
            raise HTTPException(
                status_code=500,
                detail="Account not properly configured. Please contact support."
            )

        if not verify_password(password, student.hashed_password):
            raise HTTPException(status_code=401, detail="Incorrect email or password")

        return student_session(student)

    raise HTTPException(status_code=401, detail="Incorrect email or password")


# ── GET CURRENT USER ─────
def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(database.get_db)
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        role: str = payload.get("role")
        if not email or role not in {"admin", "student"}:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    if role == "admin":
        user = db.query(models.Admin).filter(models.Admin.email == email).first()
    else:
        user = db.query(models.Student).filter(models.Student.email == email).first()

    if not user or (role == "student" and not user.email_verified):
        raise credentials_exception

    return user


# ── GET CURRENT PROFILE ─────
@router.get("/me")
def get_me(current_user = Depends(get_current_user)):
    if hasattr(current_user, 'campus'):
        return {
            "full_name": current_user.full_name,
            "email": current_user.email,
            "phone_number": current_user.phone_number,
            "student_number": current_user.student_number,
            "campus": current_user.campus,
            "role": "student",
            "student_id": current_user.id,
            "email_verified": current_user.email_verified,
        }
    else:
        return {
            "full_name": current_user.full_name or "Admin",
            "email": current_user.email,
            "role": "admin"
        }


# ── UPDATE PROFILE ─────
@router.put("/update-profile")
def update_profile(
    data: dict,
    db: Session = Depends(database.get_db),
    current_user = Depends(get_current_user)
):
    if not hasattr(current_user, 'campus'):
        raise HTTPException(status_code=403, detail="This endpoint is for students only")

    student = current_user

    if "phone_number" in data and data["phone_number"]:
        student.phone_number = data["phone_number"]

    if "student_number" in data and data["student_number"]:
        existing = db.query(models.Student).filter(
            models.Student.student_number == data["student_number"],
            models.Student.id != student.id
        ).first()
        if existing:
            raise HTTPException(status_code=400, detail="Student number already in use by another account")
        student.student_number = data["student_number"]

    if data.get("new_password"):
        if not data.get("current_password"):
            raise HTTPException(status_code=400, detail="Current password is required to set a new password")

        if not verify_password(data["current_password"], student.hashed_password):
            raise HTTPException(status_code=400, detail="Current password is incorrect")

        student.hashed_password = hash_password(data["new_password"])

    db.commit()
    db.refresh(student)

    return {
        "message": "Profile updated successfully",
        "full_name": student.full_name,
        "email": student.email,
        "phone_number": student.phone_number,
        "student_number": student.student_number,
        "campus": student.campus,
    }


# ── Compatibility helpers ─────
def get_current_admin(current_user=Depends(get_current_user)):
    if not hasattr(current_user, 'full_name') or hasattr(current_user, 'campus'):
        raise HTTPException(status_code=403, detail="Admin privileges required")
    return current_user


def get_current_student(current_user=Depends(get_current_user)):
    if not hasattr(current_user, 'campus'):
        raise HTTPException(status_code=403, detail="Student access required")
    return current_user
