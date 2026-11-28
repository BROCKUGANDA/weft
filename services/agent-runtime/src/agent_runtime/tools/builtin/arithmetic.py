"""Deterministic arithmetic via AST whitelisting. Never eval()."""

from __future__ import annotations

import ast
from typing import Any

from agent_runtime.errors import ToolExecutionError
from agent_runtime.tools.base import BuiltinTool, ToolContext

_ALLOWED_BINOPS = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)
_ALLOWED_UNARY = (ast.UAdd, ast.USub)
_MAX_EXPONENT = 10_000


def safe_eval(expression: str) -> float:
    """Evaluate a pure arithmetic expression; rejects anything else."""
    try:
        tree = ast.parse(expression, mode="eval")
    except (SyntaxError, ValueError) as exc:
        raise ToolExecutionError("expression is not valid arithmetic") from exc

    def visit(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return visit(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
            return float(node.value)
        if isinstance(node, ast.BinOp) and isinstance(node.op, _ALLOWED_BINOPS):
            left, right = visit(node.left), visit(node.right)
            if isinstance(node.op, ast.Pow) and abs(right) > _MAX_EXPONENT:
                raise ToolExecutionError("exponent too large")
            if isinstance(node.op, ast.Add):
                return left + right
            if isinstance(node.op, ast.Sub):
                return left - right
            if isinstance(node.op, ast.Mult):
                return left * right
            if isinstance(node.op, ast.Div):
                if right == 0:
                    raise ToolExecutionError("division by zero")
                return left / right
            if isinstance(node.op, ast.FloorDiv):
                if right == 0:
                    raise ToolExecutionError("division by zero")
                return left // right
            if isinstance(node.op, ast.Mod):
                if right == 0:
                    raise ToolExecutionError("division by zero")
                return left % right
            return left**right
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, _ALLOWED_UNARY):
            value = visit(node.operand)
            return -value if isinstance(node.op, ast.USub) else value
        raise ToolExecutionError(f"expression element not permitted: {type(node).__name__}")

    return visit(tree)


class ArithmeticTool(BuiltinTool):
    tool_id = "arithmetic"

    async def run(self, tool_input: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        expression = str(tool_input.get("expression", "")).strip()
        if not expression or len(expression) > 200:
            raise ToolExecutionError("expression must be 1..200 characters")
        result = safe_eval(expression)
        return {"expression": expression, "value": result}
