from typing import List, Generic, TypeVar
from pydantic import BaseModel
from fastapi import Query
from sqlalchemy import func, desc
from sqlalchemy.orm import Session

T = TypeVar('T')

class PaginatedResponse(BaseModel, Generic[T]):
    items: List[T]
    total: int
    page: int
    page_size: int
    total_pages: int

def paginate_query(query, page: int = 1, page_size: int = 50, max_page_size: int = 200):
    """
    Apply pagination to a SQLAlchemy query
    """
    page = max(1, page)
    page_size = min(max_page_size, max(1, page_size))
    
    # Get total count
    total = query.count()
    
    # Apply pagination
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    
    total_pages = (total + page_size - 1) // page_size
    
    return PaginatedResponse[
        T
    ](
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )

def get_pagination_params(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200)
):
    """
    Get pagination parameters for API endpoints
    """
    return {
        "page": page,
        "page_size": page_size
    }