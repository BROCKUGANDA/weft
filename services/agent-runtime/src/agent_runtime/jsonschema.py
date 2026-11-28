"""A small, dependency-free JSON Schema validator.

Supports the subset WEFT uses in ``JsonSchemaField`` (shared-types) plus a few
standard keywords: ``type`` (string or list), ``enum``, ``properties``,
``required``, ``items``, ``minimum``/``maximum``, ``minLength``/``maxLength``,
``minItems``/``maxItems``, ``additionalProperties`` and ``nullable``.

The runtime deliberately avoids external schema libraries so the validation
semantics are fixed, auditable and identical for tool I/O and model output.
"""

from __future__ import annotations

import re
from typing import Any

_TYPE_NAMES: dict[type, str] = {
    str: "string",
    int: "integer",
    float: "number",
    bool: "boolean",
    dict: "object",
    list: "array",
    type(None): "null",
}

_INT_RE = re.compile(r"^-?\d+$")


def _type_of(instance: Any) -> str:
    if isinstance(instance, bool):
        return "boolean"
    if isinstance(instance, int):
        return "integer"
    if isinstance(instance, float):
        return "number"
    return _TYPE_NAMES.get(type(instance), "unknown")


def _type_matches(schema_type: str, instance: Any) -> bool:
    actual = _type_of(instance)
    if schema_type == "number":
        return actual in ("number", "integer")
    if schema_type == "integer":
        if actual == "integer":
            return True
        if actual == "number" and isinstance(instance, float) and instance.is_integer():
            return True
        return False
    return actual == schema_type


def validate(instance: Any, schema: dict[str, Any], path: str = "$") -> list[str]:
    """Validate ``instance`` against ``schema``; returns a list of error strings."""
    errors: list[str] = []
    if not isinstance(schema, dict):
        return [f"{path}: schema must be an object"]

    expected_types = schema.get("type")
    if expected_types is not None:
        if isinstance(expected_types, str):
            expected_types = [expected_types]
        if schema.get("nullable") and "null" not in expected_types:
            expected_types = [*expected_types, "null"]
        if instance is None and "null" in expected_types:
            return errors
        if not any(_type_matches(t, instance) for t in expected_types):
            errors.append(f"{path}: expected type {'|'.join(expected_types)}, got {_type_of(instance)}")
            return errors

    if "enum" in schema and instance not in schema["enum"] and instance is not None:
        errors.append(f"{path}: value {instance!r} not in enum {schema['enum']!r}")

    if isinstance(instance, str):
        if "minLength" in schema and len(instance) < schema["minLength"]:
            errors.append(f"{path}: string shorter than minLength {schema['minLength']}")
        if "maxLength" in schema and len(instance) > schema["maxLength"]:
            errors.append(f"{path}: string longer than maxLength {schema['maxLength']}")

    if isinstance(instance, (int, float)) and not isinstance(instance, bool):
        if "minimum" in schema and instance < schema["minimum"]:
            errors.append(f"{path}: value {instance} below minimum {schema['minimum']}")
        if "maximum" in schema and instance > schema["maximum"]:
            errors.append(f"{path}: value {instance} above maximum {schema['maximum']}")

    if isinstance(instance, list):
        if "minItems" in schema and len(instance) < schema["minItems"]:
            errors.append(f"{path}: array has fewer than minItems {schema['minItems']}")
        if "maxItems" in schema and len(instance) > schema["maxItems"]:
            errors.append(f"{path}: array has more than maxItems {schema['maxItems']}")
        items_schema = schema.get("items")
        if isinstance(items_schema, dict):
            for i, item in enumerate(instance):
                errors.extend(validate(item, items_schema, f"{path}[{i}]"))

    if isinstance(instance, dict):
        properties = schema.get("properties", {})
        for key in schema.get("required", []):
            if key not in instance:
                errors.append(f"{path}: missing required property {key!r}")
        additional = schema.get("additionalProperties", True)
        for key, value in instance.items():
            if key in properties:
                errors.extend(validate(value, properties[key], f"{path}.{key}"))
            elif additional is False:
                errors.append(f"{path}: additional property {key!r} is not allowed")
            elif isinstance(additional, dict):
                errors.extend(validate(value, additional, f"{path}.{key}"))
    return errors


def is_valid(instance: Any, schema: dict[str, Any]) -> bool:
    return not validate(instance, schema)
