"""Service layer for product purchases."""

from models import Product
from pricing import calculate_total


def purchase_product(
    product: Product, quantity: int, discount_percent: float = 0
) -> float:
    """Process a product purchase and update inventory.

    Args:
        product: The Product being purchased.
        quantity: The number of units to purchase (must be > 0 and <= stock).
        discount_percent: Optional discount percentage (0-100 inclusive).

    Returns:
        The final total cost as a float.

    Raises:
        ValueError: If quantity is invalid, exceeds stock, or discount is invalid.
    """
    # Validate first so that a failed purchase does not mutate product.stock.
    if quantity <= 0:
        raise ValueError("quantity must be greater than 0")
    if quantity > product.stock:
        raise ValueError("quantity exceeds available stock")

    total = calculate_total(product.price, quantity, discount_percent)
    product.stock -= quantity
    return total
