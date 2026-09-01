"""Data models for the realistic benchmark exercise."""

from dataclasses import dataclass


@dataclass
class Product:
    """A purchasable product with a name, price, and stock count."""

    name: str
    price: float
    stock: int
