import ast
import math
import operator

from app.tools.schemas import CalculatorInput, CalculatorOutput

_BINARY_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY_OPERATORS = {ast.UAdd: operator.pos, ast.USub: operator.neg}
_FUNCTIONS = {
    "abs": abs,
    "ceil": math.ceil,
    "floor": math.floor,
    "max": max,
    "min": min,
    "round": round,
    "sqrt": math.sqrt,
}


def evaluate_expression(expression: str) -> float:
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as exc:
        raise ValueError("Enter a valid mathematical expression.") from exc
    if sum(1 for _ in ast.walk(tree)) > 60:
        raise ValueError("Expression is too complex.")

    def evaluate(node: ast.AST) -> int | float:
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            return node.value
        if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPERATORS:
            left = evaluate(node.left)
            right = evaluate(node.right)
            if isinstance(node.op, ast.Pow) and abs(right) > 100:
                raise ValueError("Exponent magnitude must not exceed 100.")
            if isinstance(node.op, ast.Pow) and abs(left) > 1_000_000 and right > 1:
                raise ValueError("Power result is too large.")
            return _BINARY_OPERATORS[type(node.op)](left, right)
        if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPERATORS:
            return _UNARY_OPERATORS[type(node.op)](evaluate(node.operand))
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id in _FUNCTIONS
            and not node.keywords
        ):
            arguments = [evaluate(argument) for argument in node.args]
            return _FUNCTIONS[node.func.id](*arguments)
        raise ValueError("Expression contains an unsupported operation.")

    try:
        result = float(evaluate(tree.body))
    except (ArithmeticError, OverflowError, TypeError) as exc:
        raise ValueError("Expression cannot be evaluated.") from exc
    if not math.isfinite(result) or abs(result) > 1e100:
        raise ValueError("Result is outside the supported numeric range.")
    return result


def calculate(payload: CalculatorInput) -> CalculatorOutput:
    result = evaluate_expression(payload.expression)
    return CalculatorOutput(
        expression=payload.expression,
        result=result,
        formatted_result=f"{result:.12g}",
    )
