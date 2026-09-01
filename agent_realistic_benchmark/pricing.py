"""Pricing utilities for the realistic benchmark exercise."""


def calculate_total(price: float, quantity: int, discount_percent: float) -> float:
    """Calculate the total cost for a purchase with optional discount.

    Args:
        price: The unit price (must be >= 0).
        quantity: The number of units (must be >= 0).
        discount_percent: The discount percentage (0-100 inclusive).

    Returns:
        The total cost rounded to 2 decimal places, as a float.

    Raises:
        ValueError: If price, quantity, or discount_percent is invalid.
    """
    if price < 0:
        raise ValueError("price must be >= 0")
    if quantity < 0:
        raise ValueError("quantity must be >= 0")
    if not (0 <= discount_percent <= 100):
        raise ValueError("discount_percent must be between 0 and 100 inclusive")

    subtotal = price * quantity
    discount = subtotal * discount_percent / 100
    total = subtotal - discount
    return float(round(total, 2))
