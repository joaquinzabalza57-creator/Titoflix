"""Pricing utilities for the debug benchmark exercise."""


def calculate_final_price(price: float, discount: float, tax: float) -> float:
    """Calculate the final price after applying discount and tax.

    Intended formula:
        final_price = price - discount + tax

    Args:
        price: The original price (must be non-negative).
        discount: The discount amount to subtract (must be non-negative).
        tax: The tax amount to add (must be non-negative).

    Returns:
        The final price after applying discount and tax.

    Raises:
        ValueError: If any of price, discount, or tax is negative.
    """
    if price < 0:
        raise ValueError("price cannot be negative")
    if discount < 0:
        raise ValueError("discount cannot be negative")
    if tax < 0:
        raise ValueError("tax cannot be negative")

    final_price = price - discount + tax
    return float(round(final_price, 2))
