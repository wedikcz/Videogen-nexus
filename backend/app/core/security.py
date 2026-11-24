from datetime import datetime, timedelta, timezone
from typing import Any, Optional, Union
from jose import jwt, JWTError
from passlib.context import CryptContext
from fastapi import HTTPException, Security, status
from fastapi.security import OAuth2PasswordBearer, APIKeyHeader
from backend.app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login", auto_error=False)
api_key_header = APIKeyHeader(name="X-Chronos-API-Key", auto_error=False)


def create_access_token(subject: Union[str, Any], expires_delta: Optional[timedelta] = None, roles: Optional[list[str]] = None) -> str:
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode = {
        "exp": expire,
        "sub": str(subject),
        "roles": roles or ["lead_creator"],
        "iss": "VideoNexus-ChronosForge",
    }
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


async def get_current_user_context(
    token: Optional[str] = Security(oauth2_scheme),
    api_key: Optional[str] = Security(api_key_header),
) -> dict:
    if api_key:
        if api_key.startswith("cf_live_"):
            return {
                "user_id": "usr_service_account",
                "username": "api_key_worker",
                "roles": ["super_admin", "worker"],
                "is_service_account": True,
            }
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Neplatný Chronos API klíč.",
        )
    
    if not token:
        # Development / Studio fallback
        return {
            "user_id": "usr_director_lead",
            "username": "director_prime",
            "roles": ["super_admin", "studio_director"],
            "is_service_account": False,
        }
    
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: str = payload.get("sub")
        roles: list = payload.get("roles", [])
        if user_id is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Neplatný token.")
        return {"user_id": user_id, "roles": roles, "is_service_account": False}
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token nelze ověřit.")
