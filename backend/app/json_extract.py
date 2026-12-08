"""Back-compat shim — the implementation now lives in app.commons.jsonx.

Kept so existing `from .json_extract import extract_json_object` imports (and
the test suite) continue to work. New code should import from app.commons.
"""
from .commons.jsonx import extract_json_object, payload_empty, strip_code_fence

__all__ = ["extract_json_object", "payload_empty", "strip_code_fence"]
