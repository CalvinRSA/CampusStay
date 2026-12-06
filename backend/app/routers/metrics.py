from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Property, Student

router = APIRouter(tags=["Public"])


@router.get("/public/metrics")
def public_metrics(response: Response, db: Session = Depends(get_db)) -> dict[str, int]:
    listings = select(func.count()).select_from(Property).scalar_subquery()
    verified = select(func.count()).select_from(Student).where(Student.email_verified.is_(True)).scalar_subquery()
    listing_count, verified_student_count = db.execute(select(listings, verified)).one()
    response.headers["Cache-Control"] = "public, max-age=60"
    return {"listings": listing_count, "verified_students": verified_student_count}
