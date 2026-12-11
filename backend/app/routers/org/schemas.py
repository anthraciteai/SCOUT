"""Request bodies for the org desk endpoints."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel


class TextBody(BaseModel):
    text: str = ""
    expected_sha: Optional[str] = None


class SkillsBody(BaseModel):
    skills: list[str] = []
    me: Optional[str] = None
    display_name: Optional[str] = None


class ProductProfile(BaseModel):
    """One product an org sells, with a 'build prompt' that teaches Scout what
    kind of SBIR/STTR work fits it. Multi-tenant: every company defines its own."""

    id: str = ""
    name: str = ""
    summary: str = ""   # one-liner: what it is
    prompt: str = ""    # the build prompt: what to look for / how to judge fit
    keywords: list[str] = []  # explicit terms that should pull topics toward this product
    enabled: bool = True  # disabled products stay in the list but never sit on the council


class ProductProfilesBody(BaseModel):
    products: list[ProductProfile] = []


class EmployeeEditBody(BaseModel):
    """Edit another employee. Any field left None is not touched.

    Same-company members can edit each other's roster fields so a small crew
    can keep the pack accurate without asking the founder to log in as each
    person. Actual gate flips (hire/unhire) go through the POST/DELETE routes.
    """

    display_name: Optional[str] = None
    skills: Optional[list[str]] = None
    me: Optional[str] = None


class PromoteBody(BaseModel):
    theme: str = ""
    bullets: list[str] = []
    expected_sha: Optional[str] = None
