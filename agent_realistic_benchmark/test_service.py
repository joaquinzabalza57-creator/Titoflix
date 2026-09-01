"""Tests for service.purchase_product."""

import pytest

from models import Product
from service import purchase_product


class TestPurchaseProduct:
    """Test suite for purchase_product."""

    def test_normal_purchase(self):
        """A standard purchase with no discount returns price * quantity."""
        product = Product(name="Widget", price=10.0, stock=5)
        total = purchase_product(product, quantity=3, discount_percent=0)
        assert total == 30.0

    def test_purchase_with_discount(self):
        """A purchase with a 10% discount applies the discount correctly."""
        product = Product(name="Widget", price=20.0, stock=5)
        # 20 * 2 = 40; 10% off -> 36.0
        total = purchase_product(product, quantity=2, discount_percent=10)
        assert total == 36.0

    def test_purchase_with_full_discount(self):
        """A 100% discount returns 0."""
        product = Product(name="Widget", price=10.0, stock=5)
        total = purchase_product(product, quantity=2, discount_percent=100)
        assert total == 0.0

    def test_zero_stock(self):
        """A product with zero stock cannot be purchased."""
        product = Product(name="EmptyWidget", price=10.0, stock=0)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=1, discount_percent=0)

    def test_insufficient_stock(self):
        """Purchasing more than the available stock raises ValueError."""
        product = Product(name="Widget", price=10.0, stock=2)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=5, discount_percent=0)

    def test_invalid_quantity_zero(self):
        """Quantity of 0 is rejected (must be > 0)."""
        product = Product(name="Widget", price=10.0, stock=5)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=0, discount_percent=0)

    def test_invalid_quantity_negative(self):
        """Negative quantity is rejected."""
        product = Product(name="Widget", price=10.0, stock=5)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=-1, discount_percent=0)

    def test_invalid_discount_negative(self):
        """A negative discount percent is rejected."""
        product = Product(name="Widget", price=10.0, stock=5)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=1, discount_percent=-5)

    def test_invalid_discount_above_100(self):
        """A discount above 100% is rejected."""
        product = Product(name="Widget", price=10.0, stock=5)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=1, discount_percent=150)

    def test_stock_decreases_after_successful_purchase(self):
        """A successful purchase decreases product.stock by quantity."""
        product = Product(name="Widget", price=10.0, stock=5)
        purchase_product(product, quantity=3, discount_percent=0)
        assert product.stock == 2

    def test_stock_unchanged_after_failed_quantity(self):
        """A failed purchase due to invalid quantity must NOT change stock."""
        product = Product(name="Widget", price=10.0, stock=5)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=0, discount_percent=0)
        assert product.stock == 5

    def test_stock_unchanged_after_insufficient_stock(self):
        """A failed purchase due to insufficient stock must NOT change stock."""
        product = Product(name="Widget", price=10.0, stock=2)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=5, discount_percent=0)
        assert product.stock == 2

    def test_stock_unchanged_after_invalid_discount(self):
        """A failed purchase due to invalid discount must NOT change stock."""
        product = Product(name="Widget", price=10.0, stock=5)
        with pytest.raises(ValueError):
            purchase_product(product, quantity=1, discount_percent=150)
        assert product.stock == 5

    def test_return_type_is_float(self):
        """The returned total must be a float."""
        product = Product(name="Widget", price=10.0, stock=5)
        total = purchase_product(product, quantity=2, discount_percent=0)
        assert isinstance(total, float)

    def test_fractional_result_rounded_to_two_decimals(self):
        """A calculation producing many decimals is rounded to 2 places."""
        product = Product(name="Widget", price=9.99, stock=5)
        # 9.99 * 3 = 29.97 (clean) — but with a discount that produces a long decimal:
        # 9.99 * 3 * 0.075 = 2.24775; 29.97 - 2.24775 = 27.72225 -> rounds to 27.72
        total = purchase_product(product, quantity=3, discount_percent=7.5)
        assert total == 27.72
