"""Global Impact Ledger endpoint."""

from __future__ import annotations

from fastapi import APIRouter

from ..core import ledger

router = APIRouter(prefix="/api", tags=["ledger"])


@router.get("/ledger")
def get_ledger() -> dict:
    return ledger.build_ledger()
